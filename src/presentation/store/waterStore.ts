import { create } from 'zustand';
import {
  getDailyWaterUseCase,
  logWaterUseCase,
  resetDailyWaterUseCase,
} from '../../di/container';
import { GUEST_USER_ID } from '../../domain/constants/defaultGoals';
import { requestAutoSync } from './syncTrigger';

interface WaterState {
  todayWaterMl: number;
  isLoading: boolean;
  activeKey: string;
  loadWater: (userId: string, date: string) => Promise<void>;
  addWater: (userId: string, date: string, amountMl: number) => Promise<void>;
  resetWater: (userId: string, date: string) => Promise<void>;
}

let requestVersion = 0;

export const useWaterStore = create<WaterState>((set, get) => ({
  todayWaterMl: 0,
  isLoading: false,
  activeKey: '',

  loadWater: async (userId: string, date: string) => {
    const activeKey = `${userId}:${date}`;
    const version = ++requestVersion;
    set((state) => ({ isLoading: true, activeKey, todayWaterMl: state.activeKey === activeKey ? state.todayWaterMl : 0 }));
    try {
      const result = await getDailyWaterUseCase.execute(userId, date);
      if (version === requestVersion && result.success) set({ todayWaterMl: result.data });
    } finally {
      if (version === requestVersion) set({ isLoading: false });
    }
  },

  addWater: async (userId: string, date: string, amountMl: number) => {
    const result = await logWaterUseCase.execute(userId, date, amountMl);
    if (!result.success) throw new Error(result.error.message);
    if (get().activeKey === `${userId}:${date}`) await get().loadWater(userId, date);
    if (userId !== GUEST_USER_ID) requestAutoSync();
  },

  resetWater: async (userId: string, date: string) => {
    const result = await resetDailyWaterUseCase.execute(userId, date);
    if (!result.success) throw new Error(result.error.message);
    if (get().activeKey === `${userId}:${date}`) await get().loadWater(userId, date);
    if (userId !== GUEST_USER_ID) requestAutoSync();
  },
}));
