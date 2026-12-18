import { useQuery } from '@tanstack/react-query';
import { getFoodRecommendationsUseCase } from '../../di/container';
import type { RecommendationContext } from '../../domain/entities/FoodRecommendation';

export function useFoodRecommendations(
  mode: 'starter' | 'next',
  context: RecommendationContext,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['foodRecommendations', mode, context],
    enabled,
    networkMode: 'always',
    queryFn: async () => {
      if (mode === 'starter') {
        const plan = await getFoodRecommendationsUseCase.executeStarterPlan(context);
        if (!plan.success) throw new Error(plan.error.message);
        return plan.data.meals;
      }
      const meals = await getFoodRecommendationsUseCase.executeForMeal(context);
      if (!meals.success) throw new Error(meals.error.message);
      return meals.data;
    },
  });
}
