export enum CouponType {
  FULL_REDUCTION = 'full_reduction',
  DISCOUNT = 'discount',
  CASH = 'cash',
  SHIPPING = 'shipping',
  MEMBER_DISCOUNT = 'member_discount',
  BUY_X_GET_Y = 'buy_x_get_y'
}

export enum ThresholdType {
  AMOUNT = 'amount',
  QUANTITY = 'quantity',
  CATEGORY = 'category',
  PRODUCT = 'product'
}

export enum StackingPolicy {
  EXCLUSIVE = 'exclusive',
  STACK_WITH_SAME_TYPE = 'stack_with_same_type',
  STACK_WITH_OTHER_TYPES = 'stack_with_other_types',
  UNLIMITED = 'unlimited'
}

export enum SceneType {
  ECOMMERCE = 'ecommerce',
  FOOD_DELIVERY = 'food_delivery',
  MEMBERSHIP = 'membership',
  UNIVERSAL = 'universal'
}

export enum UnavailableReason {
  THRESHOLD_NOT_MET = 'threshold_not_met',
  EXPIRED = 'expired',
  NOT_STARTED = 'not_started',
  STACKING_CONFLICT = 'stacking_conflict',
  SCENE_NOT_APPLICABLE = 'scene_not_applicable',
  CATEGORY_NOT_MATCH = 'category_not_match',
  PRODUCT_NOT_MATCH = 'product_not_match',
  USER_LEVEL_INSUFFICIENT = 'user_level_insufficient',
  MAX_USE_COUNT_REACHED = 'max_use_count_reached',
  REGION_NOT_SUPPORTED = 'region_not_supported'
}

export interface Product {
  id: string;
  name: string;
  sku?: string;
  price: number;
  quantity: number;
  categoryId?: string;
  categoryName?: string;
  tags?: string[];
  weight?: number;
  isShippingFree?: boolean;
}

export interface UserInfo {
  id: string;
  level: number;
  levelName?: string;
  isNewUser?: boolean;
  tags?: string[];
  region?: string;
}

export interface ShippingInfo {
  baseFee: number;
  weight?: number;
  distance?: number;
  region?: string;
}

export interface CouponThreshold {
  type: ThresholdType;
  minAmount?: number;
  minQuantity?: number;
  categoryIds?: string[];
  productIds?: string[];
  userLevels?: number[];
  regions?: string[];
  startTime?: Date;
  endTime?: Date;
  maxUseCountPerUser?: number;
}

export interface CouponBenefit {
  discountAmount?: number;
  discountPercent?: number;
  maxDiscountAmount?: number;
  shippingDiscountAmount?: number;
  shippingDiscountPercent?: number;
  buyX?: number;
  getY?: number;
}

export interface Coupon {
  id: string;
  name: string;
  type: CouponType;
  description?: string;
  scene: SceneType[];
  threshold: CouponThreshold;
  benefit: CouponBenefit;
  stackingPolicy: StackingPolicy;
  priority: number;
  stock?: number;
  usedCount?: number;
  metadata?: Record<string, any>;
}

export interface OrderContext {
  id: string;
  scene: SceneType;
  products: Product[];
  user: UserInfo;
  shipping?: ShippingInfo;
  originalAmount: number;
  productAmount: number;
  createdAt: Date;
  metadata?: Record<string, any>;
}

export interface CouponTrialResult {
  couponId: string;
  couponName: string;
  couponType: CouponType;
  isAvailable: boolean;
  unavailableReasons: UnavailableReason[];
  discountAmount: number;
  shippingDiscount: number;
  matchedProducts: string[];
  finalAmountAfter: number;
}

export interface AppliedCoupon {
  couponId: string;
  couponName: string;
  couponType: CouponType;
  discountAmount: number;
  shippingDiscount: number;
  productBreakdown: Record<string, number>;
  description: string;
}

export interface CalculationStep {
  step: number;
  type: 'threshold_check' | 'discount_applied' | 'stacking_check' | 'combination_selected' | 'shipping_calc';
  couponId?: string;
  beforeAmount: number;
  afterAmount: number;
  detail: string;
  timestamp: Date;
}

export interface CalculationResult {
  orderId: string;
  originalAmount: number;
  productDiscount: number;
  shippingDiscount: number;
  totalDiscount: number;
  finalProductAmount: number;
  finalShippingFee: number;
  finalAmount: number;
  appliedCoupons: AppliedCoupon[];
  availableCoupons: CouponTrialResult[];
  unavailableCoupons: CouponTrialResult[];
  steps: CalculationStep[];
  explanation: string;
  displayDetails: DisplayDetail[];
  snapshotId: string;
}

export interface DisplayDetail {
  type: 'original' | 'discount' | 'shipping' | 'final' | 'member';
  label: string;
  value: number;
  prefix?: string;
  suffix?: string;
  highlight?: boolean;
}

export interface Snapshot {
  id: string;
  orderContext: OrderContext;
  coupons: Coupon[];
  result: CalculationResult;
  createdAt: Date;
}
