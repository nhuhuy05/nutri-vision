import type { ISyncRepository } from '../../domain/repositories/ISyncRepository';
import type { MealLog } from '../../domain/entities/MealLog';
import { ok, fail } from '../../domain/common/Result';
import { GUEST_USER_ID } from '../../domain/constants/defaultGoals';
import type { MealLogLocalDataSource } from '../datasources/local/MealLogLocalDataSource';
import type { MealLogRemoteDataSource } from '../datasources/remote/MealLogRemoteDataSource';
import type { SyncMetaLocalDataSource } from '../datasources/local/SyncMetaLocalDataSource';
import type { ProfileLocalDataSource } from '../datasources/local/ProfileLocalDataSource';
import type { ProfileRemoteDataSource } from '../datasources/remote/ProfileRemoteDataSource';
import type { GoalLocalDataSource } from '../datasources/local/GoalLocalDataSource';
import type { GoalRemoteDataSource } from '../datasources/remote/GoalRemoteDataSource';
import type { WaterLocalDataSource } from '../datasources/local/WaterLocalDataSource';
import type { WaterRemoteDataSource } from '../datasources/remote/WaterRemoteDataSource';
import type { SyncCursor } from '../datasources/remote/syncChanges';
import type { RemoteMealLogDTO } from '../dto/remote';
import { toRemoteMealLogDTO, toMealLogInsertData, fromRemoteToMealLogEntity } from '../mappers/mealMapper';
import { fromRemoteUserProfileToEntity, toRemoteUserProfileDTO } from '../mappers/profileMapper';
import { fromRemoteNutritionGoalToRow, toRemoteNutritionGoalDTO } from '../mappers/goalMapper';
import { fromRemoteWaterLogToRow, toRemoteWaterLogDTO } from '../mappers/waterMapper';
import { ErrorMapper } from '../infrastructure/ErrorMapper';

const PUSH_BATCH_SIZE = 100;
// Replay recent receipts so a concurrent transaction can become visible after a pull starts.
const RECEIPT_LOOKBACK_MS = 60_000;

async function pushBatches<T extends { id: string }>(
  rows: T[], send: (batch: T[]) => Promise<T[]>, accept: (row: T) => Promise<void>,
): Promise<number> {
  let count = 0;
  for (let i = 0; i < rows.length; i += PUSH_BATCH_SIZE) {
    const batch = rows.slice(i, i + PUSH_BATCH_SIZE);
    const saved = await send(batch);
    for (const row of saved) await accept(row);
    if (saved.length !== batch.length) throw new Error('Máy chủ chưa xác nhận đủ dữ liệu đồng bộ.');
    count += saved.length;
  }
  return count;
}

export class SyncRepositoryImpl implements ISyncRepository {
  constructor(
    private meals: MealLogLocalDataSource,
    private cloudMeals: MealLogRemoteDataSource,
    private meta: SyncMetaLocalDataSource,
    private profiles: ProfileLocalDataSource,
    private cloudProfiles: ProfileRemoteDataSource,
    private goals: GoalLocalDataSource,
    private cloudGoals: GoalRemoteDataSource,
    private waters: WaterLocalDataSource,
    private cloudWaters: WaterRemoteDataSource,
  ) {}

  private applyMeal(dto: RemoteMealLogDTO) {
    return this.meals.insertOrUpdate(toMealLogInsertData(fromRemoteToMealLogEntity(dto)));
  }

  async syncPendingMealLogs(pending: MealLog[], userId: string) {
    if (userId === GUEST_USER_ID) return ok({ syncedCount: 0, pendingCount: 0 });
    try {
      const syncedCount = await pushBatches(
        pending.filter((meal) => meal.userId === userId).map(toRemoteMealLogDTO),
        (rows) => this.cloudMeals.upsertMealLogs(rows),
        (row) => this.applyMeal(row),
      );
      return ok({ syncedCount, pendingCount: await this.count(userId) });
    } catch (error) {
      return fail(ErrorMapper.toFailure(error));
    }
  }

  async syncPendingUserData(userId: string) {
    if (userId === GUEST_USER_ID) return ok({ syncedCount: 0, pendingCount: 0 });
    try {
      let syncedCount = 0;
      const profile = await this.profiles.getUnsyncedProfile(userId);
      if (profile) {
        await this.cloudProfiles.upsertProfile(toRemoteUserProfileDTO(profile));
        const saved = await this.cloudProfiles.fetchProfile(userId);
        if (!saved) throw new Error('Máy chủ chưa xác nhận hồ sơ người dùng.');
        await this.profiles.upsertFromRemote(fromRemoteUserProfileToEntity(saved));
        syncedCount++;
      }

      syncedCount += await pushBatches(
        (await this.goals.getPendingSync(userId)).map(toRemoteNutritionGoalDTO),
        (rows) => this.cloudGoals.upsertGoals(rows),
        (row) => this.goals.upsertFromRemote(fromRemoteNutritionGoalToRow(row)),
      );
      syncedCount += await pushBatches(
        (await this.waters.getPendingSync(userId)).map(toRemoteWaterLogDTO),
        (rows) => this.cloudWaters.upsertWaterLogs(rows),
        (row) => this.waters.upsertFromRemote(fromRemoteWaterLogToRow(row)),
      );
      return ok({ syncedCount, pendingCount: await this.count(userId) });
    } catch (error) {
      return fail(ErrorMapper.toFailure(error));
    }
  }

  async pullRemoteChanges(userId: string) {
    if (!userId || userId === GUEST_USER_ID) return ok([]);
    const pulled: MealLog[] = [];
    const results = await Promise.allSettled([
      this.pullProfile(userId),
      this.pullChanges(`goals_receipt:${userId}`, (cursor) => this.cloudGoals.fetchGoalsSince(userId, cursor),
        (row) => this.goals.upsertFromRemote(fromRemoteNutritionGoalToRow(row))),
      this.pullChanges(`water_receipt:${userId}`, (cursor) => this.cloudWaters.fetchWaterLogsSince(userId, cursor),
        (row) => this.waters.upsertFromRemote(fromRemoteWaterLogToRow(row))),
      this.pullChanges(`meals_receipt:${userId}`, (cursor) => this.cloudMeals.fetchMealLogsSince(userId, cursor),
        async (row) => {
          const meal = fromRemoteToMealLogEntity(row);
          await this.meals.insertOrUpdate(toMealLogInsertData(meal));
          pulled.push(meal);
        }),
    ]);
    const failed = results.find((result) => result.status === 'rejected');
    return failed ? fail(ErrorMapper.toFailure(failed.reason)) : ok(pulled);
  }

  private async pullProfile(userId: string) {
    const dto = await this.cloudProfiles.fetchProfile(userId);
    if (dto) await this.profiles.upsertFromRemote(fromRemoteUserProfileToEntity(dto));
  }

  private async pullChanges<T extends { id: string; synced_at?: string }>(
    key: string, fetch: (cursor: SyncCursor) => Promise<T[]>, apply: (row: T) => Promise<void>,
  ) {
    const previous = await this.meta.getMeta(key);
    const previousTime = previous ? Date.parse(previous) : 0;
    let cursor = { timestamp: new Date(Math.max(0, previousTime - RECEIPT_LOOKBACK_MS)).toISOString(), id: '' };
    for (;;) {
      const page = await fetch(cursor);
      if (page.length === 0) return;
      for (const row of page) {
        if (!row.synced_at) throw new Error('Bản ghi đồng bộ thiếu thời điểm nhận từ máy chủ.');
        await apply(row);
        cursor = { timestamp: row.synced_at, id: row.id };
      }
      if (Date.parse(cursor.timestamp) >= previousTime) await this.meta.setMeta(key, cursor.timestamp);
    }
  }

  private async count(userId: string) {
    const [meals, profile, goals, waters] = await Promise.all([
      this.meals.getPendingSync(userId),
      this.profiles.getUnsyncedProfile(userId),
      this.goals.getPendingSync(userId),
      this.waters.getPendingSync(userId),
    ]);
    return meals.length + Number(Boolean(profile)) + goals.length + waters.length;
  }

  async getPendingCount(userId?: string) {
    if (!userId || userId === GUEST_USER_ID) return ok(0);
    try {
      return ok(await this.count(userId));
    } catch (error) {
      return fail(ErrorMapper.toFailure(error));
    }
  }
}
