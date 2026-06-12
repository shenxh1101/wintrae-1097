import {
  Coupon,
  OrderContext,
  CouponTrialResult,
  CouponType,
  UnavailableReason,
  SceneType
} from './types';
import { ThresholdValidator } from './threshold';
import { CouponCalculator, DiscountResult } from './calculator';

export interface TrialEvaluation {
  trial: CouponTrialResult;
  discountResult: DiscountResult;
  matchedProducts: string[];
  coupon: Coupon;
}

export class CouponTrialEngine {
  private thresholdValidator: ThresholdValidator;
  private calculator: CouponCalculator;

  constructor() {
    this.thresholdValidator = new ThresholdValidator();
    this.calculator = new CouponCalculator();
  }

  trialCoupons(
    coupons: Coupon[],
    context: OrderContext
  ): {
    available: TrialEvaluation[];
    unavailable: TrialEvaluation[];
  } {
    const available: TrialEvaluation[] = [];
    const unavailable: TrialEvaluation[] = [];

    for (const coupon of coupons) {
      const evaluation = this.trialSingleCoupon(coupon, context);
      if (evaluation.trial.isAvailable) {
        available.push(evaluation);
      } else {
        unavailable.push(evaluation);
      }
    }

    return { available, unavailable };
  }

  private trialSingleCoupon(
    coupon: Coupon,
    context: OrderContext
  ): TrialEvaluation {
    const sceneMatched = coupon.scene.includes(SceneType.UNIVERSAL) ||
      coupon.scene.includes(context.scene);

    const thresholdResult = this.thresholdValidator.validate(
      coupon.threshold,
      context
    );

    const unavailableReasons: UnavailableReason[] = [];

    if (!sceneMatched) {
      unavailableReasons.push(UnavailableReason.SCENE_NOT_APPLICABLE);
    }

    unavailableReasons.push(...thresholdResult.reasons);

    const isAvailable = unavailableReasons.length === 0;

    let discountResult: DiscountResult = {
      productDiscount: 0,
      shippingDiscount: 0,
      productBreakdown: {}
    };
    let finalAmountAfter = context.originalAmount;

    if (isAvailable) {
      discountResult = this.calculator.calculate(
        coupon,
        context,
        context.productAmount,
        thresholdResult.matchedProducts
      );

      const shippingFee = context.shipping?.baseFee || 0;
      finalAmountAfter =
        context.productAmount -
        discountResult.productDiscount +
        Math.max(0, shippingFee - discountResult.shippingDiscount);
    }

    const trial: CouponTrialResult = {
      couponId: coupon.id,
      couponName: coupon.name,
      couponType: coupon.type,
      isAvailable,
      unavailableReasons,
      discountAmount: discountResult.productDiscount,
      shippingDiscount: discountResult.shippingDiscount,
      matchedProducts: thresholdResult.matchedProducts.map((p) => p.id),
      finalAmountAfter: Math.max(0, finalAmountAfter)
    };

    return {
      trial,
      discountResult,
      matchedProducts: thresholdResult.matchedProducts.map((p) => p.id),
      coupon
    };
  }
}
