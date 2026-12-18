import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

/**
 * LargeSecureStore adapter compatible with Supabase auth storage.
 * Handles SecureStore values securely.
 */
export class SecureSessionStorage {
  private sanitizeKey(key: string): string {
    return key.replace(/[^a-zA-Z0-9._-]/g, '_');
  }

  async getItem(key: string): Promise<string | null> {
    try {
      if (Platform.OS === 'web') return await AsyncStorage.getItem(key);
      return await SecureStore.getItemAsync(this.sanitizeKey(key));
    } catch (e) {
      console.warn('SecureStore getItem error:', e);
      return null;
    }
  }

  async setItem(key: string, value: string): Promise<void> {
    try {
      if (Platform.OS === 'web') {
        await AsyncStorage.setItem(key, value);
        return;
      }
      await SecureStore.setItemAsync(this.sanitizeKey(key), value);
    } catch (e) {
      console.warn('SecureStore setItem error:', e);
    }
  }

  async removeItem(key: string): Promise<void> {
    try {
      if (Platform.OS === 'web') {
        await AsyncStorage.removeItem(key);
        return;
      }
      await SecureStore.deleteItemAsync(this.sanitizeKey(key));
    } catch (e) {
      console.warn('SecureStore removeItem error:', e);
    }
  }
}

export const secureSessionStorage = new SecureSessionStorage();

