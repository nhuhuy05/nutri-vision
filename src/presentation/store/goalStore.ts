import { create } from 'zustand';
import { DailyGoals } from '../../domain/entities/DailyGoals';
import { DEFAULT_GOALS, GUEST_USER_ID } from '../../domain/constants/defaultGoals';
import { getDailyGoalsUseCase, updateDailyGoalsUseCase } from '../../di/container';
import { requestAutoSync } from './syncTrigger';

interface GoalState {
  goals: DailyGoals;
  userId: string;
  isLoading: boolean;
  loadGoals: (userId?: string) => Promise<void>;
  updateGoals: (newGoals: Partial<DailyGoals>, userId?: string) => Promise<void>;
  resetGoals: (userId?: string) => Promise<void>;
}

let revision = 0;

export const useGoalStore = create<GoalState>((set, get) => ({
  goals: { ...DEFAULT_GOALS },
  userId: GUEST_USER_ID,
  isLoading: false,

  loadGoals: async (userId: string = GUEST_USER_ID) => {
    const version = ++revision;
    set((state) => ({
      userId,
      isLoading: true,
      goals: state.userId === userId ? state.goals : { ...DEFAULT_GOALS },
    }));
    const result = await getDailyGoalsUseCase.execute(userId);
    if (version !== revision) return;
    set({ goals: result.success ? result.data : get().goals, isLoading: false });
  },

  updateGoals: async (newGoals: Partial<DailyGoals>, userId: string = GUEST_USER_ID) => {
    const current = get();
    const updated = { ...(current.userId === userId ? current.goals : DEFAULT_GOALS), ...newGoals };
    const result = await updateDailyGoalsUseCase.execute(userId, updated);
    if (!result.success) throw new Error(result.error.message);
    if (get().userId === userId) {
      revision++;
      set({ goals: updated, isLoading: false });
    }
    if (userId !== GUEST_USER_ID) {
      requestAutoSync();
    }
  },

  resetGoals: async (userId: string = GUEST_USER_ID) => {
    await get().updateGoals(DEFAULT_GOALS, userId);
  },
}));
