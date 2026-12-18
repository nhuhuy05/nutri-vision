import { and, eq, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getDrizzleDb, schema } from './db/connection';
import type { UserProfileRow } from '../../dto/local';
import type { UserProfile } from '../../../domain/entities/UserProfile';
import {
  mergeLegacyBodyStatsIntoProfile,
  toUserProfileEntity,
  toUserProfileInsertRow,
  type LegacyBodyStatsPayload,
} from '../../mappers/profileMapper';
import { GUEST_USER_ID } from '../../../domain/constants/defaultGoals';

const LEGACY_BODY_STATS_KEY = '@nutrivision_user_body_stats';

export class ProfileLocalDataSource {
  async getRow(userId: string): Promise<UserProfileRow | null> {
    const db = await getDrizzleDb();
    const [row] = await db.select().from(schema.userProfiles).where(eq(schema.userProfiles.id, userId)).limit(1);
    return row ?? null;
  }

  async getProfile(userId: string): Promise<UserProfile | null> {
    const row = await this.getRow(userId);
    if (userId === GUEST_USER_ID) {
      const legacy = await this.readLegacyBodyStats();
      if (legacy) {
        if (!row?.isOnboardingCompleted && (legacy.heightCm || legacy.weightKg)) {
          const base = row ? toUserProfileEntity(row) : {
            id: GUEST_USER_ID,
            email: 'khach@nutrivision.app',
            name: 'Khách (Offline)',
          };
          const upgraded = mergeLegacyBodyStatsIntoProfile(base, legacy);
          await this.upsertProfile(upgraded);
          await AsyncStorage.removeItem(LEGACY_BODY_STATS_KEY).catch(() => undefined);
          return upgraded;
        }
        await AsyncStorage.removeItem(LEGACY_BODY_STATS_KEY).catch(() => undefined);
      }
    }
    if (userId !== GUEST_USER_ID && row && !row.email && !row.isOnboardingCompleted) return null;
    return row ? toUserProfileEntity(row) : null;
  }

  private async readLegacyBodyStats(): Promise<LegacyBodyStatsPayload | null> {
    try {
      const raw = await AsyncStorage.getItem(LEGACY_BODY_STATS_KEY);
      return raw ? JSON.parse(raw) as LegacyBodyStatsPayload : null;
    } catch {
      return null;
    }
  }

  async upsertProfile(profile: UserProfile, remote = false): Promise<void> {
    const db = await getDrizzleDb();
    const now = Date.now();
    const updatedAt = remote ? Date.parse(profile.updatedAt ?? '') || now : now;
    const insert = toUserProfileInsertRow(profile, { synced: remote, nowMs: updatedAt });
    const { id, createdAt, ...fields } = insert;
    await db.insert(schema.userProfiles).values({ id, createdAt, ...fields }).onConflictDoUpdate({
      target: schema.userProfiles.id,
      set: {
        ...fields,
        updatedAt: remote ? updatedAt : sql`MAX(${schema.userProfiles.updatedAt} + 1, ${updatedAt})`,
      },
      setWhere: remote ? or(isNull(schema.userProfiles.email), lte(schema.userProfiles.updatedAt, updatedAt)) : undefined,
    });
  }

  async upsertFromRemote(profile: UserProfile): Promise<void> {
    await this.upsertProfile(profile, true);
  }

  async getUnsyncedProfile(userId: string): Promise<UserProfileRow | null> {
    const db = await getDrizzleDb();
    const [row] = await db.select().from(schema.userProfiles).where(and(
      eq(schema.userProfiles.id, userId), eq(schema.userProfiles.synced, 0), isNotNull(schema.userProfiles.email),
    )).limit(1);
    return row ?? null;
  }
}
