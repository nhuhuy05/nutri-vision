import { IMealLogRepository } from '../../repositories/IMealLogRepository';
import { ISyncRepository, SyncStats } from '../../repositories/ISyncRepository';
import { INetworkInfo } from '../../repositories/INetworkInfo';
import { Result, ok, fail } from '../../common/Result';
import { Failure, NetworkFailure } from '../../common/Failure';
import { GUEST_USER_ID } from '../../constants/defaultGoals';

export class SyncPendingMealLogsUseCase {
  constructor(
    private mealLogRepo: IMealLogRepository,
    private syncRepo: ISyncRepository,
    private networkInfo: INetworkInfo
  ) {}

  async execute(userId?: string): Promise<Result<SyncStats, Failure>> {
    if (!userId || userId === GUEST_USER_ID) return ok({ syncedCount: 0, pendingCount: 0 });
    const isOnline = await this.networkInfo.isConnected();
    if (!isOnline) {
      return fail(new NetworkFailure('Không có kết nối mạng'));
    }

    const userDataSyncRes = await this.syncRepo.syncPendingUserData(userId);
    const pendingResult = await this.mealLogRepo.getPendingSyncLogs(userId);
    if (!pendingResult.success) {
      return fail(pendingResult.error);
    }

    let totalSynced = userDataSyncRes.success ? userDataSyncRes.data.syncedCount : 0;
    const pendingMeals = pendingResult.data;

    if (pendingMeals.length > 0) {
      const mealSyncRes = await this.syncRepo.syncPendingMealLogs(pendingMeals, userId);
      if (!mealSyncRes.success) {
        return fail(mealSyncRes.error);
      }
      totalSynced += mealSyncRes.data.syncedCount;
    }

    if (!userDataSyncRes.success) {
      return fail(userDataSyncRes.error);
    }

    const countRes = await this.syncRepo.getPendingCount(userId);
    const remainingPending = countRes.success ? countRes.data : userDataSyncRes.data.pendingCount;

    return ok({
      syncedCount: totalSynced,
      pendingCount: remainingPending,
    });
  }
}
