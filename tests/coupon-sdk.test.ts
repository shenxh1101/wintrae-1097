import {
  CouponSDK,
  Coupon,
  CouponType,
  SceneType,
  StackingPolicy,
  ThresholdType,
  Product,
  UserInfo
} from '../src/index';

describe('CouponSDK', () => {
  let sdk: CouponSDK;

  beforeEach(() => {
    sdk = new CouponSDK();
  });

  const createTestProducts = (): Product[] => [
    {
      id: 'p1',
      name: '商品A',
      price: 100,
      quantity: 2,
      categoryId: 'cat1',
      categoryName: '电子产品'
    },
    {
      id: 'p2',
      name: '商品B',
      price: 200,
      quantity: 1,
      categoryId: 'cat2',
      categoryName: '服装'
    }
  ];

  const createTestUser = (level: number = 3): UserInfo => ({
    id: 'user1',
    level,
    levelName: '黄金会员',
    region: '北京'
  });

  const createFullReductionCoupon = (id: string, min: number, discount: number): Coupon => ({
    id,
    name: `满${min}减${discount}`,
    type: CouponType.FULL_REDUCTION,
    scene: [SceneType.UNIVERSAL],
    threshold: {
      type: ThresholdType.AMOUNT,
      minAmount: min
    },
    benefit: {
      discountAmount: discount
    },
    stackingPolicy: StackingPolicy.STACK_WITH_OTHER_TYPES,
    priority: 10,
    metadata: {}
  });

  const createDiscountCoupon = (id: string, min: number, percent: number): Coupon => ({
    id,
    name: `满${min}打${percent * 10}折`,
    type: CouponType.DISCOUNT,
    scene: [SceneType.UNIVERSAL],
    threshold: {
      type: ThresholdType.AMOUNT,
      minAmount: min
    },
    benefit: {
      discountPercent: percent
    },
    stackingPolicy: StackingPolicy.STACK_WITH_OTHER_TYPES,
    priority: 8,
    metadata: {}
  });

  const createCashCoupon = (id: string, min: number, amount: number): Coupon => ({
    id,
    name: `${amount}元代金券`,
    type: CouponType.CASH,
    scene: [SceneType.UNIVERSAL],
    threshold: {
      type: ThresholdType.AMOUNT,
      minAmount: min
    },
    benefit: {
      discountAmount: amount
    },
    stackingPolicy: StackingPolicy.STACK_WITH_OTHER_TYPES,
    priority: 12,
    metadata: {}
  });

  const createShippingCoupon = (id: string): Coupon => ({
    id,
    name: '免运费券',
    type: CouponType.SHIPPING,
    scene: [SceneType.ECOMMERCE],
    threshold: {
      type: ThresholdType.AMOUNT
    },
    benefit: {},
    stackingPolicy: StackingPolicy.STACK_WITH_OTHER_TYPES,
    priority: 5,
    metadata: {}
  });

  const createMemberCoupon = (id: string): Coupon => ({
    id,
    name: '会员专享折扣',
    type: CouponType.MEMBER_DISCOUNT,
    scene: [SceneType.UNIVERSAL],
    threshold: {
      type: ThresholdType.AMOUNT,
      userLevels: [2, 3, 4, 5]
    },
    benefit: {},
    stackingPolicy: StackingPolicy.STACK_WITH_OTHER_TYPES,
    priority: 15,
    metadata: {}
  });

  describe('createOrderContext', () => {
    it('应该正确创建订单上下文并计算金额', () => {
      const products = createTestProducts();
      const user = createTestUser();
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products,
        user,
        shipping: { baseFee: 10 }
      });

      expect(context.id).toBeTruthy();
      expect(context.scene).toBe(SceneType.ECOMMERCE);
      expect(context.products.length).toBe(2);
      expect(context.productAmount).toBe(100 * 2 + 200 * 1);
      expect(context.originalAmount).toBe(100 * 2 + 200 * 1 + 10);
      expect(context.shipping?.baseFee).toBe(10);
    });

    it('应该使用自定义订单ID', () => {
      const context = sdk.createOrderContext({
        scene: SceneType.FOOD_DELIVERY,
        products: createTestProducts(),
        user: createTestUser(),
        orderId: 'custom-order-123'
      });
      expect(context.id).toBe('custom-order-123');
    });
  });

  describe('优惠券加载和管理', () => {
    it('应该正确加载和获取优惠券', () => {
      const coupon = createFullReductionCoupon('c1', 100, 10);
      sdk.loadCoupons([coupon]);
      expect(sdk.getLoadedCoupons().length).toBe(1);

      const coupon2 = createDiscountCoupon('c2', 200, 0.9);
      sdk.addCoupon(coupon2);
      expect(sdk.getLoadedCoupons().length).toBe(2);

      sdk.removeCoupon('c1');
      expect(sdk.getLoadedCoupons().length).toBe(1);
      expect(sdk.getLoadedCoupons()[0].id).toBe('c2');

      sdk.clearCoupons();
      expect(sdk.getLoadedCoupons().length).toBe(0);
    });
  });

  describe('门槛校验', () => {
    it('应该正确识别满减券可用', () => {
      const coupon = createFullReductionCoupon('c1', 300, 50);
      sdk.addCoupon(coupon);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      const result = sdk.validateThreshold(coupon, context);
      expect(result.valid).toBe(true);
      expect(result.matchedProducts.length).toBe(2);
    });

    it('应该正确识别满减券门槛不满足', () => {
      const coupon = createFullReductionCoupon('c1', 1000, 100);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      const result = sdk.validateThreshold(coupon, context);
      expect(result.valid).toBe(false);
      expect(result.reasons).toContain('未达到使用门槛');
    });

    it('应该正确校验品类门槛', () => {
      const coupon: Coupon = {
        id: 'c1',
        name: '服装类满减',
        type: CouponType.FULL_REDUCTION,
        scene: [SceneType.UNIVERSAL],
        threshold: {
          type: ThresholdType.CATEGORY,
          categoryIds: ['cat2'],
          minAmount: 100
        },
        benefit: { discountAmount: 20 },
        stackingPolicy: StackingPolicy.UNLIMITED,
        priority: 10
      };
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      const result = sdk.validateThreshold(coupon, context);
      expect(result.valid).toBe(true);
      expect(result.matchedProducts).toContain('p2');
      expect(result.matchedProducts).not.toContain('p1');
    });

    it('应该正确校验会员等级门槛', () => {
      const coupon: Coupon = {
        id: 'c1',
        name: '钻石会员专享',
        type: CouponType.CASH,
        scene: [SceneType.UNIVERSAL],
        threshold: {
          type: ThresholdType.AMOUNT,
          userLevels: [5]
        },
        benefit: { discountAmount: 50 },
        stackingPolicy: StackingPolicy.UNLIMITED,
        priority: 10
      };

      const contextLevel3 = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser(3)
      });
      expect(sdk.validateThreshold(coupon, contextLevel3).valid).toBe(false);

      const contextLevel5 = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser(5)
      });
      expect(sdk.validateThreshold(coupon, contextLevel5).valid).toBe(true);
    });

    it('应该正确校验时间门槛', () => {
      const future = new Date(Date.now() + 86400000);
      const past = new Date(Date.now() - 86400000);

      const notStarted: Coupon = {
        id: 'c1',
        name: '未开始',
        type: CouponType.CASH,
        scene: [SceneType.UNIVERSAL],
        threshold: {
          type: ThresholdType.AMOUNT,
          startTime: future
        },
        benefit: { discountAmount: 10 },
        stackingPolicy: StackingPolicy.UNLIMITED,
        priority: 10
      };

      const expired: Coupon = {
        id: 'c2',
        name: '已过期',
        type: CouponType.CASH,
        scene: [SceneType.UNIVERSAL],
        threshold: {
          type: ThresholdType.AMOUNT,
          endTime: past
        },
        benefit: { discountAmount: 10 },
        stackingPolicy: StackingPolicy.UNLIMITED,
        priority: 10
      };

      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      expect(sdk.validateThreshold(notStarted, context).reasons).toContain('活动尚未开始');
      expect(sdk.validateThreshold(expired, context).reasons).toContain('优惠券已过期');
    });
  });

  describe('试算优惠券', () => {
    it('应该正确返回可用和不可用优惠券', () => {
      const c1 = createFullReductionCoupon('c1', 300, 50);
      const c2 = createFullReductionCoupon('c2', 1000, 200);
      const c3 = createDiscountCoupon('c3', 200, 0.8);

      sdk.loadCoupons([c1, c2, c3]);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      const { available, unavailable } = sdk.trialAllCoupons(context);
      expect(available.length).toBe(2);
      expect(unavailable.length).toBe(1);
      expect(unavailable[0].couponId).toBe('c2');
    });

    it('折扣券试算金额正确', () => {
      const coupon = createDiscountCoupon('c1', 100, 0.8);
      sdk.addCoupon(coupon);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      const available = sdk.trialAvailableCoupons(context);
      expect(available.length).toBe(1);
      expect(available[0].discountAmount).toBe(400 * 0.2);
    });

    it('应该识别场景不匹配', () => {
      const coupon: Coupon = {
        id: 'c1',
        name: '外卖专享',
        type: CouponType.FULL_REDUCTION,
        scene: [SceneType.FOOD_DELIVERY],
        threshold: { type: ThresholdType.AMOUNT, minAmount: 10 },
        benefit: { discountAmount: 5 },
        stackingPolicy: StackingPolicy.UNLIMITED,
        priority: 10
      };
      sdk.addCoupon(coupon);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      const { unavailable } = sdk.trialAllCoupons(context);
      expect(unavailable.length).toBe(1);
      expect(unavailable[0].unavailableReasons).toContain('scene_not_applicable');
    });
  });

  describe('优惠券计算', () => {
    it('满减券计算正确', () => {
      const coupon = createFullReductionCoupon('c1', 300, 50);
      sdk.addCoupon(coupon);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      const result = sdk.calculate(context, ['c1']);
      expect(result.productDiscount).toBe(50);
      expect(result.finalProductAmount).toBe(400 - 50);
    });

    it('代金券计算正确', () => {
      const coupon = createCashCoupon('c1', 100, 30);
      sdk.addCoupon(coupon);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      const result = sdk.calculate(context, ['c1']);
      expect(result.productDiscount).toBe(30);
    });

    it('运费券计算正确', () => {
      const coupon = createShippingCoupon('c1');
      sdk.addCoupon(coupon);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser(),
        shipping: { baseFee: 15 }
      });

      const result = sdk.calculate(context, ['c1']);
      expect(result.shippingDiscount).toBe(15);
      expect(result.finalShippingFee).toBe(0);
    });

    it('会员折扣计算正确', () => {
      const coupon = createMemberCoupon('c1');
      sdk.addCoupon(coupon);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser(3)
      });

      const result = sdk.calculate(context, ['c1']);
      expect(result.productDiscount).toBeGreaterThan(0);
    });

    it('买X赠Y计算正确', () => {
      const coupon: Coupon = {
        id: 'c1',
        name: '买2赠1',
        type: CouponType.BUY_X_GET_Y,
        scene: [SceneType.UNIVERSAL],
        threshold: { type: ThresholdType.QUANTITY, minQuantity: 3 },
        benefit: { buyX: 2, getY: 1 },
        stackingPolicy: StackingPolicy.UNLIMITED,
        priority: 10
      };
      sdk.addCoupon(coupon);

      const products: Product[] = [
        { id: 'p1', name: 'A', price: 100, quantity: 3 }
      ];
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products,
        user: createTestUser()
      });

      const result = sdk.calculate(context, ['c1']);
      expect(result.productDiscount).toBe(100);
      expect(result.finalProductAmount).toBe(200);
    });
  });

  describe('最优组合选择', () => {
    it('应该自动选择最优惠组合', () => {
      const c1 = createFullReductionCoupon('c1', 300, 30);
      const c2 = createDiscountCoupon('c2', 200, 0.85);

      sdk.loadCoupons([c1, c2]);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      const result = sdk.selectBestCombination(context);
      expect(result.appliedCoupons.length).toBeGreaterThan(0);
      expect(result.finalAmount).toBeLessThan(context.originalAmount);
    });

    it('无可用优惠券时返回原价', () => {
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      const result = sdk.selectBestCombination(context);
      expect(result.appliedCoupons.length).toBe(0);
      expect(result.finalAmount).toBe(context.originalAmount);
    });

    it('组合使用多券时总优惠正确', () => {
      const fullReduction = createFullReductionCoupon('c1', 400, 50);
      const shipping = createShippingCoupon('c2');
      const member = createMemberCoupon('c3');

      fullReduction.stackingPolicy = StackingPolicy.UNLIMITED;
      shipping.stackingPolicy = StackingPolicy.UNLIMITED;
      member.stackingPolicy = StackingPolicy.UNLIMITED;

      sdk.loadCoupons([fullReduction, shipping, member]);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser(3),
        shipping: { baseFee: 12 }
      });

      const result = sdk.calculate(context, ['c1', 'c2', 'c3']);
      expect(result.totalDiscount).toBe(result.productDiscount + result.shippingDiscount);
      expect(result.finalShippingFee).toBe(0);
      expect(result.finalAmount).toBeLessThan(context.originalAmount);
    });
  });

  describe('优惠解释和展示', () => {
    it('应该生成可解释的优惠说明', () => {
      const coupon = createFullReductionCoupon('c1', 300, 50);
      sdk.addCoupon(coupon);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      const result = sdk.calculate(context, ['c1']);
      const explanation = sdk.explainAll(result);
      expect(explanation).toContain('已使用优惠券');
      expect(explanation).toContain('应付总额');
    });

    it('应该生成展示明细', () => {
      const coupon = createFullReductionCoupon('c1', 300, 50);
      sdk.addCoupon(coupon);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser(),
        shipping: { baseFee: 10 }
      });

      const result = sdk.calculate(context, ['c1']);
      const details = sdk.getDisplayDetails(result);
      expect(details.length).toBeGreaterThan(2);
      expect(details.find((d) => d.type === 'final')).toBeTruthy();
      expect(details.find((d) => d.type === 'final')?.value).toBe(result.finalAmount);
    });

    it('应该解释单个优惠券', () => {
      const coupon = createFullReductionCoupon('c1', 300, 50);
      sdk.addCoupon(coupon);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      const result = sdk.calculate(context, ['c1']);
      const explanation = sdk.explainCoupon(result, 'c1');
      expect(explanation).toBeTruthy();
      expect(explanation).toContain('满减券');
    });

    it('应该返回不可用原因', () => {
      const c1 = createFullReductionCoupon('c1', 1000, 100);
      const c2 = createFullReductionCoupon('c2', 100, 10);
      sdk.loadCoupons([c1, c2]);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      const result = sdk.selectBestCombination(context);
      const reasons = sdk.getUnavailableReasons(result, 'c1');
      expect(reasons.length).toBeGreaterThan(0);
      expect(reasons).toContain('未达到使用门槛');
    });
  });

  describe('计算步骤和快照', () => {
    it('应该记录计算步骤', () => {
      const c1 = createFullReductionCoupon('c1', 300, 50);
      sdk.addCoupon(c1);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      const result = sdk.calculate(context, ['c1']);
      const steps = sdk.getCalculationSteps(result);
      expect(steps.length).toBeGreaterThan(0);
      expect(steps[0].step).toBe(1);
    });

    it('应该可以通过快照撤销计算结果', () => {
      const c1 = createFullReductionCoupon('c1', 300, 50);
      sdk.addCoupon(c1);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      const result = sdk.calculate(context, ['c1']);
      expect(result.snapshotId).toBeTruthy();

      const reverted = sdk.revertCalculation(result.snapshotId);
      expect(reverted).toBeTruthy();
      expect(reverted?.finalAmount).toBe(result.finalAmount);
    });

    it('应该可以列出和清理快照', () => {
      const c1 = createFullReductionCoupon('c1', 300, 50);
      sdk.addCoupon(c1);
      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products: createTestProducts(),
        user: createTestUser()
      });

      sdk.calculate(context, ['c1']);
      sdk.calculate(context, ['c1']);

      const snapshots = sdk.listSnapshots();
      expect(snapshots.length).toBe(2);

      sdk.clearSnapshots();
      expect(sdk.listSnapshots().length).toBe(0);
    });
  });

  describe('电商场景综合测试', () => {
    it('电商满减+运费券+会员折扣组合', () => {
      const fullReduction: Coupon = {
        id: 'coupon_1',
        name: '满500减100',
        type: CouponType.FULL_REDUCTION,
        scene: [SceneType.ECOMMERCE, SceneType.UNIVERSAL],
        threshold: {
          type: ThresholdType.AMOUNT,
          minAmount: 500
        },
        benefit: { discountAmount: 100 },
        stackingPolicy: StackingPolicy.UNLIMITED,
        priority: 10
      };

      const shippingCoupon: Coupon = {
        id: 'coupon_2',
        name: '运费减免券',
        type: CouponType.SHIPPING,
        scene: [SceneType.ECOMMERCE],
        threshold: { type: ThresholdType.AMOUNT },
        benefit: { shippingDiscountAmount: 20 },
        stackingPolicy: StackingPolicy.UNLIMITED,
        priority: 5
      };

      const memberCoupon: Coupon = {
        id: 'coupon_3',
        name: '黄金会员9折',
        type: CouponType.MEMBER_DISCOUNT,
        scene: [SceneType.UNIVERSAL],
        threshold: {
          type: ThresholdType.AMOUNT,
          userLevels: [3, 4, 5]
        },
        benefit: { discountPercent: 0.9 },
        stackingPolicy: StackingPolicy.UNLIMITED,
        priority: 15
      };

      sdk.loadCoupons([fullReduction, shippingCoupon, memberCoupon]);

      const products: Product[] = [
        { id: 'p1', name: '手机', price: 1999, quantity: 1, categoryId: 'electronics' },
        { id: 'p2', name: '手机壳', price: 49, quantity: 2, categoryId: 'accessories' }
      ];

      const context = sdk.createOrderContext({
        scene: SceneType.ECOMMERCE,
        products,
        user: { id: 'u1', level: 3, levelName: '黄金会员' },
        shipping: { baseFee: 25 }
      });

      const result = sdk.selectBestCombination(context);
      expect(result.finalAmount).toBeLessThan(context.originalAmount);
      expect(result.appliedCoupons.length).toBeGreaterThanOrEqual(1);
      expect(result.totalDiscount).toBeGreaterThan(0);
    });
  });

  describe('点餐场景测试', () => {
    it('外卖点餐满减+配送费券', () => {
      const fullReduction: Coupon = {
        id: 'fd_1',
        name: '满30减8',
        type: CouponType.FULL_REDUCTION,
        scene: [SceneType.FOOD_DELIVERY],
        threshold: { type: ThresholdType.AMOUNT, minAmount: 30 },
        benefit: { discountAmount: 8 },
        stackingPolicy: StackingPolicy.STACK_WITH_OTHER_TYPES,
        priority: 10
      };

      const deliveryCoupon: Coupon = {
        id: 'fd_2',
        name: '免配送费',
        type: CouponType.SHIPPING,
        scene: [SceneType.FOOD_DELIVERY],
        threshold: { type: ThresholdType.AMOUNT, minAmount: 20 },
        benefit: {},
        stackingPolicy: StackingPolicy.STACK_WITH_OTHER_TYPES,
        priority: 8
      };

      sdk.loadCoupons([fullReduction, deliveryCoupon]);

      const products: Product[] = [
        { id: 'f1', name: '宫保鸡丁', price: 28, quantity: 1 },
        { id: 'f2', name: '米饭', price: 3, quantity: 2 }
      ];

      const context = sdk.createOrderContext({
        scene: SceneType.FOOD_DELIVERY,
        products,
        user: { id: 'u1', level: 1 },
        shipping: { baseFee: 6 }
      });

      const result = sdk.calculate(context, ['fd_1', 'fd_2']);
      expect(result.productDiscount).toBe(8);
      expect(result.shippingDiscount).toBe(6);
      expect(result.finalAmount).toBe(34 - 8 + 0);
    });
  });
});
