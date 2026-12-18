import { eq, desc, and, isNull, lte, sql } from 'drizzle-orm';
import { getDrizzleDb, schema } from './db/connection';
import {
  NutritionGoalRow,
  NutritionGoalInsertData,
  NutritionGoalInsertRow,
} from '../../dto/local';
import { GUEST_USER_ID } from '../../../domain/constants/defaultGoals';

function getLocalDateString(nowMs: number): string {
  const tzOffsetMs = new Date().getTimezoneOffset() * 60000;
  return new Date(nowMs - tzOffsetMs).toISOString().slice(0, 10);
}

export class GoalLocalDataSource {
  async getGoals(userId: string): Promise<NutritionGoalRow | null> {
    const db = await getDrizzleDb();
    const targetUserId = userId || GUEST_USER_ID;
    const rows = await db
      .select()
      .from(schema.nutritionGoals)
      .where(
        and(
          eq(schema.nutritionGoals.userId, targetUserId),
          isNull(schema.nutritionGoals.deletedAt)
        )
      )
      .orderBy(
        desc(schema.nutritionGoals.effectiveFrom),
        desc(schema.nutritionGoals.updatedAt)
      )
      .limit(1);

    return rows[0] || null;
  }

  async saveGoals(userId: string, data: NutritionGoalInsertData): Promise<void> {
    const db = await getDrizzleDb();
    const nowMs = Date.now();
    const targetUserId = userId || GUEST_USER_ID;
    const today = getLocalDateString(nowMs);

    await db
      .insert(schema.userProfiles)
      .values({
        id: targetUserId,
        isGuest: targetUserId === GUEST_USER_ID ? 1 : 0,
        name: targetUserId === GUEST_USER_ID ? 'Khách' : 'Người dùng NutriVision',
        createdAt: nowMs,
        updatedAt: nowMs,
      })
      .onConflictDoNothing();

    await db
      .insert(schema.nutritionGoals)
      .values({
        id: `goal_${targetUserId}_${today}`,
        userId: targetUserId,
        effectiveFrom: today,
        calories: Math.max(data.calories, 1),
        proteinG: data.protein,
        carbsG: data.carbs,
        fatG: data.fat,
        waterMl: data.waterMl,
        fiberG: 25,
        sodiumMg: 2300,
        source: 'manual',
        createdAt: nowMs,
        updatedAt: nowMs,
        synced: 0,
      })
      .onConflictDoUpdate({
        target: schema.nutritionGoals.id,
        set: {
          calories: Math.max(data.calories, 1),
          proteinG: data.protein,
          carbsG: data.carbs,
          fatG: data.fat,
          waterMl: data.waterMl,
          updatedAt: sql`MAX(${schema.nutritionGoals.updatedAt} + 1, ${nowMs})`,
          deletedAt: null,
          synced: 0,
        },
      });
  }

  async getPendingSync(userId: string): Promise<NutritionGoalRow[]> {
    const db = await getDrizzleDb();
    return db
      .select()
      .from(schema.nutritionGoals)
      .where(
        and(
          eq(schema.nutritionGoals.userId, userId),
          eq(schema.nutritionGoals.synced, 0)
        )
      );
  }

  async upsertFromRemote(row: NutritionGoalInsertRow): Promise<void> {
    const db = await getDrizzleDb();
    const nowMs = Date.now();

    await db
      .insert(schema.userProfiles)
      .values({
        id: row.userId,
        isGuest: 0,
        name: 'Người dùng NutriVision',
        createdAt: nowMs,
        updatedAt: nowMs,
        synced: 1,
      })
      .onConflictDoNothing();

    await db
      .insert(schema.nutritionGoals)
      .values({
        ...row,
        synced: 1,
      })
      .onConflictDoUpdate({
        target: schema.nutritionGoals.id,
        setWhere: lte(schema.nutritionGoals.updatedAt, row.updatedAt),
        set: {
          effectiveFrom: row.effectiveFrom,
          calories: row.calories,
          proteinG: row.proteinG,
          carbsG: row.carbsG,
          fatG: row.fatG,
          waterMl: row.waterMl,
          fiberG: row.fiberG,
          sodiumMg: row.sodiumMg,
          source: row.source,
          updatedAt: row.updatedAt,
          deletedAt: row.deletedAt ?? null,
          synced: 1,
        },
      });
  }
}
