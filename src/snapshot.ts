import { CalculationResult, OrderContext, Coupon, Snapshot } from './types';

export class SnapshotManager {
  private snapshots: Map<string, Snapshot> = new Map();

  createSnapshot(
    orderContext: OrderContext,
    coupons: Coupon[],
    result: CalculationResult
  ): Snapshot {
    const snapshot: Snapshot = {
      id: this.generateSnapshotId(),
      orderContext: this.deepClone(orderContext),
      coupons: this.deepClone(coupons),
      result: this.deepClone(result),
      createdAt: new Date()
    };

    this.snapshots.set(snapshot.id, snapshot);
    return snapshot;
  }

  getSnapshot(id: string): Snapshot | undefined {
    return this.snapshots.get(id);
  }

  revertToSnapshot(id: string): CalculationResult | undefined {
    const snapshot = this.snapshots.get(id);
    if (!snapshot) return undefined;
    return this.deepClone(snapshot.result);
  }

  deleteSnapshot(id: string): boolean {
    return this.snapshots.delete(id);
  }

  clearSnapshots(): void {
    this.snapshots.clear();
  }

  listSnapshots(): Array<{ id: string; createdAt: Date; finalAmount: number }> {
    return Array.from(this.snapshots.values()).map((s) => ({
      id: s.id,
      createdAt: s.createdAt,
      finalAmount: s.result.finalAmount
    }));
  }

  private generateSnapshotId(): string {
    return `snap_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private deepClone<T>(obj: T): T {
    if (obj === null || typeof obj !== 'object') return obj;
    if (obj instanceof Date) return new Date(obj.getTime()) as unknown as T;
    if (Array.isArray(obj)) {
      return obj.map((item) => this.deepClone(item)) as unknown as T;
    }
    if (obj instanceof Map) {
      const map = new Map();
      for (const [k, v] of obj) {
        map.set(k, this.deepClone(v));
      }
      return map as unknown as T;
    }
    const cloned: Record<string, any> = {};
    for (const key of Object.keys(obj as Record<string, any>)) {
      cloned[key] = this.deepClone((obj as Record<string, any>)[key]);
    }
    return cloned as T;
  }
}
