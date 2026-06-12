import {
  Coupon,
  CouponType,
  OrderContext,
  CalculationStep,
  AppliedCoupon
} from './types';
import { CouponCalculator, DiscountResult } from './calculator';
import { StackingValidator } from './stacking';
import { CouponTrialEngine, TrialEvaluation } from './trial';
import { ThresholdValidator } from './threshold';

export interface CombinationResult {
  coupons: Coupon[];
  totalProductDiscount: number;
  totalShippingDiscount: number;
  finalAmount: number;
  appliedCoupons: AppliedCoupon[];
  steps: CalculationStep[];
}

export class CombinationOptimizer {
  private calculator: CouponCalculator;
  private stackingValidator: StackingValidator;
  private trialEngine: CouponTrialEngine;
  private thresholdValidator: ThresholdValidator;

  constructor() {
    this.calculator = new CouponCalculator();
    this.stackingValidator = new StackingValidator();
    this.trialEngine = new CouponTrialEngine();
    this.thresholdValidator = new ThresholdValidator();
  }

  findBestCombination(
    availableEvaluations: TrialEvaluation[],
    context: OrderContext
  ): CombinationResult {
    if (availableEvaluations.length === 0) {
      return this.createEmptyResult(context);
    }

    const realCoupons = availableEvaluations.map((e) => e.coupon);
    const validCombinations = this.stackingValidator.filterCombinations(realCoupons);

    let bestResult: CombinationResult | null = null;

    for (const combo of validCombinations) {
      const result = this.evaluateCombination(combo, context, availableEvaluations);
      if (
        !bestResult ||
        result.finalAmount < bestResult.finalAmount ||
        (result.finalAmount === bestResult.finalAmount &&
          result.coupons.length < bestResult.coupons.length)
      ) {
        bestResult = result;
      }
    }

    return bestResult || this.createEmptyResult(context);
  }

  private evaluateCombination(
    coupons: Coupon[],
    context: OrderContext,
    evaluations: TrialEvaluation[]
  ): CombinationResult {
    const evaluationsById = new Map(
      evaluations.map((e) => [e.trial.couponId, e])
    );

    const sorted = [...coupons].sort((a, b) => {
      const priorityOrder = [
        CouponType.MEMBER_DISCOUNT,
        CouponType.DISCOUNT,
        CouponType.FULL_REDUCTION,
        CouponType.CASH,
        CouponType.BUY_X_GET_Y,
        CouponType.SHIPPING
      ];
      return priorityOrder.indexOf(a.type) - priorityOrder.indexOf(b.type);
    });

    let runningProductAmount = context.productAmount;
    let totalProductDiscount = 0;
    let totalShippingDiscount = 0;
    const appliedCoupons: AppliedCoupon[] = [];
    const steps: CalculationStep[] = [];
    let stepNum = 1;
    const shippingFee = context.shipping?.baseFee || 0;
    let remainingShipping = shippingFee;

    const stackingResult = this.stackingValidator.filterCombinations(coupons);
    const isStackable = stackingResult.length > 0;

    if (coupons.length > 0) {
      steps.push({
        step: stepNum++,
        type: 'combination_selected',
        beforeAmount: context.originalAmount,
        afterAmount: context.originalAmount,
        detail: `选择组合: ${coupons.map((c) => c.name).join(', ') || '无优惠券'}`,
        timestamp: new Date()
      });
    }

    for (const coupon of sorted) {
      const ev = evaluationsById.get(coupon.id);
      if (!ev) continue;

      const thresholdResult = this.thresholdValidator.validate(
        coupon.threshold,
        context
      );

      steps.push({
        step: stepNum++,
        type: 'threshold_check',
        couponId: coupon.id,
        beforeAmount: runningProductAmount,
        afterAmount: runningProductAmount,
        detail: `[${coupon.name}] 门槛校验通过`,
        timestamp: new Date()
      });

      const discountResult = this.calculator.calculate(
        coupon,
        context,
        runningProductAmount,
        thresholdResult.matchedProducts
      );

      if (coupon.type === CouponType.SHIPPING) {
        const shipDiscount = Math.min(discountResult.shippingDiscount, remainingShipping);
        totalShippingDiscount += shipDiscount;
        remainingShipping -= shipDiscount;

        appliedCoupons.push({
          couponId: coupon.id,
          couponName: coupon.name,
          couponType: coupon.type,
          discountAmount: 0,
          shippingDiscount: shipDiscount,
          productBreakdown: {},
          description: `运费优惠 ${shipDiscount.toFixed(2)} 元`
        });

        steps.push({
          step: stepNum++,
          type: 'shipping_calc',
          couponId: coupon.id,
          beforeAmount: shippingFee - (totalShippingDiscount - shipDiscount),
          afterAmount: shippingFee - totalShippingDiscount,
          detail: `[${coupon.name}] 运费减免 ${shipDiscount.toFixed(2)} 元`,
          timestamp: new Date()
        });
      } else {
        const actualDiscount = Math.min(discountResult.productDiscount, runningProductAmount);
        totalProductDiscount += actualDiscount;
        runningProductAmount -= actualDiscount;

        appliedCoupons.push({
          couponId: coupon.id,
          couponName: coupon.name,
          couponType: coupon.type,
          discountAmount: actualDiscount,
          shippingDiscount: 0,
          productBreakdown: discountResult.productBreakdown,
          description: this.generateCouponDescription(coupon, actualDiscount)
        });

        steps.push({
          step: stepNum++,
          type: 'discount_applied',
          couponId: coupon.id,
          beforeAmount: runningProductAmount + actualDiscount,
          afterAmount: runningProductAmount,
          detail: `[${coupon.name}] 减免商品金额 ${actualDiscount.toFixed(2)} 元`,
          timestamp: new Date()
        });
      }
    }

    const finalAmount = Math.max(0, runningProductAmount + remainingShipping);

    return {
      coupons: sorted,
      totalProductDiscount,
      totalShippingDiscount,
      finalAmount,
      appliedCoupons,
      steps
    };
  }

  private generateCouponDescription(coupon: Coupon, amount: number): string {
    const typeLabel = this.getCouponTypeLabel(coupon.type);
    return `【${typeLabel}】使用「${coupon.name}」，优惠 ${amount.toFixed(2)} 元`;
  }

  private getCouponTypeLabel(type: CouponType): string {
    const labels: Record<CouponType, string> = {
      [CouponType.FULL_REDUCTION]: '满减券',
      [CouponType.DISCOUNT]: '折扣券',
      [CouponType.CASH]: '代金券',
      [CouponType.SHIPPING]: '运费券',
      [CouponType.MEMBER_DISCOUNT]: '会员折扣',
      [CouponType.BUY_X_GET_Y]: '买赠券'
    };
    return labels[type] || '优惠券';
  }

  private createEmptyResult(context: OrderContext): CombinationResult {
    return {
      coupons: [],
      totalProductDiscount: 0,
      totalShippingDiscount: 0,
      finalAmount: context.originalAmount,
      appliedCoupons: [],
      steps: [
        {
          step: 1,
          type: 'combination_selected',
          beforeAmount: context.originalAmount,
          afterAmount: context.originalAmount,
          detail: '无可使用的优惠券组合',
          timestamp: new Date()
        }
      ]
    };
  }
}
