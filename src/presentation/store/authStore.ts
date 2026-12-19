import { create } from 'zustand';
import type { BodyMetrics, UserProfile } from '../../domain/entities/UserProfile';
import { GUEST_USER_ID } from '../../domain/constants/defaultGoals';
import {
  signUpUseCase, signInUseCase, signOutUseCase, resetPasswordUseCase,
  getCurrentSessionUseCase, getProfileUseCase, updateProfileUseCase, migrateGuestDataUseCase,
} from '../../di/container';
import { secureSessionStorage } from '../../data/infrastructure/SecureSessionStorage';
import { queryClient } from '../query/queryClient';
import { queryKeys } from '../query/queryKeys';
import { useGoalStore } from './goalStore';
import { useWaterStore } from './waterStore';
import { getTodayLocalString } from './uiStore';
import { requestAutoSync, requestSyncNow } from './syncTrigger';

const DEFAULT_GUEST_PROFILE: UserProfile = { id: GUEST_USER_ID, email: 'khach@nutrivision.app', name: 'Khách (Offline)' };

interface AuthState {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  savedEmail: string;
  loadSavedEmail: () => Promise<void>;
  checkSession: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<boolean>;
  resetPassword: (email: string) => Promise<boolean>;
  register: (email: string, password: string, name: string) => Promise<boolean>;
  updateUserProfile: (name: string) => Promise<boolean>;
  saveBodyMetrics: (metrics: BodyMetrics) => Promise<boolean>;
  logout: () => Promise<void>;
}

async function loadProfile(fallback: UserProfile) {
  const result = await getProfileUseCase.execute(fallback.id);
  if (!result.success || !result.data) return fallback;
  return { ...result.data, email: result.data.email || fallback.email };
}

async function loadLocalAccountData(userId: string) {
  await Promise.all([
    useGoalStore.getState().loadGoals(userId),
    useWaterStore.getState().loadWater(userId, getTodayLocalString()),
    queryClient.invalidateQueries({ queryKey: queryKeys.mealLogs.all }),
    queryClient.invalidateQueries({ queryKey: ['summary'] }),
    queryClient.invalidateQueries({ queryKey: ['report'] }),
  ]);
}

// A failed cloud check leaves guest data intact and is retried by the synchronization store.
let migrationRequiredFor: string | undefined;

export async function migrateGuestDataIfNeeded(userId: string) {
  if (migrationRequiredFor !== userId) return;
  const result = await migrateGuestDataUseCase.execute(userId);
  if (!result.success) throw new Error(result.error.message);
  if (migrationRequiredFor === userId) migrationRequiredFor = undefined;
}

export const useAuthStore = create<AuthState>((set, get) => {
  async function activateAccount(sessionUser: UserProfile) {
    migrationRequiredFor = sessionUser.id;
    set({ user: await loadProfile(sessionUser), isAuthenticated: true, isLoading: false });
    await loadLocalAccountData(sessionUser.id);
    requestSyncNow();
  }

  async function saveProfile(fields: BodyMetrics & { name?: string }) {
    const current = get().user ?? DEFAULT_GUEST_PROFILE;
    const result = await updateProfileUseCase.execute({ ...current, ...fields });
    if (!result.success) {
      set({ error: result.error.message });
      return false;
    }
    if (get().user?.id === current.id) await get().refreshProfile();
    if (current.id !== GUEST_USER_ID) requestAutoSync();
    return true;
  }

  return {
    user: DEFAULT_GUEST_PROFILE,
    isAuthenticated: false,
    isLoading: false,
    error: null,
    savedEmail: '',

    loadSavedEmail: async () => {
      const saved = await secureSessionStorage.getItem('nutrivision_saved_email').catch(() => null);
      set({ savedEmail: saved ?? '' });
    },

    checkSession: async () => {
      set({ isLoading: true, error: null });
      const result = await getCurrentSessionUseCase.execute();
      if (result.success && result.data) {
        migrationRequiredFor = result.data.user.id;
        set({ user: await loadProfile(result.data.user), isAuthenticated: true, isLoading: false });
      } else {
        set({ user: await loadProfile(DEFAULT_GUEST_PROFILE), isAuthenticated: false, isLoading: false });
      }
    },

    refreshProfile: async () => {
      const current = get().user ?? DEFAULT_GUEST_PROFILE;
      const profile = await loadProfile(current);
      set((state) => state.user?.id === current.id ? { user: profile } : {});
    },

    login: async (email, password, rememberMe = true) => {
      set({ isLoading: true, error: null });
      const result = await signInUseCase.execute(email, password);
      if (!result.success) {
        set({ isLoading: false, error: result.error.message });
        return false;
      }
      const saved = rememberMe ? secureSessionStorage.setItem('nutrivision_saved_email', email)
        : secureSessionStorage.removeItem('nutrivision_saved_email');
      await saved.catch(() => undefined);
      set({ savedEmail: rememberMe ? email : '' });
      await activateAccount(result.data.user);
      return true;
    },

    resetPassword: async (email) => {
      set({ isLoading: true, error: null });
      const result = await resetPasswordUseCase.execute(email);
      set({ isLoading: false, error: result.success ? null : result.error.message });
      return result.success;
    },

    register: async (email, password, name) => {
      set({ isLoading: true, error: null });
      const result = await signUpUseCase.execute(email, password, name);
      if (!result.success) {
        set({ isLoading: false, error: result.error.message });
        return false;
      }
      if (result.data.accessToken === 'preview-token') {
        set({ isLoading: false });
        return true;
      }
      await activateAccount(result.data.user);
      return true;
    },

    updateUserProfile: async (name) => saveProfile({ name }),
    saveBodyMetrics: async (metrics) => saveProfile({ ...metrics, isOnboardingCompleted: metrics.isOnboardingCompleted ?? true }),

    logout: async () => {
      set({ isLoading: true, error: null });
      const result = await signOutUseCase.execute();
      if (!result.success) {
        set({ isLoading: false, error: result.error.message });
        return;
      }
      migrationRequiredFor = undefined;
      set({ user: await loadProfile(DEFAULT_GUEST_PROFILE), isAuthenticated: false, isLoading: false });
      await loadLocalAccountData(GUEST_USER_ID);
      requestSyncNow();
    },
  };
});
