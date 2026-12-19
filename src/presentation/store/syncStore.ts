import { create } from 'zustand';
import { AppState, type AppStateStatus } from 'react-native';
import * as Network from 'expo-network';
import {
  syncPendingMealLogsUseCase,
  getPendingSyncCountUseCase,
  pullRemoteChangesUseCase,
  networkInfo,
} from '../../di/container';
import { queryClient } from '../query/queryClient';
import { queryKeys } from '../query/queryKeys';
import { migrateGuestDataIfNeeded, useAuthStore } from './authStore';
import { useGoalStore } from './goalStore';
import { useWaterStore } from './waterStore';
import { getTodayLocalString } from './uiStore';
import { registerSyncTriggerHandlers } from './syncTrigger';
import { GUEST_USER_ID } from '../../domain/constants/defaultGoals';

interface SyncState {
  pendingCount: number;
  isSyncing: boolean;
  isOnline: boolean;
  lastSyncedAt: string | null;
  error: string | null;
  refreshPendingCount: () => Promise<void>;
  checkOnlineStatus: () => Promise<boolean>;
  syncNow: () => Promise<boolean>;
  autoSyncIfOnline: () => Promise<boolean>;
  initAutoSync: () => void;
}

let isAutoSyncInitialized = false;
let inFlight: Promise<boolean> | null = null;
let rerun = false;

export const useSyncStore = create<SyncState>((set, get) => {
  registerSyncTriggerHandlers({
    syncNow: () => get().syncNow(),
    autoSyncIfOnline: () => get().autoSyncIfOnline(),
  });

  return {
    pendingCount: 0,
    isSyncing: false,
    isOnline: true,
    lastSyncedAt: null,
    error: null,

    checkOnlineStatus: async () => {
      try {
        const online = await networkInfo.isConnected();
        set({ isOnline: online });
        return online;
      } catch {
        set({ isOnline: false });
        return false;
      }
    },

    refreshPendingCount: async () => {
      try {
        const currentUserId = useAuthStore.getState().user?.id;
        const result = await getPendingSyncCountUseCase.execute(currentUserId);
        if (result.success && currentUserId === useAuthStore.getState().user?.id) {
          set({ pendingCount: result.data });
        }
      } catch (e) {
        console.warn('Error refreshing pending sync count:', e);
      }
    },

    syncNow: () => {
      if (inFlight) {
        rerun = true;
        return inFlight;
      }
      const userId = useAuthStore.getState().user?.id;
      if (!userId || userId === GUEST_USER_ID) {
        set({ pendingCount: 0, lastSyncedAt: null, error: null });
        return Promise.resolve(false);
      }
      set({ isSyncing: true, error: null });
      const isCurrentUser = () => useAuthStore.getState().user?.id === userId;
      inFlight = (async () => {
        try {
          if (!(await get().checkOnlineStatus()) || !isCurrentUser()) return false;
          await migrateGuestDataIfNeeded(userId);
          if (!isCurrentUser()) return false;
          const push = await syncPendingMealLogsUseCase.execute(userId);
          if (!isCurrentUser()) return false;
          const pull = await pullRemoteChangesUseCase.execute(userId);
          if (!isCurrentUser()) return false;

          await Promise.all([
            useAuthStore.getState().refreshProfile(),
            useGoalStore.getState().loadGoals(userId),
            useWaterStore.getState().loadWater(userId, getTodayLocalString()),
            queryClient.invalidateQueries({ queryKey: queryKeys.mealLogs.all }),
            queryClient.invalidateQueries({ queryKey: ['summary'] }),
            queryClient.invalidateQueries({ queryKey: ['report'] }),
            get().refreshPendingCount(),
          ]);
          if (!isCurrentUser()) return false;
          if (!push.success) throw new Error(push.error.message);
          if (!pull.success) throw new Error(pull.error.message);
          set({ lastSyncedAt: new Date().toISOString() });
          return true;
        } catch (e) {
          if (isCurrentUser()) set({ error: e instanceof Error ? e.message : 'Lỗi đồng bộ dữ liệu' });
          return false;
        } finally {
          inFlight = null;
          set({ isSyncing: false });
          if (rerun) {
            rerun = false;
            void get().syncNow();
          }
        }
      })();
      return inFlight;
    },

    autoSyncIfOnline: async () => {
      const isOnline = await get().checkOnlineStatus();
      if (isOnline) {
        await get().refreshPendingCount();
        if (get().pendingCount > 0) {
          return get().syncNow();
        }
      }
      return false;
    },

    initAutoSync: () => {
      if (isAutoSyncInitialized) return;
      isAutoSyncInitialized = true;

      void (async () => {
        const isOnline = await get().checkOnlineStatus();
        await get().refreshPendingCount();
        if (isOnline && (get().pendingCount > 0 || useAuthStore.getState().isAuthenticated)) {
          void get().syncNow();
        }
      })();

      try {
        Network.addNetworkStateListener(async (state) => {
          const isConnected = Boolean(state.isConnected && state.isInternetReachable !== false);
          const wasOffline = !get().isOnline;
          set({ isOnline: isConnected });

          if (isConnected && wasOffline) {
            await get().refreshPendingCount();
            void get().syncNow();
          }
        });
      } catch (e) {
        console.warn('[AutoSync] Không thể đăng ký listener mạng:', e);
      }

      AppState.addEventListener('change', async (nextState: AppStateStatus) => {
        if (nextState === 'active') {
          const isOnline = await get().checkOnlineStatus();
          if (isOnline) {
            await get().refreshPendingCount();
            if (
              (get().pendingCount > 0 || useAuthStore.getState().isAuthenticated) &&
              !get().isSyncing
            ) {
              void get().syncNow();
            }
          }
        }
      });

      setInterval(async () => {
        const isOnline = await get().checkOnlineStatus();
        if (isOnline && !get().isSyncing && useAuthStore.getState().isAuthenticated) {
          void get().syncNow();
        }
      }, 45000);
    },
  };
});
