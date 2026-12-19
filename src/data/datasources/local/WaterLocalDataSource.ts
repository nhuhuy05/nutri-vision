import { eq, and, sql, isNull, lte } from 'drizzle-orm';
import { getDrizzleDb, schema } from './db/connection';
import { WaterLogRow, WaterLogInsertRow } from '../../dto/local';
import { GUEST_USER_ID } from '../../../domain/constants/defaultGoals';

export class WaterLocalDataSource {
  async getDailyWater(userId: string, date: string): Promise<number> {
    const db = await getDrizzleDb();
    const targetUserId = userId || GUEST_USER_ID;

    const result = await db
      .select({
        total: sql<number>`COALESCE(SUM(${schema.waterLogs.amountMl}), 0)`,
      })
      .from(schema.waterLogs)
      .where(
        and(
          eq(schema.waterLogs.userId, targetUserId),
          eq(schema.waterLogs.date, date),
          isNull(schema.waterLogs.deletedAt)
        )
      );

    return result[0]?.total ?? 0;
  }

  async logWater(userId: string, date: string, amountMl: number): Promise<number> {
    const db = await getDrizzleDb();
    const nowMs = Date.now();
    const targetUserId = userId || GUEST_USER_ID;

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

    const id = `water_${targetUserId}_${date}_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;

    await db.insert(schema.waterLogs).values({
      id,
      userId: targetUserId,
      date,
      amountMl,
      recordedAt: nowMs,
      createdAt: nowMs,
      updatedAt: nowMs,
      deletedAt: null,
      synced: 0,
      syncAttempts: 0,
      syncError: null,
    });

    return this.getDailyWater(targetUserId, date);
  }

  async resetDailyWater(userId: string, date: string): Promise<void> {
    const db = await getDrizzleDb();
    const nowMs = Date.now();
    const targetUserId = userId || GUEST_USER_ID;

    await db
      .update(schema.waterLogs)
      .set({
        deletedAt: nowMs,
        updatedAt: sql`MAX(${schema.waterLogs.updatedAt} + 1, ${nowMs})`,
        synced: 0,
      })
      .where(
        and(
          eq(schema.waterLogs.userId, targetUserId),
          eq(schema.waterLogs.date, date),
          isNull(schema.waterLogs.deletedAt)
        )
      );
  }

  async getPendingSync(userId: string): Promise<WaterLogRow[]> {
    const db = await getDrizzleDb();
    return db
      .select()
      .from(schema.waterLogs)
      .where(
        and(
          eq(schema.waterLogs.userId, userId),
          eq(schema.waterLogs.synced, 0)
        )
      );
  }

  async upsertFromRemote(row: WaterLogInsertRow): Promise<void> {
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
      .insert(schema.waterLogs)
      .values({
        ...row,
        synced: 1,
      })
      .onConflictDoUpdate({
        target: schema.waterLogs.id,
        setWhere: lte(schema.waterLogs.updatedAt, row.updatedAt),
        set: {
          date: row.date,
          amountMl: row.amountMl,
          recordedAt: row.recordedAt,
          updatedAt: row.updatedAt,
          deletedAt: row.deletedAt ?? null,
          synced: 1,
        },
      });
  }
}
