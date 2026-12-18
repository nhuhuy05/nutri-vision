import { FoodItem } from './FoodItem';
import { MealType } from './MealType';
import { DailyGoals } from './DailyGoals';
import { BodyMetrics } from './UserProfile';

export interface RecommendationContext {
  profile?: BodyMetrics & { age?: number };
  goals: DailyGoals;
  consumedCalories?: number;
  consumedProtein?: number;
  consumedCarbs?: number;
  consumedFat?: number;
  targetMealType?: MealType;
  excludeFoodIds?: string[];
  limit?: number;
}

export interface RecommendedFood {
  food: FoodItem;
  mealType: MealType;
  matchScore: number;
  matchPercent: number;
  recommendedGrams: number;
  portionMultiplier: number;
  adjustedCalories: number;
  adjustedProtein: number;
  adjustedCarbs: number;
  adjustedFat: number;
  reasons: string[];
  dietBadges: string[];
}

export interface StarterMealPlan {
  meals: RecommendedFood[];
  totalPlanCalories: number;
  totalPlanProtein: number;
  totalPlanCarbs: number;
  totalPlanFat: number;
  headline: string;
}
