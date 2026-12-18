import {
  RecommendationContext,
  RecommendedFood,
  StarterMealPlan,
} from '../entities/FoodRecommendation';
import { Result } from '../common/Result';
import { Failure } from '../common/Failure';

export interface IFoodRecommendationRepository {
  recommendStarterPlan(context: RecommendationContext): Promise<Result<StarterMealPlan, Failure>>;
  recommendForMeal(context: RecommendationContext): Promise<Result<RecommendedFood[], Failure>>;
}
