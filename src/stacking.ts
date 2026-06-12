import { Coupon, StackingPolicy, CouponType } from './types';

export class StackingValidator {
  canStack(
    coupon: Coupon,
    appliedCoupons: Coupon[]
  ): { canStack: boolean; conflictWith?: string } {
    if (appliedCoupons.length === 0) {
      return { canStack: true };
    }

    switch (coupon.stackingPolicy) {
      case StackingPolicy.EXCLUSIVE:
        return {
          canStack: false,
          conflictWith: appliedCoupons[0].id
        };

      case StackingPolicy.STACK_WITH_SAME_TYPE:
        for (const applied of appliedCoupons) {
          if (applied.type !== coupon.type) {
            return {
              canStack: false,
              conflictWith: applied.id
            };
          }
          if (applied.stackingPolicy === StackingPolicy.EXCLUSIVE) {
            return {
              canStack: false,
              conflictWith: applied.id
            };
          }
          if (applied.stackingPolicy === StackingPolicy.STACK_WITH_OTHER_TYPES) {
            return {
              canStack: false,
              conflictWith: applied.id
            };
          }
        }
        return { canStack: true };

      case StackingPolicy.STACK_WITH_OTHER_TYPES:
        for (const applied of appliedCoupons) {
          if (applied.type === coupon.type) {
            return {
              canStack: false,
              conflictWith: applied.id
            };
          }
          if (applied.stackingPolicy === StackingPolicy.EXCLUSIVE) {
            return {
              canStack: false,
              conflictWith: applied.id
            };
          }
          if (applied.stackingPolicy === StackingPolicy.STACK_WITH_SAME_TYPE) {
            return {
              canStack: false,
              conflictWith: applied.id
            };
          }
        }
        return { canStack: true };

      case StackingPolicy.UNLIMITED:
        for (const applied of appliedCoupons) {
          if (applied.stackingPolicy === StackingPolicy.EXCLUSIVE) {
            return {
              canStack: false,
              conflictWith: applied.id
            };
          }
        }
        return { canStack: true };

      default:
        return { canStack: false, conflictWith: appliedCoupons[0].id };
    }
  }

  filterCombinations(availableCoupons: Coupon[]): Coupon[][] {
    const validCombinations: Coupon[][] = [];
    const n = availableCoupons.length;

    const sorted = [...availableCoupons].sort((a, b) => b.priority - a.priority);

    const validateCombination = (combo: Coupon[]): boolean => {
      for (let i = 0; i < combo.length; i++) {
        const appliedSoFar = combo.slice(0, i);
        const result = this.canStack(combo[i], appliedSoFar);
        if (!result.canStack) {
          return false;
        }
      }
      return true;
    };

    const generateCombinations = (start: number, current: Coupon[]) => {
      if (current.length > 0 && validateCombination(current)) {
        validCombinations.push([...current]);
      }

      if (current.length >= Math.min(n, 5)) return;

      for (let i = start; i < n; i++) {
        current.push(sorted[i]);
        generateCombinations(i + 1, current);
        current.pop();
      }
    };

    for (let i = 0; i < n; i++) {
      generateCombinations(i, []);
    }

    validCombinations.push([]);

    return validCombinations;
  }
}
