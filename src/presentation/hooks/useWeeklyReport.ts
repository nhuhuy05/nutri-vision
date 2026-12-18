import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../query/queryKeys';
import { getWeeklyReportUseCase } from '../../di/container';
import { GUEST_USER_ID } from '../../domain/constants/defaultGoals';
import { useAuthStore } from '../store/authStore';

export function useWeeklyReport(referenceDate: string) {
  const userId = useAuthStore((state) => state.user?.id ?? GUEST_USER_ID);
  return useQuery({
    queryKey: queryKeys.report.weekly(referenceDate, userId),
    queryFn: async () => {
      const result = await getWeeklyReportUseCase.execute(referenceDate, userId);
      if (!result.success) {
        throw new Error(result.error.message);
      }
      return result.data;
    },
  });
}

