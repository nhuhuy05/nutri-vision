import { supabase } from './supabaseClient';
import { RemoteWaterLogDTO } from '../../dto/remote';
import { fetchSyncChanges, fetchSyncedRows, type SyncCursor } from './syncChanges';

export class WaterRemoteDataSource {
  async upsertWaterLogs(logs: RemoteWaterLogDTO[]): Promise<RemoteWaterLogDTO[]> {
    if (logs.length === 0) return [];

    const { error } = await supabase
      .from('water_logs')
      .upsert(logs, { onConflict: 'id' });

    if (error) {
      throw new Error(`Supabase Water Upsert Error: ${error.message}`);
    }
    return fetchSyncedRows('water_logs', logs.map(({ id }) => id));
  }

  async fetchWaterLogsSince(
    userId: string,
    cursor: SyncCursor
  ): Promise<RemoteWaterLogDTO[]> {
    return fetchSyncChanges('water_logs', userId, cursor);
  }
}
