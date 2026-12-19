import { DailyGoals } from '../../domain/entities/DailyGoals';
import { NutritionGoalRow, NutritionGoalInsertData, NutritionGoalInsertRow } from '../dto/local';
import { RemoteNutritionGoalDTO } from '../dto/remote';

export function toDailyGoalsEntity(row: NutritionGoalRow): DailyGoals {
  return {
    calories: row.calories,
    protein: row.proteinG,
    carbs: row.carbsG,
    fat: row.fatG,
    waterMl: row.waterMl,
  };
}

export function toNutritionGoalInsertData(goals: DailyGoals): NutritionGoalInsertData {
  return {
    calories: goals.calories,
    protein: goals.protein,
    carbs: goals.carbs,
    fat: goals.fat,
    waterMl: goals.waterMl,
  };
}

export function toRemoteNutritionGoalDTO(row: NutritionGoalRow): RemoteNutritionGoalDTO {
  return {
    id: row.id,
    user_id: row.userId,
    effective_from: row.effectiveFrom,
    calories: row.calories,
    protein_g: row.proteinG,
    carbs_g: row.carbsG,
    fat_g: row.fatG,
    water_ml: row.waterMl,
    fiber_g: row.fiberG,
    sodium_mg: row.sodiumMg,
    source: row.source === 'auto' ? 'auto' : 'manual',
    created_at: new Date(row.createdAt || Date.now()).toISOString(),
    updated_at: new Date(row.updatedAt || Date.now()).toISOString(),
    deleted_at: row.deletedAt ? new Date(row.deletedAt).toISOString() : null,
  };
}

export function fromRemoteNutritionGoalToRow(dto: RemoteNutritionGoalDTO): NutritionGoalInsertRow {
  const createdMs = dto.created_at ? new Date(dto.created_at).getTime() || Date.now() : Date.now();
  const updatedMs = dto.updated_at ? new Date(dto.updated_at).getTime() || createdMs : createdMs;
  const deletedMs = dto.deleted_at ? new Date(dto.deleted_at).getTime() || null : null;

  return {
    id: dto.id,
    userId: dto.user_id,
    effectiveFrom: dto.effective_from,
    calories: Math.max(Number(dto.calories) || 2000, 1),
    proteinG: Number(dto.protein_g) || 0,
    carbsG: Number(dto.carbs_g) || 0,
    fatG: Number(dto.fat_g) || 0,
    waterMl: Number(dto.water_ml) || 2000,
    fiberG: Number(dto.fiber_g) || 25,
    sodiumMg: Number(dto.sodium_mg) || 2300,
    source: dto.source === 'auto' ? 'auto' : 'manual',
    createdAt: createdMs,
    updatedAt: updatedMs,
    deletedAt: deletedMs,
    synced: 1,
    syncAttempts: 0,
    syncError: null,
  };
}
