import { supabase } from './supabaseClient';

export interface SyncCursor {
  timestamp: string;
  id: string;
}

type SyncTable = 'meal_logs' | 'nutrition_goals' | 'water_logs';
const pageSize = 500;

function quote(value: string) {
  return `"${value.replace(/["\\]/g, '\\$&')}"`;
}

export async function fetchSyncChanges<T>(
  table: SyncTable,
  userId: string,
  cursor: SyncCursor,
): Promise<T[]> {
  let query = supabase.from(table)
    .select('*')
    .eq('user_id', userId);
  if (cursor.id) {
    const timestamp = quote(cursor.timestamp);
    query = query.or(`synced_at.gt.${timestamp},and(synced_at.eq.${timestamp},id.gt.${quote(cursor.id)})`);
  } else {
    query = query.gte('synced_at', cursor.timestamp);
  }
  const { data, error } = await query
    .order('synced_at')
    .order('id')
    .limit(pageSize);
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

export async function fetchSyncedRows<T>(table: SyncTable, ids: string[]): Promise<T[]> {
  const { data, error } = await supabase.from(table).select('*').in('id', ids);
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}
