import { useQuery } from '@tanstack/react-query';
import { ReportPeriod } from '../../domain/services/ReportAggregator';
import { getNutritionReportUseCase } from '../../di/container';
import { queryKeys } from '../query/queryKeys';
import { GUEST_USER_ID } from '../../domain/constants/defaultGoals';
import { useAuthStore } from '../store/authStore';

export function useNutritionReport(referenceDate: string, period: ReportPeriod) {
  const userId = useAuthStore((state) => state.user?.id ?? GUEST_USER_ID);
  return useQuery({
    queryKey: queryKeys.report.period(referenceDate, period, userId),
    queryFn: async () => {
      const result = await getNutritionReportUseCase.execute(referenceDate, period, userId);
      if (!result.success) throw new Error(result.error.message);
      return result.data;
    },
  });
}
