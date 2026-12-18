import { IFoodRecommendationRepository } from '../../repositories/IFoodRecommendationRepository';
import {
  RecommendationContext,
  RecommendedFood,
  StarterMealPlan,
} from '../../entities/FoodRecommendation';
import { Result, fail } from '../../common/Result';
import { Failure, ValidationFailure } from '../../common/Failure';

export class GetFoodRecommendationsUseCase {
  constructor(private recommendationRepo: IFoodRecommendationRepository) {}

  async executeStarterPlan(
    context: RecommendationContext
  ): Promise<Result<StarterMealPlan, Failure>> {
    if (!context.goals || context.goals.calories <= 0) {
      return fail(new ValidationFailure('Mục tiêu calo không hợp lệ để gợi ý thực đơn'));
    }
    return this.recommendationRepo.recommendStarterPlan(context);
  }

  async executeForMeal(
    context: RecommendationContext
  ): Promise<Result<RecommendedFood[], Failure>> {
    if (!context.goals || context.goals.calories <= 0) {
      return fail(new ValidationFailure('Mục tiêu calo không hợp lệ để gợi ý món ăn'));
    }
    return this.recommendationRepo.recommendForMeal(context);
  }
}
