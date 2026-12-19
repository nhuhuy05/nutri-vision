import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { compileTestSources } from './lib/compile-test-sources.mjs';

const require = createRequire(import.meta.url);
const { directory, dispose } = compileTestSources([
  'data/datasources/local/FoodLocalDataSource.ts',
  'data/repositories/SyncRepositoryImpl.ts',
  'data/repositories/ProfileRepositoryImpl.ts',
  'data/repositories/MealLogRepositoryImpl.ts',
  'domain/usecases/auth/MigrateGuestDataUseCase.ts',
  'domain/usecases/sync/SyncPendingMealLogsUseCase.ts',
]);
test.after(dispose);
const local = 'data/datasources/local';
const load = (file) => require(path.join(directory, file));
const schema = load(`${local}/db/schema.js`);
require.cache[require.resolve('expo-sqlite')] = { exports: {} };
const { drizzle } = require('drizzle-orm/expo-sqlite');
const { seedDatabase } = load(`${local}/db/seed.js`);
const { GUEST_USER_ID: guest } = load('domain/constants/defaultGoals.js');
const { toRemoteUserProfileDTO } = load('data/mappers/profileMapper.js');
const migrations = readFileSync(new URL('../src/data/datasources/local/db/drizzle/0000_long_wendell_vaughn.sql', import.meta.url), 'utf8');
const storage = new Map();
let db;
require.cache[path.join(directory, local, 'db/connection.js')] = { exports: { schema, getDrizzleDb: async () => db } };
require.cache[require.resolve('@react-native-async-storage/async-storage')] = {
  exports: {
    getItem: async (key) => storage.get(key) ?? null,
    removeItem: async (key) => storage.delete(key),
  },
};

const { ProfileLocalDataSource } = load(`${local}/ProfileLocalDataSource.js`);
const { GoalLocalDataSource } = load(`${local}/GoalLocalDataSource.js`);
const { WaterLocalDataSource } = load(`${local}/WaterLocalDataSource.js`);
const { MealLogLocalDataSource } = load(`${local}/MealLogLocalDataSource.js`);
const { SyncMetaLocalDataSource } = load(`${local}/SyncMetaLocalDataSource.js`);
const { FoodLocalDataSource } = load(`${local}/FoodLocalDataSource.js`);
const { MealLogRepositoryImpl } = load('data/repositories/MealLogRepositoryImpl.js');
const { ProfileRepositoryImpl } = load('data/repositories/ProfileRepositoryImpl.js');
const { SyncRepositoryImpl } = load('data/repositories/SyncRepositoryImpl.js');
const { MigrateGuestDataUseCase } = load('domain/usecases/auth/MigrateGuestDataUseCase.js');
const { SyncPendingMealLogsUseCase } = load('domain/usecases/sync/SyncPendingMealLogsUseCase.js');

const account = 'd87b8472-757f-4dee-94a4-8926e7a25395';
const other = 'e9ab3be2-0ee5-4d14-9a0d-d7d1993201af';
const baseProfile = { id: account, name: 'Huy', email: 'huy@example.test' };
const date = '2026-12-19';
const plan = { calories: 1650, protein: 110, carbs: 180, fat: 45, waterMl: 1800 };
const metrics = { heightCm: 162, weightKg: 52, birthYear: 2000, tdee: 1780, selectedDiets: ['Thuần chay', 'Eat Clean Việt'], isOnboardingCompleted: true };
const meal = {
  id: 'test-meal', userId: guest, date, mealType: 'lunch', foodId: 'pho-bo', foodName: 'Phở bò', portionMultiplier: 1,
  calories: 450, protein: 28, carbs: 58, fat: 12, weightGrams: 450, synced: false,
};

async function setup(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(migrations);
  db = drizzle({
    prepareSync(sql) {
      const statement = sqlite.prepare(sql);
      return {
        executeSync: (params) => ({
          ...statement.run(...params),
          getFirstSync: () => null,
        }),
        executeForRawResultSync: (params) => {
          statement.setReturnArrays(true);
          return { getAllSync: () => statement.all(...params) };
        },
      };
    },
  }, { schema });
  storage.clear();
  await seedDatabase(db);
  return {
    sqlite,
    meals: new MealLogLocalDataSource(),
    profiles: new ProfileLocalDataSource(),
    goals: new GoalLocalDataSource(),
    waters: new WaterLocalDataSource(),
    meta: new SyncMetaLocalDataSource(),
  };
}

function fakeTable() {
  const rows = new Map();
  return {
    rows,
    save: async (incoming) => incoming.map((row) => {
      const previous = rows.get(row.id);
      if (previous?.updated_at > row.updated_at) return previous;
      const saved = { ...row, synced_at: new Date().toISOString() };
      rows.set(row.id, saved);
      return saved;
    }),
    since: async (id, cursor) => [...rows.values()]
      .filter((row) => row.user_id === id && (
        row.synced_at > cursor.timestamp || (row.synced_at === cursor.timestamp && row.id > cursor.id)
      ))
      .sort((a, b) => a.synced_at.localeCompare(b.synced_at) || a.id.localeCompare(b.id)).slice(0, 2),
  };
}

function cloud() {
  const profiles = fakeTable();
  const meals = fakeTable();
  const goals = fakeTable();
  const waters = fakeTable();
  return {
    profiles, meals, goals, waters,
    cloudProfiles: { fetchProfile: async (id) => profiles.rows.get(id), upsertProfile: (row) => profiles.save([row]) },
    cloudMeals: { upsertMealLogs: meals.save, fetchMealLogsSince: meals.since },
    cloudGoals: { upsertGoals: goals.save, fetchGoalsSince: goals.since },
    cloudWaters: { upsertWaterLogs: waters.save, fetchWaterLogsSince: waters.since },
  };
}

function repository(localData, remote) {
  const { meals, profiles, goals, waters, meta } = localData;
  return new SyncRepositoryImpl(
    meals, remote.cloudMeals, meta, profiles, remote.cloudProfiles, goals, remote.cloudGoals, waters, remote.cloudWaters,
  );
}

test('existing SQLite rows survive seed v2 and search works with or without Vietnamese accents', async (t) => {
  const { sqlite } = await setup(t);
  sqlite.exec("DELETE FROM food_servings WHERE food_id IN (SELECT id FROM foods WHERE seed_version = 2)");
  sqlite.exec("DELETE FROM foods WHERE seed_version = 2; UPDATE foods SET name = 'Phở bò bản cũ' WHERE id = 'pho-bo'");
  await seedDatabase(db);
  const foods = new FoodLocalDataSource();
  assert.equal((await foods.getAllFoods()).length, 28);
  assert.equal((await foods.getFoodById('pho-bo')).name, 'Phở bò bản cũ');
  assert.deepEqual(await foods.searchFoods('pho bo'), await foods.searchFoods('phở bò'));
  assert.equal((await foods.searchFoods('pho bo'))[0].id, 'pho-bo');
});

test('legacy guest metrics migrate once and guest meals, goal IDs and water belong to the destination', async (t) => {
  const { meals, profiles, goals, waters } = await setup(t);
  const remote = cloud();
  await profiles.upsertProfile(baseProfile);
  remote.profiles.rows.set(account, toRemoteUserProfileDTO(await profiles.getRow(account)));
  const key = '@nutrivision_user_body_stats';
  storage.set(key, JSON.stringify({ ...metrics, gender: 'female', age: 26, goal: 'fat_loss' }));
  await goals.saveGoals(guest, plan);
  await waters.logWater(guest, date, 250);
  await meals.insertOrUpdate(meal);
  const migrate = new MigrateGuestDataUseCase(
    new MealLogRepositoryImpl(meals),
    new ProfileRepositoryImpl(profiles, remote.cloudProfiles),
  );
  assert.deepEqual(await migrate.execute(account), { success: true, data: 1 });
  assert.deepEqual(await migrate.execute(account), { success: true, data: 0 });
  assert.equal(storage.has(key), false);
  assert.equal((await profiles.getProfile(account)).dietPreference, 'vegan');
  assert.equal((await profiles.getProfile(account)).tdee, 1780);
  assert.equal((await profiles.getProfile(guest)).heightCm, undefined);
  assert.equal((await goals.getGoals(account)).id.split('_')[1], account);
  assert.equal((await goals.getGoals(account)).calories, 1650);
  assert.equal((await goals.getGoals(guest)).id, `goal_${guest}`);
  assert.equal(await waters.getDailyWater(account, date), 250);
  assert.equal(await waters.getDailyWater(guest, date), 0);
  assert.equal((await meals.getByDate(date, account)).length, 1);
  assert.deepEqual(await meals.getByDate(date, other), []);
});

test('returning account keeps its completed profile and existing goals', async (t) => {
  const { meals, profiles, goals, waters } = await setup(t);
  const remote = cloud();
  await profiles.upsertProfile({ ...baseProfile, weightKg: 80, isOnboardingCompleted: true });
  remote.profiles.rows.set(account, toRemoteUserProfileDTO(await profiles.getRow(account)));
  await profiles.upsertProfile({ ...metrics, id: guest, email: 'guest@example.test', name: 'Khách' });
  await goals.saveGoals(account, { ...plan, calories: 2200 });
  await goals.saveGoals(guest, plan);
  await waters.logWater(guest, date, 250);
  const migration = new MigrateGuestDataUseCase(new MealLogRepositoryImpl(meals), new ProfileRepositoryImpl(profiles, remote.cloudProfiles));
  assert.equal((await migration.execute(account)).success, true);
  assert.equal((await profiles.getProfile(account)).weightKg, 80);
  assert.equal((await goals.getGoals(account)).calories, 2200);
  assert.equal(await waters.getDailyWater(account, date), 250);
});

test('push and paginated pull restore the account with water and meal tombstones', async (t) => {
  const localData = await setup(t);
  const { meals, profiles, goals, waters } = localData;
  const remote = cloud();
  const sync = repository(localData, remote);
  const push = new SyncPendingMealLogsUseCase(new MealLogRepositoryImpl(meals), sync, { isConnected: async () => true });
  await profiles.upsertProfile({ ...baseProfile, ...metrics });
  await goals.saveGoals(account, plan);
  await waters.logWater(account, date, 250);
  await waters.logWater(account, date, 250);
  await waters.resetDailyWater(account, date);
  await waters.logWater(account, date, 500);
  await waters.logWater(other, date, 250);
  await meals.insertOrUpdate({ ...meal, userId: account });
  await meals.softDelete(meal.id, account);
  assert.deepEqual(await sync.getPendingCount(account), { success: true, data: 6 });
  const pushed = await push.execute(account);
  assert.deepEqual(pushed, { success: true, data: { syncedCount: 6, pendingCount: 0 } });
  assert.equal(remote.waters.rows.size, 3);
  assert.equal([...remote.waters.rows.values()].filter((row) => row.deleted_at).length, 2);
  assert.ok(remote.meals.rows.get(meal.id).deleted_at);

  const restored = await setup(t);
  const pull = repository(restored, remote);
  assert.ok((await pull.pullRemoteChanges(account)).success);
  assert.ok((await pull.pullRemoteChanges(account)).success);
  assert.equal((await restored.profiles.getProfile(account)).tdee, 1780);
  assert.deepEqual((await restored.profiles.getProfile(account)).selectedDiets, metrics.selectedDiets);
  assert.equal((await restored.goals.getGoals(account)).calories, 1650);
  assert.equal(await restored.waters.getDailyWater(account, date), 500);
  assert.equal((await restored.meals.getByDate(date, account)).length, 0);
  assert.equal(await restored.waters.getDailyWater(other, date), 0);
});

test('push reconciles a newer cloud version and retains edits made on-device while pushing', async (t) => {
  const localData = await setup(t);
  const { profiles, goals } = localData;
  const remote = cloud();
  await profiles.upsertProfile({ ...baseProfile, ...metrics });
  await goals.saveGoals(account, plan);
  const localGoal = await goals.getGoals(account);
  const profile = toRemoteUserProfileDTO(await profiles.getRow(account));
  await remote.profiles.save([{ ...profile, tdee: 2030, updated_at: new Date(Date.now() + 5000).toISOString() }]);
  const sendGoals = remote.cloudGoals.upsertGoals;
  remote.cloudGoals.upsertGoals = async (rows) => {
    await goals.saveGoals(account, { ...plan, calories: 1850 });
    return sendGoals(rows);
  };
  const sync = repository(localData, remote);
  assert.ok((await sync.syncPendingUserData(account)).success);
  assert.equal((await profiles.getProfile(account)).tdee, 2030);
  assert.equal((await goals.getGoals(account)).calories, 1850);
  assert.ok((await goals.getPendingSync(account))[0].updatedAt > localGoal.updatedAt);
  assert.deepEqual(await sync.getPendingCount(account), { success: true, data: 1 });
});
