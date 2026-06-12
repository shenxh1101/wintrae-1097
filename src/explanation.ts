import {
  CalculationResult,
  CouponTrialResult,
  UnavailableReason,
  DisplayDetail,
  AppliedCoupon,
  CouponType,
  OrderContext
} from './types';

const UNAVAILABLE_REASON_MAP: Record<UnavailableReason, string> = {
  [UnavailableReason.THRESHOLD_NOT_MET]: '未达到使用门槛',
  [UnavailableReason.EXPIRED]: '优惠券已过期',
  [UnavailableReason.NOT_STARTED]: '活动尚未开始',
  [UnavailableReason.STACKING_CONFLICT]: '与其他优惠券冲突',
  [UnavailableReason.SCENE_NOT_APPLICABLE]: '不适用于当前场景',
  [UnavailableReason.CATEGORY_NOT_MATCH]: '商品品类不匹配',
  [UnavailableReason.PRODUCT_NOT_MATCH]: '指定商品未选购',
  [UnavailableReason.USER_LEVEL_INSUFFICIENT]: '会员等级不足',
  [UnavailableReason.MAX_USE_COUNT_REACHED]: '使用次数已达上限',
  [UnavailableReason.REGION_NOT_SUPPORTED]: '当前地区不可用'
};

const COUPON_TYPE_LABEL: Record<CouponType, string> = {
  [CouponType.FULL_REDUCTION]: '满减券',
  [CouponType.DISCOUNT]: '折扣券',
  [CouponType.CASH]: '代金券',
  [CouponType.SHIPPING]: '运费券',
  [CouponType.MEMBER_DISCOUNT]: '会员折扣',
  [CouponType.BUY_X_GET_Y]: '买赠券'
};

export class ExplanationFormatter {
  formatExplanation(
    result: CalculationResult,
    context: OrderContext
  ): string {
    const lines: string[] = [];

    lines.push(`订单原价: ${context.originalAmount.toFixed(2)} 元`);

    if (result.appliedCoupons.length > 0) {
      lines.push('\n已使用优惠券:');
      for (const applied of result.appliedCoupons) {
        if (applied.shippingDiscount > 0) {
          lines.push(
            `  · ${applied.couponName}（${this.getCouponTypeLabel(applied.couponType)}）: 运费减免 ${applied.shippingDiscount.toFixed(2)} 元`
          );
        }
        if (applied.discountAmount > 0) {
          lines.push(
            `  · ${applied.couponName}（${this.getCouponTypeLabel(applied.couponType)}）: 减免 ${applied.discountAmount.toFixed(2)} 元`
          );
        }
      }
    }

    lines.push(`\n商品原价: ${context.productAmount.toFixed(2)} 元`);
    if (result.productDiscount > 0) {
      lines.push(`商品优惠: -${result.productDiscount.toFixed(2)} 元`);
    }
    lines.push(`商品实付: ${result.finalProductAmount.toFixed(2)} 元`);

    if (context.shipping) {
      lines.push(`\n运费原价: ${context.shipping.baseFee.toFixed(2)} 元`);
      if (result.shippingDiscount > 0) {
        lines.push(`运费优惠: -${result.shippingDiscount.toFixed(2)} 元`);
      }
      lines.push(`运费实付: ${result.finalShippingFee.toFixed(2)} 元`);
    }

    lines.push(`\n应付总额: ${result.finalAmount.toFixed(2)} 元`);

    return lines.join('\n');
  }

  formatDisplayDetails(
    result: CalculationResult,
    context: OrderContext
  ): DisplayDetail[] {
    const details: DisplayDetail[] = [];

    details.push({
      type: 'original',
      label: '商品金额',
      value: context.productAmount,
      suffix: '元'
    });

    if (context.shipping) {
      details.push({
        type: 'shipping',
        label: '运费',
        value: context.shipping.baseFee,
        suffix: '元'
      });
    }

    for (const applied of result.appliedCoupons) {
      if (applied.discountAmount > 0) {
        details.push({
          type: 'discount',
          label: `${applied.couponName}`,
          value: -applied.discountAmount,
          prefix: '-',
          suffix: '元',
          highlight: true
        });
      }
      if (applied.shippingDiscount > 0) {
        details.push({
          type: 'discount',
          label: `${applied.couponName}（运费）`,
          value: -applied.shippingDiscount,
          prefix: '-',
          suffix: '元',
          highlight: true
        });
      }
    }

    details.push({
      type: 'final',
      label: '实付金额',
      value: result.finalAmount,
      suffix: '元',
      highlight: true
    });

    return details;
  }

  formatUnavailableReasons(trial: CouponTrialResult): string[] {
    return trial.unavailableReasons.map(
      (r) => UNAVAILABLE_REASON_MAP[r] || '未知原因'
    );
  }

  formatAppliedCouponDetail(applied: AppliedCoupon, context: OrderContext): string {
    const parts: string[] = [];
    parts.push(`【${this.getCouponTypeLabel(applied.couponType)}】${applied.couponName}`);

    if (applied.discountAmount > 0) {
      const affectedProducts: string[] = [];
      for (const [productId, amount] of Object.entries(applied.productBreakdown)) {
        if (amount > 0) {
          const product = context.products.find((p) => p.id === productId);
          const name = product ? product.name : productId;
          affectedProducts.push(`${name}(-${amount.toFixed(2)})`);
        }
      }
      if (affectedProducts.length > 0) {
        parts.push(`优惠商品: ${affectedProducts.join(', ')}`);
      }
      parts.push(`共减免 ${applied.discountAmount.toFixed(2)} 元`);
    }

    if (applied.shippingDiscount > 0) {
      parts.push(`运费减免 ${applied.shippingDiscount.toFixed(2)} 元`);
    }

    return parts.join(' | ');
  }

  getCouponTypeLabel(type: CouponType): string {
    return COUPON_TYPE_LABEL[type] || '优惠券';
  }

  getUnavailableReasonText(reason: UnavailableReason): string {
    return UNAVAILABLE_REASON_MAP[reason] || '未知原因';
  }
}
