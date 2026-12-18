import { supabase } from './supabaseClient';
import { RemoteNutritionGoalDTO } from '../../dto/remote';
import { fetchSyncChanges, fetchSyncedRows, type SyncCursor } from './syncChanges';

export class GoalRemoteDataSource {
  async upsertGoals(goals: RemoteNutritionGoalDTO[]): Promise<RemoteNutritionGoalDTO[]> {
    if (goals.length === 0) return [];

    const { error } = await supabase
      .from('nutrition_goals')
      .upsert(goals, { onConflict: 'id' });

    if (error) {
      throw new Error(`Supabase Goals Upsert Error: ${error.message}`);
    }
    return fetchSyncedRows('nutrition_goals', goals.map(({ id }) => id));
  }

  async fetchGoalsSince(
    userId: string,
    cursor: SyncCursor
  ): Promise<RemoteNutritionGoalDTO[]> {
    return fetchSyncChanges('nutrition_goals', userId, cursor);
  }
}
