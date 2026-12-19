import { ok } from '../../domain/common/Result';
import type { RecommendationContext, RecommendedFood } from '../../domain/entities/FoodRecommendation';
import { getCurrentMealType, type MealType } from '../../domain/entities/MealType';
import type { IFoodRecommendationRepository } from '../../domain/repositories/IFoodRecommendationRepository';
import type { IFoodRepository } from '../../domain/repositories/IFoodRepository';
import { FoodRecommenderEngine } from '../datasources/ai/engines/FoodRecommenderEngine';

const MAIN_MEALS: MealType[] = ['breakfast', 'lunch', 'dinner'];

export class FoodRecommendationRepositoryImpl implements IFoodRecommendationRepository {
  constructor(
    private foods: IFoodRepository,
    private engine: FoodRecommenderEngine,
  ) {}

  async recommendForMeal(context: RecommendationContext) {
    const foods = await this.foods.getAllFoods();
    if (!foods.success) return foods;
    const mealType = context.targetMealType ?? getCurrentMealType();
    const ranked = this.engine.rank(foods.data, context, mealType);
    return ok(ranked.slice(0, Math.max(0, Math.floor(context.limit ?? 3))));
  }

  async recommendStarterPlan(context: RecommendationContext) {
    const foods = await this.foods.getAllFoods();
    if (!foods.success) return foods;
    const meals: RecommendedFood[] = [];
    const totals = { consumedCalories: 0, consumedProtein: 0, consumedCarbs: 0, consumedFat: 0 };
    const excludeFoodIds = [...(context.excludeFoodIds ?? [])];
    for (const slot of MAIN_MEALS) {
      const slotContext = { ...context, ...totals, excludeFoodIds };
      const [meal] = this.engine.rank(foods.data, slotContext, slot);
      if (meal) {
        meals.push(meal);
        excludeFoodIds.push(meal.food.id);
        totals.consumedCalories += meal.adjustedCalories;
        totals.consumedProtein += meal.adjustedProtein;
        totals.consumedCarbs += meal.adjustedCarbs;
        totals.consumedFat += meal.adjustedFat;
      }
    }
    return ok({
      meals,
      totalPlanCalories: totals.consumedCalories,
      totalPlanProtein: totals.consumedProtein,
      totalPlanCarbs: totals.consumedCarbs,
      totalPlanFat: totals.consumedFat,
      headline: 'Thực đơn khởi đầu',
    });
  }
}
