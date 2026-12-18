import { eq, and, isNull, desc, asc, sql } from 'drizzle-orm';
import { getDrizzleDb, schema } from './db/connection';
import { MealLogRow, MealLogInsertData } from '../../dto/local';
import { GUEST_USER_ID } from '../../../domain/constants/defaultGoals';
import { toUserProfileEntity, toUserProfileInsertRow } from '../../mappers/profileMapper';

const mealLogProjection = {
  id: schema.mealItems.id,
  userId: schema.meals.userId,
  date: schema.meals.date,
  mealType: schema.meals.mealType,
  foodId: sql<string>`COALESCE(${schema.mealItems.foodId}, '')`,
  foodName: schema.mealItems.foodName,
  portionMultiplier: sql<number>`COALESCE(${schema.mealItems.servingQty}, 1.0)`,
  calories: schema.mealItems.calories,
  protein: schema.mealItems.protein,
  carbs: schema.mealItems.carbs,
  fat: schema.mealItems.fat,
  photoUri: schema.meals.photoUri,
  createdAt: schema.mealItems.createdAt,
  updatedAt: schema.mealItems.updatedAt,
  deletedAt: schema.mealItems.deletedAt,
  weightGrams: schema.mealItems.weightGrams,
  synced: schema.mealItems.synced,
};

export class MealLogLocalDataSource {
  async insertOrUpdate(data: MealLogInsertData): Promise<void> {
    const db = await getDrizzleDb();
    db.transaction((tx) => {
      const existing = tx.select({ updatedAt: schema.mealItems.updatedAt }).from(schema.mealItems)
        .where(eq(schema.mealItems.id, data.id)).get();
      if (data.synced && existing && existing.updatedAt > (data.updatedAt ?? 0)) return;
      this.writeMeal(tx, data, existing?.updatedAt);
    });
  }

  private writeMeal(db: Pick<Awaited<ReturnType<typeof getDrizzleDb>>, 'insert' | 'select'>, data: MealLogInsertData, previousTimestamp = 0) {
    const nowMs = Date.now();
    const updatedAt = data.synced ? data.updatedAt ?? nowMs : Math.max(previousTimestamp + 1, nowMs);
    const createdAt = data.createdAt ?? nowMs;
    const userId = data.userId || GUEST_USER_ID;
    const mealId = `meal_${data.id}`;
    const syncedNum = data.synced ? 1 : 0;
    const multiplier = data.portionMultiplier > 0 ? data.portionMultiplier : 1;

    // 1. Đảm bảo user_profiles tồn tại trước khi ghi khóa ngoại
    db
      .insert(schema.userProfiles)
      .values({
        id: userId,
        isGuest: userId === GUEST_USER_ID ? 1 : 0,
        name: userId === GUEST_USER_ID ? 'Khách' : 'Người dùng NutriVision',
        createdAt: nowMs,
        updatedAt: nowMs,
      })
      .onConflictDoNothing().run();

    // 2. Kiểm tra food_id có nằm trong bảng foods hay không để tránh lỗi Foreign Key
    let validFoodId: string | null = null;
    let baseGrams = 100;
    let servingLabel = '1 khẩu phần';
    if (data.foodId) {
      const existingFood = db
        .select({ id: schema.foods.id })
        .from(schema.foods)
        .where(eq(schema.foods.id, data.foodId))
        .limit(1).all();
      if (existingFood.length > 0) {
        validFoodId = existingFood[0].id;
        const defaultServing = db
          .select({
            grams: schema.foodServings.grams,
            label: schema.foodServings.label,
          })
          .from(schema.foodServings)
          .where(
            and(
              eq(schema.foodServings.foodId, validFoodId),
              eq(schema.foodServings.isDefault, 1),
              isNull(schema.foodServings.deletedAt)
            )
          )
          .limit(1).all();
        if (defaultServing.length > 0) {
          baseGrams = defaultServing[0].grams > 0 ? defaultServing[0].grams : 100;
          servingLabel = defaultServing[0].label || servingLabel;
        }
      }
    }

    const weightGrams = data.weightGrams ?? Math.max(Math.round(multiplier * baseGrams), 1);

    // 3. Upsert bảng bữa ăn (meals)
    db
      .insert(schema.meals)
      .values({
        id: mealId,
        userId,
        date: data.date,
        loggedAt: createdAt,
        mealType: data.mealType,
        photoUri: data.photoUri ?? null,
        loggedVia: data.photoUri ? 'ai_camera' : 'manual',
        createdAt,
        updatedAt,
        deletedAt: null,
        synced: syncedNum,
      })
      .onConflictDoUpdate({
        target: schema.meals.id,
        set: {
          mealType: data.mealType,
          date: data.date,
          photoUri: data.photoUri ?? null,
          updatedAt,
          deletedAt: null,
          synced: syncedNum,
        },
      }).run();

    // 4. Upsert snapshot món ăn (meal_items)
    db
      .insert(schema.mealItems)
      .values({
        id: data.id,
        mealId,
        userId,
        foodId: validFoodId,
        foodName: data.foodName,
        servingLabel,
        servingQty: multiplier,
        weightGrams,
        calories: data.calories,
        protein: data.protein,
        carbs: data.carbs,
        fat: data.fat,
        fiber: 0,
        sugar: 0,
        sodiumMg: 0,
        createdAt,
        updatedAt,
        deletedAt: data.deletedAt ?? null,
        synced: syncedNum,
      })
      .onConflictDoUpdate({
        target: schema.mealItems.id,
        set: {
          foodId: validFoodId,
          foodName: data.foodName,
          servingLabel,
          servingQty: multiplier,
          weightGrams,
          calories: data.calories,
          protein: data.protein,
          carbs: data.carbs,
          fat: data.fat,
          updatedAt,
          deletedAt: data.deletedAt ?? null,
          synced: syncedNum,
        },
      }).run();
  }

  async getByDate(date: string, userId: string): Promise<MealLogRow[]> {
    const db = await getDrizzleDb();
    return db
      .select(mealLogProjection)
      .from(schema.mealItems)
      .innerJoin(schema.meals, eq(schema.mealItems.mealId, schema.meals.id))
      .where(and(eq(schema.meals.userId, userId), eq(schema.meals.date, date), isNull(schema.mealItems.deletedAt)))
      .orderBy(asc(schema.mealItems.createdAt));
  }

  async getAll(userId: string): Promise<MealLogRow[]> {
    const db = await getDrizzleDb();
    return db
      .select(mealLogProjection)
      .from(schema.mealItems)
      .innerJoin(schema.meals, eq(schema.mealItems.mealId, schema.meals.id))
      .where(and(eq(schema.meals.userId, userId), isNull(schema.mealItems.deletedAt)))
      .orderBy(desc(schema.meals.date), desc(schema.mealItems.createdAt));
  }

  async softDelete(id: string, userId: string): Promise<void> {
    const db = await getDrizzleDb();
    const nowMs = Date.now();
    await db
      .update(schema.mealItems)
      .set({
        deletedAt: nowMs,
        updatedAt: sql`MAX(${schema.mealItems.updatedAt} + 1, ${nowMs})`,
        synced: 0,
      })
      .where(and(eq(schema.mealItems.id, id), eq(schema.mealItems.userId, userId), isNull(schema.mealItems.deletedAt)));
  }

  async getPendingSync(userId: string): Promise<MealLogRow[]> {
    const db = await getDrizzleDb();
    return db
      .select(mealLogProjection)
      .from(schema.mealItems)
      .innerJoin(schema.meals, eq(schema.mealItems.mealId, schema.meals.id))
      .where(and(eq(schema.meals.userId, userId), eq(schema.mealItems.synced, 0)));
  }

  async migrateGuestLogs(targetUserId: string, adoptGuestGoals: boolean): Promise<number> {
    if (!targetUserId || targetUserId === GUEST_USER_ID) {
      return 0;
    }
    const db = await getDrizzleDb();
    const nowMs = Date.now();

    return db.transaction((tx) => {
      tx
      .insert(schema.userProfiles)
      .values({
        id: targetUserId,
        isGuest: 0,
        name: 'Người dùng NutriVision',
        createdAt: nowMs,
        updatedAt: nowMs,
      })
      .onConflictDoNothing().run();

      const guest = tx.select().from(schema.userProfiles)
        .where(eq(schema.userProfiles.id, GUEST_USER_ID)).get();
      const target = tx.select().from(schema.userProfiles)
        .where(eq(schema.userProfiles.id, targetUserId)).get();

      if (guest?.isOnboardingCompleted && target && !target.isOnboardingCompleted && adoptGuestGoals) {
        const profile = {
          ...toUserProfileEntity(guest),
          id: target.id,
          name: target.name ?? 'Người dùng NutriVision',
          email: target.email ?? '',
          avatarUrl: target.avatarUrl ?? undefined,
        };
        const { id, createdAt, ...fields } = toUserProfileInsertRow(profile, {
          synced: false,
          nowMs: Math.max(nowMs, target.updatedAt + 1),
        });
        tx.update(schema.userProfiles).set(fields).where(eq(schema.userProfiles.id, id)).run();
      }

      if (guest?.isOnboardingCompleted) {
        const { id, createdAt, ...fields } = toUserProfileInsertRow({
          id: guest.id, email: 'khach@nutrivision.app', name: 'Khách (Offline)',
        }, { nowMs });
        tx.update(schema.userProfiles).set(fields).where(eq(schema.userProfiles.id, id)).run();
      }

    // 2. Chuyển tất cả meals của khách sang targetUserId
    tx
      .update(schema.meals)
      .set({
        userId: targetUserId,
        updatedAt: nowMs,
        synced: 0,
      })
      .where(eq(schema.meals.userId, GUEST_USER_ID)).run();

    // 3. Chuyển tất cả meal_items của khách sang targetUserId
    const movedMeals = tx
      .update(schema.mealItems)
      .set({
        userId: targetUserId,
        updatedAt: nowMs,
        synced: 0,
      })
      .where(eq(schema.mealItems.userId, GUEST_USER_ID)).run();

    // 4. Chuyển mục tiêu nutrition_goals do người dùng thiết lập (đổi khóa chính sang targetUserId để không trùng PK trên Supabase)
    const guestGoals = tx
      .select()
      .from(schema.nutritionGoals)
      .where(eq(schema.nutritionGoals.userId, GUEST_USER_ID)).all();

    for (const goal of guestGoals) {
      // Bỏ qua dòng mặc định 'goal_guest_user_id' do seed tạo tự động
      if (goal.id === `goal_${GUEST_USER_ID}` && goal.source === 'auto') {
        continue;
      }
      const newGoalId = `goal_${targetUserId}_${goal.effectiveFrom}`;
      if (adoptGuestGoals) {
        tx.insert(schema.nutritionGoals).values({
          ...goal,
          id: newGoalId,
          userId: targetUserId,
          synced: 0,
        }).onConflictDoNothing().run();
      }
      tx.delete(schema.nutritionGoals).where(eq(schema.nutritionGoals.id, goal.id)).run();
    }

    // 5. Chuyển lịch sử uống nước water_logs của khách sang targetUserId (đổi khóa chính sang targetUserId)
    const guestWaters = tx
      .select()
      .from(schema.waterLogs)
      .where(eq(schema.waterLogs.userId, GUEST_USER_ID)).all();

    const guestWaterPrefix = `water_${GUEST_USER_ID}_`;
    for (const w of guestWaters) {
      const newWaterId = w.id.startsWith(guestWaterPrefix)
        ? `water_${targetUserId}_${w.id.slice(guestWaterPrefix.length)}`
        : `water_${targetUserId}_${w.id}`;

      tx
        .insert(schema.waterLogs)
        .values({
          ...w,
          id: newWaterId,
          userId: targetUserId,
          synced: 0,
        })
        .onConflictDoNothing().run();
      tx.delete(schema.waterLogs).where(eq(schema.waterLogs.id, w.id)).run();
    }

      return movedMeals.changes;
    });
  }
}
