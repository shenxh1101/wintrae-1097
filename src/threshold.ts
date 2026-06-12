import { CouponThreshold, OrderContext, Product, UnavailableReason } from './types';

export class ThresholdValidator {
  private getMatchedProducts(
    products: Product[],
    threshold: CouponThreshold
  ): Product[] {
    let matched = [...products];

    if (threshold.categoryIds && threshold.categoryIds.length > 0) {
      matched = matched.filter(
        (p) => p.categoryId && threshold.categoryIds!.includes(p.categoryId)
      );
    }

    if (threshold.productIds && threshold.productIds.length > 0) {
      matched = matched.filter((p) => threshold.productIds!.includes(p.id));
    }

    return matched;
  }

  private calculateMatchedAmount(products: Product[]): number {
    return products.reduce((sum, p) => sum + p.price * p.quantity, 0);
  }

  private calculateMatchedQuantity(products: Product[]): number {
    return products.reduce((sum, p) => sum + p.quantity, 0);
  }

  validate(
    threshold: CouponThreshold,
    context: OrderContext
  ): { valid: boolean; reasons: UnavailableReason[]; matchedProducts: Product[] } {
    const reasons: UnavailableReason[] = [];
    const matchedProducts = this.getMatchedProducts(context.products, threshold);

    const now = context.createdAt;

    if (threshold.startTime && now < threshold.startTime) {
      reasons.push(UnavailableReason.NOT_STARTED);
    }

    if (threshold.endTime && now > threshold.endTime) {
      reasons.push(UnavailableReason.EXPIRED);
    }

    if (threshold.userLevels && threshold.userLevels.length > 0) {
      if (!threshold.userLevels.includes(context.user.level)) {
        reasons.push(UnavailableReason.USER_LEVEL_INSUFFICIENT);
      }
    }

    if (threshold.regions && threshold.regions.length > 0) {
      if (context.user.region && !threshold.regions.includes(context.user.region)) {
        reasons.push(UnavailableReason.REGION_NOT_SUPPORTED);
      }
    }

    const matchedAmount = this.calculateMatchedAmount(matchedProducts);
    const matchedQuantity = this.calculateMatchedQuantity(matchedProducts);

    if (threshold.minAmount && matchedAmount < threshold.minAmount) {
      reasons.push(UnavailableReason.THRESHOLD_NOT_MET);
    }

    if (threshold.minQuantity && matchedQuantity < threshold.minQuantity) {
      reasons.push(UnavailableReason.THRESHOLD_NOT_MET);
    }

    if (
      (threshold.categoryIds && threshold.categoryIds.length > 0) ||
      (threshold.productIds && threshold.productIds.length > 0)
    ) {
      if (matchedProducts.length === 0) {
        if (threshold.categoryIds && threshold.categoryIds.length > 0) {
          reasons.push(UnavailableReason.CATEGORY_NOT_MATCH);
        }
        if (threshold.productIds && threshold.productIds.length > 0) {
          reasons.push(UnavailableReason.PRODUCT_NOT_MATCH);
        }
      }
    }

    return {
      valid: reasons.length === 0,
      reasons,
      matchedProducts
    };
  }
}
