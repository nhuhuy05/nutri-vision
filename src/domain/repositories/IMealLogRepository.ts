import { MealLog } from '../entities/MealLog';
import { Result } from '../common/Result';
import { Failure } from '../common/Failure';

export interface IMealLogRepository {
  saveMealLog(log: MealLog): Promise<Result<void, Failure>>;
  getMealLogsByDate(date: string, userId: string): Promise<Result<MealLog[], Failure>>;
  getAllMealLogs(userId: string): Promise<Result<MealLog[], Failure>>;
  deleteMealLog(id: string, userId: string): Promise<Result<void, Failure>>;
  getPendingSyncLogs(userId: string): Promise<Result<MealLog[], Failure>>;
  migrateGuestLogs(targetUserId: string, adoptGuestGoals: boolean): Promise<Result<number, Failure>>;
}
