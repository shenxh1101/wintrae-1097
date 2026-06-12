import {
  Coupon,
  CouponBenefit,
  CouponType,
  OrderContext,
  Product
} from './types';

export interface DiscountResult {
  productDiscount: number;
  shippingDiscount: number;
  productBreakdown: Record<string, number>;
}

export class CouponCalculator {
  calculate(
    coupon: Coupon,
    context: OrderContext,
    currentAmount: number,
    matchedProducts: Product[]
  ): DiscountResult {
    const breakdown: Record<string, number> = {};
    let productDiscount = 0;
    let shippingDiscount = 0;

    switch (coupon.type) {
      case CouponType.FULL_REDUCTION:
        productDiscount = this.calcFullReduction(
          coupon.benefit,
          currentAmount,
          matchedProducts,
          breakdown
        );
        break;

      case CouponType.DISCOUNT:
        productDiscount = this.calcDiscount(
          coupon.benefit,
          currentAmount,
          matchedProducts,
          breakdown
        );
        break;

      case CouponType.CASH:
        productDiscount = this.calcCash(
          coupon.benefit,
          currentAmount,
          matchedProducts,
          breakdown
        );
        break;

      case CouponType.SHIPPING:
        shippingDiscount = this.calcShipping(
          coupon.benefit,
          context
        );
        break;

      case CouponType.MEMBER_DISCOUNT:
        productDiscount = this.calcMemberDiscount(
          coupon.benefit,
          context,
          currentAmount,
          matchedProducts,
          breakdown
        );
        break;

      case CouponType.BUY_X_GET_Y:
        productDiscount = this.calcBuyXGetY(
          coupon.benefit,
          matchedProducts,
          breakdown
        );
        break;
    }

    productDiscount = Math.min(productDiscount, currentAmount);
    productDiscount = this.round(productDiscount);
    shippingDiscount = this.round(shippingDiscount);

    if (context.shipping) {
      shippingDiscount = Math.min(shippingDiscount, context.shipping.baseFee);
    }

    return {
      productDiscount,
      shippingDiscount,
      productBreakdown: breakdown
    };
  }

  private allocateDiscountByPrice(
    discount: number,
    products: Product[],
    breakdown: Record<string, number>
  ): void {
    if (products.length === 0 || discount <= 0) return;

    const totalAmount = products.reduce(
      (sum, p) => sum + p.price * p.quantity,
      0
    );

    if (totalAmount <= 0) return;

    let allocated = 0;
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      const pAmount = p.price * p.quantity;
      const proportion = pAmount / totalAmount;
      let share = Math.floor(discount * proportion * 100) / 100;

      if (i === products.length - 1) {
        share = discount - allocated;
      }

      share = Math.min(share, pAmount);
      breakdown[p.id] = (breakdown[p.id] || 0) + this.round(share);
      allocated += share;
    }
  }

  private calcFullReduction(
    benefit: CouponBenefit,
    _currentAmount: number,
    matchedProducts: Product[],
    breakdown: Record<string, number>
  ): number {
    if (!benefit.discountAmount) return 0;

    const matchedAmount = matchedProducts.reduce(
      (sum, p) => sum + p.price * p.quantity,
      0
    );

    let discount = benefit.discountAmount;
    if (benefit.maxDiscountAmount && discount > benefit.maxDiscountAmount) {
      discount = benefit.maxDiscountAmount;
    }
    discount = Math.min(discount, matchedAmount);

    this.allocateDiscountByPrice(discount, matchedProducts, breakdown);
    return discount;
  }

  private calcDiscount(
    benefit: CouponBenefit,
    _currentAmount: number,
    matchedProducts: Product[],
    breakdown: Record<string, number>
  ): number {
    if (!benefit.discountPercent) return 0;

    const matchedAmount = matchedProducts.reduce(
      (sum, p) => sum + p.price * p.quantity,
      0
    );

    let discount = matchedAmount * (1 - benefit.discountPercent);

    if (benefit.maxDiscountAmount && discount > benefit.maxDiscountAmount) {
      discount = benefit.maxDiscountAmount;
    }

    this.allocateDiscountByPrice(discount, matchedProducts, breakdown);
    return discount;
  }

  private calcCash(
    benefit: CouponBenefit,
    _currentAmount: number,
    matchedProducts: Product[],
    breakdown: Record<string, number>
  ): number {
    if (!benefit.discountAmount) return 0;

    const matchedAmount = matchedProducts.reduce(
      (sum, p) => sum + p.price * p.quantity,
      0
    );

    const discount = Math.min(benefit.discountAmount, matchedAmount);
    this.allocateDiscountByPrice(discount, matchedProducts, breakdown);
    return discount;
  }

  private calcShipping(
    benefit: CouponBenefit,
    context: OrderContext
  ): number {
    if (!context.shipping) return 0;

    let discount = 0;
    const baseFee = context.shipping.baseFee;

    if (benefit.shippingDiscountAmount) {
      discount = benefit.shippingDiscountAmount;
    } else if (benefit.shippingDiscountPercent) {
      discount = baseFee * (1 - benefit.shippingDiscountPercent);
    } else {
      discount = baseFee;
    }

    if (benefit.maxDiscountAmount && discount > benefit.maxDiscountAmount) {
      discount = benefit.maxDiscountAmount;
    }

    return Math.min(discount, baseFee);
  }

  private calcMemberDiscount(
    benefit: CouponBenefit,
    context: OrderContext,
    _currentAmount: number,
    matchedProducts: Product[],
    breakdown: Record<string, number>
  ): number {
    const percent = benefit.discountPercent || this.getDefaultMemberDiscount(context.user.level);

    const matchedAmount = matchedProducts.reduce(
      (sum, p) => sum + p.price * p.quantity,
      0
    );

    let discount = matchedAmount * (1 - percent);

    if (benefit.maxDiscountAmount && discount > benefit.maxDiscountAmount) {
      discount = benefit.maxDiscountAmount;
    }

    this.allocateDiscountByPrice(discount, matchedProducts, breakdown);
    return discount;
  }

  private getDefaultMemberDiscount(level: number): number {
    const discounts: Record<number, number> = {
      1: 0.98,
      2: 0.95,
      3: 0.92,
      4: 0.90,
      5: 0.88,
      6: 0.85,
      7: 0.82,
      8: 0.80,
      9: 0.78,
      10: 0.75
    };
    return discounts[level] || 1;
  }

  private calcBuyXGetY(
    benefit: CouponBenefit,
    matchedProducts: Product[],
    breakdown: Record<string, number>
  ): number {
    if (!benefit.buyX || !benefit.getY) return 0;

    const sorted = [...matchedProducts].sort((a, b) => a.price - b.price);
    let totalDiscount = 0;
    let totalQty = sorted.reduce((sum, p) => sum + p.quantity, 0);
    const x = benefit.buyX;
    const y = benefit.getY;
    const sets = Math.floor(totalQty / (x + y));

    if (sets <= 0) return 0;

    let freeItemsLeft = sets * y;

    for (const p of sorted) {
      if (freeItemsLeft <= 0) break;
      const freeCount = Math.min(p.quantity, freeItemsLeft);
      const discount = freeCount * p.price;
      breakdown[p.id] = (breakdown[p.id] || 0) + this.round(discount);
      totalDiscount += discount;
      freeItemsLeft -= freeCount;
    }

    return totalDiscount;
  }

  private round(value: number): number {
    return Math.round(value * 100) / 100;
  }
}
