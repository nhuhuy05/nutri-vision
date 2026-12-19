import type { FoodItem } from '../../../../domain/entities/FoodItem';
import type { MealType } from '../../../../domain/entities/MealType';
import type { RecommendationContext, RecommendedFood } from '../../../../domain/entities/FoodRecommendation';
import type { ActivityLevelType, DietPreferenceCode, GoalPlanType } from '../../../../domain/entities/UserProfile';
import { NutritionCalculator } from '../../../../domain/services/NutritionCalculator';
import { mapSelectedDietsToPreferenceCode } from '../../../mappers/profileMapper';
import { FOOD_NUTRITION_TAGS, type FoodTagMetadata } from '../../local/db/foodNutritionTags';
import weights from '../models/food_recommender_weights.json';

const MEAL_SHARES: Record<MealType, number> = { breakfast: 0.28, lunch: 0.38, dinner: 0.26, snack: 0.08 };
const ACTIVITY: Record<ActivityLevelType, number> = { sedentary: 0, light: 0.33, moderate: 0.67, very_active: 1 };
const GOAL_LABELS: Record<GoalPlanType, string> = { fat_loss: 'Giảm mỡ', maintenance: 'Duy trì', muscle_gain: 'Tăng cơ' };
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const [inputSize, hiddenSize, secondHiddenSize] = weights.architecture;
const mean = Float32Array.from(weights.scaler.mean);
const std = Float32Array.from(weights.scaler.std);
const w1 = Float32Array.from(weights.layers.W1.flat());
const w2 = Float32Array.from(weights.layers.W2.flat());
const w3 = Float32Array.from(weights.layers.W3);
const b1 = Float32Array.from(weights.layers.b1);
const b2 = Float32Array.from(weights.layers.b2);

function dense(input: Float32Array, matrix: Float32Array, bias: Float32Array, output: Float32Array) {
  for (let row = 0; row < output.length; row++) {
    let value = bias[row];
    for (let col = 0; col < input.length; col++) {
      value += matrix[row * input.length + col] * input[col];
    }
    output[row] = Math.max(0, value);
  }
}

export function predictSuitability(rawFeatures: readonly number[]): number {
  const standardized = new Float32Array(inputSize);
  for (let i = 0; i < inputSize; i++) standardized[i] = (rawFeatures[i] - mean[i]) / std[i];
  const hidden = new Float32Array(hiddenSize);
  const output = new Float32Array(secondHiddenSize);
  dense(standardized, w1, b1, hidden);
  dense(hidden, w2, b2, output);
  let logit = weights.layers.b3;
  for (let i = 0; i < output.length; i++) logit += w3[i] * output[i];
  return 1 / (1 + Math.exp(-logit));
}

function macroShares(protein: number, carbs: number, fat: number) {
  const total = protein * 4 + carbs * 4 + fat * 9;
  return total > 0 ? [protein * 4 / total, carbs * 4 / total, fat * 9 / total] : [0.3, 0.45, 0.25];
}

function dietSynergy(
  mode: DietPreferenceCode, eatClean: boolean, goal: GoalPlanType, tags: FoodTagMetadata, carbShare: number,
) {
  let score = 0.65;
  if (mode === 'vegan' || mode === 'vegetarian') {
    score = (mode === 'vegan' ? tags.isVegan : tags.isVegetarian) ? 1 : 0;
  } else if (mode === 'keto') {
    score = tags.isKeto ? 0.95 : tags.isLowCarb ? 0.72 : Math.max(0.05, 0.55 - carbShare * 0.8);
  } else if (mode === 'low_carb') {
    score = tags.isLowCarb ? 0.95 : Math.max(0.15, 0.7 - carbShare * 0.7);
  }
  if (eatClean) score = Math.min(1, score + (tags.isEatClean ? 0.18 : -0.22));
  if (tags.isFriedOrSugary) score -= goal === 'fat_loss' || eatClean ? 0.35 : 0.15;
  return clamp(score, 0, 1);
}

export class FoodRecommenderEngine {
  rank(foods: readonly FoodItem[], context: RecommendationContext, mealType: MealType): RecommendedFood[] {
    const { profile, goals } = context;
    const selectedDiets = profile?.selectedDiets ?? [];
    const diet = mapSelectedDietsToPreferenceCode(selectedDiets, profile?.dietPreference);
    const wantsKeto = diet === 'keto' || selectedDiets.some((value) => /keto/i.test(value));
    const wantsLowCarb = diet === 'low_carb' || selectedDiets.some((value) => /low[-_ ]carb|ít tinh bột/i.test(value));
    const eatClean = selectedDiets.some((value) => /eat clean/i.test(value));
    const goal = profile?.goalType ?? 'maintenance';
    const bmi = profile?.heightCm && profile.weightKg ? profile.weightKg / (profile.heightCm / 100) ** 2 : 22;
    const remaining = goals.calories - (context.consumedCalories ?? 0);
    if (remaining <= 0) return [];
    const budget = Math.min(remaining, goals.calories * MEAL_SHARES[mealType]);
    const [tp, tc, tf] = macroShares(
      Math.max(0, goals.protein - (context.consumedProtein ?? 0)),
      Math.max(0, goals.carbs - (context.consumedCarbs ?? 0)),
      Math.max(0, goals.fat - (context.consumedFat ?? 0)),
    );
    const excluded = new Set(context.excludeFoodIds);
    const results: RecommendedFood[] = [];

    for (const food of foods) {
      const tags = FOOD_NUTRITION_TAGS[food.id];
      if (!tags || excluded.has(food.id) || food.calories <= 0 || food.servingWeightGrams <= 0) continue;
      if (diet === 'vegan' && !tags.isVegan) continue;
      if (diet === 'vegetarian' && !tags.isVegetarian) continue;
      if (wantsKeto ? !tags.isKeto : wantsLowCarb && !tags.isLowCarb) continue;

      const baseGrams = food.servingWeightGrams;
      const minGrams = Math.ceil(baseGrams * 0.5 / 10) * 10;
      const maxGrams = Math.floor(Math.min(baseGrams * 1.5, remaining / food.calories * baseGrams) / 10) * 10;
      if (maxGrams < minGrams) continue;
      const grams = clamp(Math.round(budget / food.calories * baseGrams / 10) * 10, minGrams, maxGrams);
      const multiplier = grams / baseGrams;
      const kcal = food.calories * multiplier;
      const [fp, fc, ff] = macroShares(food.protein, food.carbs, food.fat);
      const fit = Math.max(0, 1 - Math.abs(kcal - budget) / Math.max(budget, 150));
      const macroCosine = (tp * fp + tc * fc + tf * ff) / Math.max(Math.hypot(tp, tc, tf) * Math.hypot(fp, fc, ff), 1e-6);
      const slotMatch = tags.mealSlots.includes(mealType);
      const score = predictSuitability([
        (clamp(bmi, 14, 42) - 22) / 6,
        Number(goal === 'fat_loss'), Number(goal === 'maintenance'), Number(goal === 'muscle_gain'),
        ACTIVITY[profile?.activityLevel ?? 'moderate'], budget / 1000, tp, tc, tf,
        food.calories * 100 / baseGrams / 250, fp, fc, ff, fit, macroCosine,
        Math.min(1, food.protein * multiplier / Math.max(kcal, 1) * 10),
        dietSynergy(wantsKeto ? 'keto' : wantsLowCarb ? 'low_carb' : diet, eatClean, goal, tags, fc),
        0.7 * (slotMatch ? 1 : 0.25) + 0.3 * tags.satietyIndex,
      ]);
      const nutrition = NutritionCalculator.calculateFromFood(food, multiplier);
      const matchPercent = Math.min(99, Math.round(score * 100));
      const badges = [
        tags.isVegan ? 'Thuần chay' : tags.isVegetarian ? 'Ăn chay' : '',
        wantsKeto && tags.isKeto ? 'Keto' : wantsLowCarb && tags.isLowCarb ? 'Ít tinh bột' : '',
      ].filter(Boolean);
      const reasons = [
        ...badges,
        ...(goal === 'muscle_gain' && nutrition.protein >= 24 ? [`Giàu đạm (${nutrition.protein} g)`] : []),
        ...(fit >= 0.85 ? ['Vừa ngân sách calo'] : []),
        ...(tags.satietyIndex >= 0.8 ? ['No lâu'] : []),
        `Phù hợp mục tiêu ${GOAL_LABELS[goal].toLowerCase()}`,
      ].slice(0, 3);
      results.push({
        food, mealType, matchScore: score, matchPercent, recommendedGrams: grams, portionMultiplier: multiplier,
        adjustedCalories: nutrition.calories, adjustedProtein: nutrition.protein,
        adjustedCarbs: nutrition.carbs, adjustedFat: nutrition.fat, reasons, dietBadges: badges,
      });
    }
    return results.sort((a, b) => b.matchScore - a.matchScore);
  }
}
