import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../query/queryKeys';
import {
  getMealLogsByDateUseCase,
  saveMealLogUseCase,
  deleteMealLogUseCase,
} from '../../di/container';
import { MealLog } from '../../domain/entities/MealLog';
import { GUEST_USER_ID } from '../../domain/constants/defaultGoals';
import { useAuthStore } from '../store/authStore';
import { useSyncStore } from '../store/syncStore';

export function useDiary(date: string) {
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id ?? GUEST_USER_ID);

  const {
    data: logs = [],
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: queryKeys.mealLogs.byDate(date, userId),
    networkMode: 'always',
    queryFn: async () => {
      const result = await getMealLogsByDateUseCase.execute(date, userId);
      if (!result.success) {
        throw new Error(result.error.message);
      }
      return result.data;
    },
  });

  const addMealMutation = useMutation({
    networkMode: 'always',
    mutationFn: async (log: MealLog) => {
      const result = await saveMealLogUseCase.execute(log);
      if (!result.success) {
        throw new Error(result.error.message);
      }
      return log;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.mealLogs.all });
      queryClient.invalidateQueries({ queryKey: ['summary'] });
      // Tự động đồng bộ ngay lên đám mây trong nền nếu có Internet
      void useSyncStore.getState().autoSyncIfOnline();
    },
  });

  const deleteMealMutation = useMutation({
    networkMode: 'always',
    mutationFn: async (id: string) => {
      const result = await deleteMealLogUseCase.execute(id, userId);
      if (!result.success) {
        throw new Error(result.error.message);
      }
      return id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.mealLogs.all });
      queryClient.invalidateQueries({ queryKey: ['summary'] });
      // Tự động đồng bộ ngay lên đám mây trong nền nếu có Internet
      void useSyncStore.getState().autoSyncIfOnline();
    },
  });

  return {
    logs,
    isLoading,
    error,
    refetch,
    addMeal: addMealMutation.mutateAsync,
    isAdding: addMealMutation.isPending,
    deleteMeal: deleteMealMutation.mutateAsync,
    isDeleting: deleteMealMutation.isPending,
  };
}

