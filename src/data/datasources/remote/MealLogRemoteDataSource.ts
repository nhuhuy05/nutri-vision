import { supabase } from './supabaseClient';
import { RemoteMealLogDTO } from '../../dto/remote';
import { fetchSyncChanges, fetchSyncedRows, type SyncCursor } from './syncChanges';

export class MealLogRemoteDataSource {
  async upsertMealLogs(logs: RemoteMealLogDTO[]): Promise<RemoteMealLogDTO[]> {
    if (logs.length === 0) return [];
    const { error } = await supabase.from('meal_logs').insert(logs);
    if (error) {
      throw new Error(`Supabase Upsert Error: ${error.message}`);
    }
    return fetchSyncedRows('meal_logs', logs.map(({ id }) => id));
  }

  async fetchMealLogsSince(userId: string, cursor: SyncCursor): Promise<RemoteMealLogDTO[]> {
    return fetchSyncChanges('meal_logs', userId, cursor);
  }
}
