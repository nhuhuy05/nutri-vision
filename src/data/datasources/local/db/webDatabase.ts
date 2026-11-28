import type * as SQLite from 'expo-sqlite';
import { VIETNAMESE_FOODS_DATA } from '../seed/vietnameseFoods';
import { DEFAULT_GOALS } from '../../../../domain/constants/defaultGoals';
import type { FoodDTO } from '../../../dto/FoodDTO';
import type { MealLogDTO } from '../../../dto/MealLogDTO';
import type { GoalDTO } from '../../../dto/GoalDTO';

interface SyncMetaRow {
  key: string;
  value: string;
  updated_at: string;
}

interface WebStoreState {
  foods: FoodDTO[];
  meal_logs: MealLogDTO[];
  goals: GoalDTO[];
  sync_meta: SyncMetaRow[];
}

const STORAGE_KEY = 'nutrivision_web_db_v1';

function buildInitialState(): WebStoreState {
  return {
    foods: VIETNAMESE_FOODS_DATA.map((f) => ({
      id: f.id,
      name: f.name,
      name_en: f.nameEn || '',
      category: f.category,
      calories: f.calories,
      protein: f.protein,
      carbs: f.carbs,
      fat: f.fat,
      serving_unit: f.servingUnit,
      serving_weight_grams: f.servingWeightGrams,
    })),
    meal_logs: [],
    goals: [
      {
        user_id: 'default_user',
        calories: DEFAULT_GOALS.calories,
        protein: DEFAULT_GOALS.protein,
        carbs: DEFAULT_GOALS.carbs,
        fat: DEFAULT_GOALS.fat,
        water_ml: DEFAULT_GOALS.waterMl,
        updated_at: new Date().toISOString(),
      },
    ],
    sync_meta: [],
  };
}

function loadState(): WebStoreState {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<WebStoreState>;
        const initial = buildInitialState();
        return {
          foods:
            Array.isArray(parsed.foods) && parsed.foods.length > 0
              ? parsed.foods
              : initial.foods,
          meal_logs: Array.isArray(parsed.meal_logs) ? parsed.meal_logs : [],
          goals:
            Array.isArray(parsed.goals) && parsed.goals.length > 0
              ? parsed.goals
              : initial.goals,
          sync_meta: Array.isArray(parsed.sync_meta) ? parsed.sync_meta : [],
        };
      }
    }
  } catch (e) {
    console.warn('Web DB load fallback:', e);
  }
  return buildInitialState();
}

function persistState(state: WebStoreState): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch (e) {
    console.warn('Web DB persist warning:', e);
  }
}

function normalizeParams(args: unknown[]): unknown[] {
  if (args.length === 1 && Array.isArray(args[0])) {
    return args[0];
  }
  return args;
}

class WebLocalDatabase {
  private state: WebStoreState;

  constructor() {
    this.state = loadState();
    persistState(this.state);
  }

  async execAsync(_sql: string): Promise<void> {
    // Tables and seed data are already initialized in memory/localStorage
  }

  async runAsync(
    sql: string,
    ...rawParams: unknown[]
  ): Promise<{ changes: number; lastInsertRowId: number }> {
    const params = normalizeParams(rawParams);
    const normalized = sql.replace(/\s+/g, ' ').trim().toLowerCase();

    if (normalized.startsWith('insert or replace into meal_logs')) {
      const dto: MealLogDTO = {
        id: String(params[0]),
        user_id: String(params[1]),
        date: String(params[2]),
        meal_type: String(params[3]),
        food_id: String(params[4]),
        food_name: String(params[5]),
        portion_multiplier: Number(params[6]),
        calories: Number(params[7]),
        protein: Number(params[8]),
        carbs: Number(params[9]),
        fat: Number(params[10]),
        photo_uri: (params[11] as string | null) ?? null,
        created_at: String(params[12]),
        updated_at: (params[13] as string | null) ?? null,
        deleted_at: (params[14] as string | null) ?? null,
        synced: Number(params[15] ?? 0),
      };
      const idx = this.state.meal_logs.findIndex((m) => m.id === dto.id);
      if (idx >= 0) {
        this.state.meal_logs[idx] = dto;
      } else {
        this.state.meal_logs.push(dto);
      }
      persistState(this.state);
      return { changes: 1, lastInsertRowId: 1 };
    }

    if (normalized.startsWith('update meal_logs set deleted_at')) {
      const [deletedAt, updatedAt, id] = params;
      let changes = 0;
      this.state.meal_logs = this.state.meal_logs.map((m) => {
        if (m.id === String(id)) {
          changes += 1;
          return {
            ...m,
            deleted_at: String(deletedAt),
            updated_at: String(updatedAt),
            synced: 0,
          };
        }
        return m;
      });
      persistState(this.state);
      return { changes, lastInsertRowId: 0 };
    }

    if (normalized.startsWith('update meal_logs set synced = 1')) {
      const [id] = params;
      let changes = 0;
      this.state.meal_logs = this.state.meal_logs.map((m) => {
        if (m.id === String(id)) {
          changes += 1;
          return { ...m, synced: 1 };
        }
        return m;
      });
      persistState(this.state);
      return { changes, lastInsertRowId: 0 };
    }

    if (normalized.startsWith('insert or replace into goals')) {
      const dto: GoalDTO = {
        user_id: String(params[0]),
        calories: Number(params[1]),
        protein: Number(params[2]),
        carbs: Number(params[3]),
        fat: Number(params[4]),
        water_ml: Number(params[5]),
        updated_at: String(params[6]),
      };
      const idx = this.state.goals.findIndex((g) => g.user_id === dto.user_id);
      if (idx >= 0) {
        this.state.goals[idx] = dto;
      } else {
        this.state.goals.push(dto);
      }
      persistState(this.state);
      return { changes: 1, lastInsertRowId: 1 };
    }

    if (normalized.startsWith('insert or replace into sync_meta')) {
      const row: SyncMetaRow = {
        key: String(params[0]),
        value: String(params[1]),
        updated_at: String(params[2]),
      };
      const idx = this.state.sync_meta.findIndex((s) => s.key === row.key);
      if (idx >= 0) {
        this.state.sync_meta[idx] = row;
      } else {
        this.state.sync_meta.push(row);
      }
      persistState(this.state);
      return { changes: 1, lastInsertRowId: 1 };
    }

    return { changes: 0, lastInsertRowId: 0 };
  }

  async getAllAsync<T>(sql: string, ...rawParams: unknown[]): Promise<T[]> {
    const params = normalizeParams(rawParams);
    const normalized = sql.replace(/\s+/g, ' ').trim().toLowerCase();

    if (normalized.includes('from foods')) {
      if (normalized.includes('like ?')) {
        const rawPattern = String(params[0] ?? '').replace(/%/g, '').toLowerCase();
        const filtered = this.state.foods
          .filter(
            (f) =>
              f.name.toLowerCase().includes(rawPattern) ||
              (f.name_en || '').toLowerCase().includes(rawPattern) ||
              f.category.toLowerCase().includes(rawPattern)
          )
          .sort((a, b) => a.name.localeCompare(b.name));
        return filtered as unknown as T[];
      }
      return [...this.state.foods].sort((a, b) =>
        a.name.localeCompare(b.name)
      ) as unknown as T[];
    }

    if (normalized.includes('from meal_logs')) {
      if (normalized.includes('where date = ?')) {
        const date = String(params[0] ?? '');
        return this.state.meal_logs
          .filter((m) => m.date === date && !m.deleted_at)
          .sort((a, b) => a.created_at.localeCompare(b.created_at)) as unknown as T[];
      }
      if (normalized.includes('where synced = 0')) {
        return this.state.meal_logs.filter((m) => m.synced === 0) as unknown as T[];
      }
      return this.state.meal_logs
        .filter((m) => !m.deleted_at)
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)
        ) as unknown as T[];
    }

    return [];
  }

  async getFirstAsync<T>(sql: string, ...rawParams: unknown[]): Promise<T | null> {
    const params = normalizeParams(rawParams);
    const normalized = sql.replace(/\s+/g, ' ').trim().toLowerCase();

    if (normalized.includes('count(*)') && normalized.includes('from foods')) {
      return { count: this.state.foods.length } as unknown as T;
    }

    if (normalized.includes('count(*)') && normalized.includes('from goals')) {
      return { count: this.state.goals.length } as unknown as T;
    }

    if (normalized.includes('from foods where id = ?')) {
      const id = String(params[0] ?? '');
      return (this.state.foods.find((f) => f.id === id) ?? null) as unknown as T | null;
    }

    if (normalized.includes('from goals where user_id = ?')) {
      const userId = String(params[0] ?? '');
      return (
        this.state.goals.find((g) => g.user_id === userId) ??
        this.state.goals[0] ??
        null
      ) as unknown as T | null;
    }

    if (normalized.includes('from sync_meta where key = ?')) {
      const key = String(params[0] ?? '');
      const row = this.state.sync_meta.find((s) => s.key === key);
      return (row ? { value: row.value } : null) as unknown as T | null;
    }

    const all = await this.getAllAsync<T>(sql, params);
    return all[0] ?? null;
  }
}

let webDbInstance: SQLite.SQLiteDatabase | null = null;

export async function getWebDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!webDbInstance) {
    webDbInstance = new WebLocalDatabase() as unknown as SQLite.SQLiteDatabase;
  }
  return webDbInstance;
}
