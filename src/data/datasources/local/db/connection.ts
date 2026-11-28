import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';
import { runMigrations } from './migrations';
import { getWebDatabase } from './webDatabase';

const DB_NAME = 'nutrivision.db';
let dbInstance: SQLite.SQLiteDatabase | null = null;
let dbInitPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function initDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (Platform.OS === 'web') {
    return getWebDatabase();
  }

  const db = await SQLite.openDatabaseAsync(DB_NAME);
  try {
    await db.execAsync('PRAGMA journal_mode = WAL;');
  } catch (e) {
    console.warn('Could not enable WAL mode:', e);
  }
  await runMigrations(db);
  return db;
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) {
    return dbInstance;
  }

  if (!dbInitPromise) {
    dbInitPromise = initDatabase()
      .then((db) => {
        dbInstance = db;
        return db;
      })
      .catch((err) => {
        dbInitPromise = null;
        throw err;
      });
  }

  return dbInitPromise;
}
