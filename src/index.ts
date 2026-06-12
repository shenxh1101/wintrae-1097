import {
  OrderContext,
  Coupon,
  Product,
  UserInfo,
  ShippingInfo,
  CalculationResult,
  CouponTrialResult,
  SceneType,
  CouponType,
  UnavailableReason,
  CalculationStep,
  DisplayDetail
} from './types';
import { CouponTrialEngine, TrialEvaluation } from './trial';
import { CombinationOptimizer } from './optimizer';
import { ExplanationFormatter } from './explanation';
import { SnapshotManager } from './snapshot';
import { ThresholdValidator } from './threshold';
import { StackingValidator } from './stacking';
import { CouponCalculator } from './calculator';

export interface CreateOrderContextOptions {
  scene: SceneType;
  products: Product[];
  user: UserInfo;
  shipping?: ShippingInfo;
  orderId?: string;
  createdAt?: Date;
  metadata?: Record<string, any>;
}

export class CouponSDK {
  private trialEngine: CouponTrialEngine;
  private optimizer: CombinationOptimizer;
  private formatter: ExplanationFormatter;
  private snapshotManager: SnapshotManager;
  private thresholdValidator: ThresholdValidator;
  private stackingValidator: StackingValidator;
  private calculator: CouponCalculator;
  private loadedCoupons: Map<string, Coupon>;

  constructor() {
    this.trialEngine = new CouponTrialEngine();
    this.optimizer = new CombinationOptimizer();
    this.formatter = new ExplanationFormatter();
    this.snapshotManager = new SnapshotManager();
    this.thresholdValidator = new ThresholdValidator();
    this.stackingValidator = new StackingValidator();
    this.calculator = new CouponCalculator();
    this.loadedCoupons = new Map();
  }

  createOrderContext(options: CreateOrderContextOptions): OrderContext {
    const productAmount = options.products.reduce(
      (sum, p) => sum + p.price * p.quantity,
      0
    );
    const shippingFee = options.shipping?.baseFee || 0;

    return {
      id: options.orderId || `order_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      scene: options.scene,
      products: options.products,
      user: options.user,
      shipping: options.shipping,
      originalAmount: productAmount + shippingFee,
      productAmount,
      createdAt: options.createdAt || new Date(),
      metadata: options.metadata
    };
  }

  loadCoupons(coupons: Coupon[]): void {
    for (const coupon of coupons) {
      this.loadedCoupons.set(coupon.id, coupon);
    }
  }

  addCoupon(coupon: Coupon): void {
    this.loadedCoupons.set(coupon.id, coupon);
  }

  removeCoupon(couponId: string): boolean {
    return this.loadedCoupons.delete(couponId);
  }

  clearCoupons(): void {
    this.loadedCoupons.clear();
  }

  getLoadedCoupons(): Coupon[] {
    return Array.from(this.loadedCoupons.values());
  }

  trialAvailableCoupons(context: OrderContext): CouponTrialResult[] {
    const coupons = this.getLoadedCoupons();
    const { available } = this.trialEngine.trialCoupons(coupons, context);
    return available.map((e) => e.trial);
  }

  trialAllCoupons(
    context: OrderContext
  ): {
    available: CouponTrialResult[];
    unavailable: CouponTrialResult[];
  } {
    const coupons = this.getLoadedCoupons();
    const result = this.trialEngine.trialCoupons(coupons, context);
    return {
      available: result.available.map((e) => e.trial),
      unavailable: result.unavailable.map((e) => e.trial)
    };
  }

  selectBestCombination(context: OrderContext): CalculationResult {
    const coupons = this.getLoadedCoupons();
    const { available, unavailable } = this.trialEngine.trialCoupons(coupons, context);

    const comboResult = this.optimizer.findBestCombination(available, context);

    const shippingFee = context.shipping?.baseFee || 0;
    const finalProductAmount = context.productAmount - comboResult.totalProductDiscount;
    const finalShippingFee = shippingFee - comboResult.totalShippingDiscount;

    const availableTrials = available.map((e) => e.trial);
    const unavailableTrials = unavailable.map((e) => e.trial);

    const result: CalculationResult = {
      orderId: context.id,
      originalAmount: context.originalAmount,
      productDiscount: comboResult.totalProductDiscount,
      shippingDiscount: comboResult.totalShippingDiscount,
      totalDiscount: comboResult.totalProductDiscount + comboResult.totalShippingDiscount,
      finalProductAmount,
      finalShippingFee,
      finalAmount: finalProductAmount + finalShippingFee,
      appliedCoupons: comboResult.appliedCoupons,
      availableCoupons: availableTrials,
      unavailableCoupons: unavailableTrials,
      steps: comboResult.steps,
      explanation: '',
      displayDetails: [],
      snapshotId: ''
    };

    result.explanation = this.formatter.formatExplanation(result, context);
    result.displayDetails = this.formatter.formatDisplayDetails(result, context);

    const snapshot = this.snapshotManager.createSnapshot(context, coupons, result);
    result.snapshotId = snapshot.id;

    return result;
  }

  calculate(context: OrderContext, selectedCouponIds: string[]): CalculationResult {
    const coupons = this.getLoadedCoupons();
    const { available, unavailable } = this.trialEngine.trialCoupons(coupons, context);

    const availableById = new Map(available.map((e) => [e.trial.couponId, e]));
    const selectedEvaluations: TrialEvaluation[] = [];
    const unavailableForStacking: CouponTrialResult[] = [];

    const selectedCouponObjs: Coupon[] = [];
    for (const id of selectedCouponIds) {
      const ev = availableById.get(id);
      if (ev) {
        selectedEvaluations.push(ev);
        const coupon = this.loadedCoupons.get(id);
        if (coupon) {
          selectedCouponObjs.push(coupon);
        }
      } else {
        const unavailTrial = unavailable.find((e) => e.trial.couponId === id);
        if (unavailTrial) {
          unavailableForStacking.push(unavailTrial.trial);
        }
      }
    }

    const stackedUnavailable = this.validateStacking(selectedCouponObjs);
    for (const conflictCoupon of stackedUnavailable) {
      const ev = availableById.get(conflictCoupon);
      if (ev) {
        ev.trial.isAvailable = false;
        ev.trial.unavailableReasons.push(UnavailableReason.STACKING_CONFLICT);
      }
    }

    const validEvaluations = selectedEvaluations.filter(
      (e) =>
        e.trial.isAvailable &&
        !unavailableForStacking.find((u) => u.couponId === e.trial.couponId)
    );

    const comboResult = this.optimizer.findBestCombination(validEvaluations, context);

    const shippingFee = context.shipping?.baseFee || 0;
    const finalProductAmount = context.productAmount - comboResult.totalProductDiscount;
    const finalShippingFee = shippingFee - comboResult.totalShippingDiscount;

    const allUnavailable = [
      ...unavailable.map((e) => e.trial),
      ...unavailableForStacking
    ];

    const result: CalculationResult = {
      orderId: context.id,
      originalAmount: context.originalAmount,
      productDiscount: comboResult.totalProductDiscount,
      shippingDiscount: comboResult.totalShippingDiscount,
      totalDiscount: comboResult.totalProductDiscount + comboResult.totalShippingDiscount,
      finalProductAmount,
      finalShippingFee,
      finalAmount: finalProductAmount + finalShippingFee,
      appliedCoupons: comboResult.appliedCoupons,
      availableCoupons: available
        .map((e) => e.trial)
        .filter((t) => !unavailableForStacking.find((u) => u.couponId === t.couponId)),
      unavailableCoupons: allUnavailable,
      steps: comboResult.steps,
      explanation: '',
      displayDetails: [],
      snapshotId: ''
    };

    result.explanation = this.formatter.formatExplanation(result, context);
    result.displayDetails = this.formatter.formatDisplayDetails(result, context);

    const snapshot = this.snapshotManager.createSnapshot(context, coupons, result);
    result.snapshotId = snapshot.id;

    return result;
  }

  private validateStacking(coupons: Coupon[]): string[] {
    const conflicts: string[] = [];
    for (let i = 0; i < coupons.length; i++) {
      const appliedSoFar = coupons.slice(0, i);
      const result = this.stackingValidator.canStack(coupons[i], appliedSoFar);
      if (!result.canStack) {
        conflicts.push(coupons[i].id);
      }
    }
    return conflicts;
  }

  explainCoupon(result: CalculationResult, couponId: string): string | null {
    const applied = result.appliedCoupons.find((c) => c.couponId === couponId);
    if (applied) {
      const context = this.getContextFromSnapshot(result.snapshotId);
      if (context) {
        return this.formatter.formatAppliedCouponDetail(applied, context);
      }
      return applied.description;
    }

    const unavailable = result.unavailableCoupons.find((c) => c.couponId === couponId);
    if (unavailable) {
      return `优惠券「${unavailable.couponName}」不可用: ${this.formatter.formatUnavailableReasons(unavailable).join('、')}`;
    }

    const available = result.availableCoupons.find((c) => c.couponId === couponId);
    if (available) {
      return `优惠券「${available.couponName}」可用，可优惠 ${available.discountAmount.toFixed(2)} 元${
        available.shippingDiscount > 0 ? `（含运费优惠 ${available.shippingDiscount.toFixed(2)} 元）` : ''
      }`;
    }

    return null;
  }

  explainAll(result: CalculationResult): string {
    return result.explanation;
  }

  getDisplayDetails(result: CalculationResult): DisplayDetail[] {
    return result.displayDetails;
  }

  getUnavailableReasons(result: CalculationResult, couponId: string): string[] {
    const trial = result.unavailableCoupons.find((c) => c.couponId === couponId);
    if (!trial) return [];
    return this.formatter.formatUnavailableReasons(trial);
  }

  validateThreshold(coupon: Coupon, context: OrderContext): {
    valid: boolean;
    reasons: string[];
    matchedProducts: string[];
  } {
    const result = this.thresholdValidator.validate(coupon.threshold, context);
    return {
      valid: result.valid,
      reasons: result.reasons.map((r) => this.formatter.getUnavailableReasonText(r)),
      matchedProducts: result.matchedProducts.map((p) => p.id)
    };
  }

  getCalculationSteps(result: CalculationResult): CalculationStep[] {
    return result.steps;
  }

  revertCalculation(snapshotId: string): CalculationResult | undefined {
    return this.snapshotManager.revertToSnapshot(snapshotId);
  }

  listSnapshots(): Array<{ id: string; createdAt: Date; finalAmount: number }> {
    return this.snapshotManager.listSnapshots();
  }

  clearSnapshots(): void {
    this.snapshotManager.clearSnapshots();
  }

  private getContextFromSnapshot(snapshotId: string): OrderContext | null {
    const snapshot = this.snapshotManager.getSnapshot(snapshotId);
    return snapshot ? snapshot.orderContext : null;
  }
}

export * from './types';
export { CouponCalculator } from './calculator';
export { ThresholdValidator } from './threshold';
export { StackingValidator } from './stacking';
export { CouponTrialEngine } from './trial';
export { CombinationOptimizer } from './optimizer';
export { ExplanationFormatter } from './explanation';
export { SnapshotManager } from './snapshot';
