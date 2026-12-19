import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { compileTestSources } from './lib/compile-test-sources.mjs';

const require = createRequire(import.meta.url);
const { directory, dispose } = compileTestSources([
  'data/repositories/FoodRecommendationRepositoryImpl.ts',
  'data/datasources/local/db/vietnameseFoods.ts',
  'domain/usecases/recognition/GetFoodRecommendationsUseCase.ts',
]);
test.after(dispose);
const load = (file) => require(path.join(directory, file));
const { FoodRecommendationRepositoryImpl } = load('data/repositories/FoodRecommendationRepositoryImpl.js');
const { FoodRecommenderEngine, predictSuitability } = load('data/datasources/ai/engines/FoodRecommenderEngine.js');
const { FOOD_NUTRITION_TAGS } = load('data/datasources/local/db/foodNutritionTags.js');
const { VIETNAMESE_FOODS_DATA: foods } = load('data/datasources/local/db/vietnameseFoods.js');
const { GetFoodRecommendationsUseCase } = load('domain/usecases/recognition/GetFoodRecommendationsUseCase.js');
const { goldenTestVectors } = load('data/datasources/ai/models/food_recommender_weights.json');
const { classes } = JSON.parse(readFileSync(new URL('../src/data/datasources/ai/labels.vi.json', import.meta.url)));
const engine = new FoodRecommenderEngine();
const recommendation = new GetFoodRecommendationsUseCase(
  new FoodRecommendationRepositoryImpl({ getAllFoods: async () => ({ success: true, data: foods }) }, engine),
);
const goals = { calories: 1600, protein: 120, carbs: 180, fat: 45, waterMl: 2000 };

test('the first fourteen seed IDs match TFLite and all 28 foods have dietary metadata', () => {
  assert.equal(foods.length, 28);
  assert.equal(new Set(foods.map(({ id }) => id)).size, 28);
  assert.deepEqual(foods.slice(0, 14).map(({ id }) => id), classes.map(({ id }) => id));
  assert.deepEqual(Object.keys(FOOD_NUTRITION_TAGS).sort(), foods.map(({ id }) => id).sort());
});

test('Float32 scores match the Python golden vectors within export precision', () => {
  for (const { rawFeatures, expectedScore } of goldenTestVectors) {
    assert.equal(Number(predictSuitability(rawFeatures).toFixed(6)), expectedScore);
  }
});

test('vegetarian and vegan starter plans provide three distinct meals without incompatible foods', async () => {
  for (const dietPreference of ['vegetarian', 'vegan']) {
    const plan = await recommendation.executeStarterPlan({
      goals,
      profile: { dietPreference, heightCm: 162, weightKg: 52, goalType: 'fat_loss' },
    });
    assert.ok(plan.success);
    assert.deepEqual(plan.data.meals.map(({ mealType }) => mealType), ['breakfast', 'lunch', 'dinner']);
    assert.equal(new Set(plan.data.meals.map(({ food }) => food.id)).size, 3);
    assert.ok(plan.data.meals.every(({ food }) => FOOD_NUTRITION_TAGS[food.id][dietPreference === 'vegan' ? 'isVegan' : 'isVegetarian']));
    assert.ok(plan.data.totalPlanCalories <= goals.calories);
  }
});

test('low-carb filters dishes and portion sizing fits the remaining calories in 10 g steps', async () => {
  const context = { goals, profile: { goalType: 'fat_loss', dietPreference: 'low_carb' }, targetMealType: 'lunch' };
  const full = await recommendation.executeForMeal(context);
  const smaller = await recommendation.executeForMeal({ ...context, consumedCalories: 1350, limit: 10 });
  assert.ok(full.success && smaller.success);
  assert.ok(full.data.length && smaller.data.length);
  for (const dish of smaller.data) {
    assert.ok(FOOD_NUTRITION_TAGS[dish.food.id].isLowCarb);
    assert.ok(dish.adjustedCalories <= 250);
    assert.equal(dish.recommendedGrams % 10, 0);
    assert.ok(dish.portionMultiplier >= 0.5 && dish.portionMultiplier <= 1.5);
  }
  const smallerById = new Map(smaller.data.map((meal) => [meal.food.id, meal]));
  assert.ok(full.data.some((meal) => {
    const equivalent = smallerById.get(meal.food.id);
    return equivalent && equivalent.recommendedGrams < meal.recommendedGrams;
  }));
  assert.deepEqual(engine.rank(foods, { ...context, consumedCalories: 1600 }, 'lunch'), []);
});

test('muscle gain ranks protein-rich dishes first', async () => {
  const response = await recommendation.executeForMeal({
    goals: { ...goals, calories: 2450, protein: 190, carbs: 260, fat: 68 },
    consumedCalories: 800,
    consumedProtein: 25,
    consumedCarbs: 120,
    consumedFat: 32,
    profile: { goalType: 'muscle_gain', activityLevel: 'very_active' },
    targetMealType: 'dinner',
  });
  assert.ok(response.success && response.data.length);
  assert.ok(response.data[0].adjustedProtein >= 35);
  assert.ok(FOOD_NUTRITION_TAGS[response.data[0].food.id].isHighProtein);
});
