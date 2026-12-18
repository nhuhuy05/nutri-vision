import { MealLog } from '../entities/MealLog';
import { Result } from '../common/Result';
import { Failure } from '../common/Failure';

export interface SyncStats {
  syncedCount: number;
  pendingCount: number;
}

export interface ISyncRepository {
  syncPendingMealLogs(pending: MealLog[], userId: string): Promise<Result<SyncStats, Failure>>;
  syncPendingUserData(userId: string): Promise<Result<SyncStats, Failure>>;
  pullRemoteChanges(userId: string): Promise<Result<MealLog[], Failure>>;
  getPendingCount(userId?: string): Promise<Result<number, Failure>>;
}
