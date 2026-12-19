import {
  AnalyzeIngredientsInput,
  DetectedIngredient,
  FoodImageInputType,
  IngredientAnalysisResult,
  IngredientCategory,
  RecipeSuggestion,
  SuggestRecipesInput,
  VisionImageItem,
} from '../../../domain/entities/IngredientAnalysis';
import { IFoodClassifierEngine } from './contracts/IFoodClassifierEngine';
import { IngredientPrediction } from './engines/IngredientClassifierEngine';
import {
  OFFLINE_INGREDIENT_CATALOG,
  buildDetectedIngredientFromCatalog,
  rankOfflineRecipes,
} from '../local/db/offlineRecipes';
import { calculateTotalNutrition, scaleIngredientNutrition } from './GeminiVisionDataSource';

export interface ILocalIngredientClassifier {
  classify(imageUri: string): Promise<IngredientPrediction[]>;
}

export interface LocalFoodNutritionLookup {
  getFoodById(id: string): Promise<{
    id: string;
    name: string;
    category: string;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    servingWeightGrams: number;
  } | null>;
}

function inferCategoryFromFood(category: string, protein: number, carbs: number): IngredientCategory {
  const lower = category.toLowerCase();
  if (lower.includes('rau') || lower.includes('vegetable')) return 'vegetable';
  if (protein * 4 >= carbs * 4 && protein >= 10) return 'protein';
  if (carbs >= 15) return 'carb';
  return 'other';
}

/**
 * Nguồn phân tích đa ảnh chạy hoàn toàn Offline trên thiết bị:
 * - Quét từng ảnh bằng IngredientClassifierEngine (12 nguyên liệu rau củ)
 * - Nếu ảnh là món ăn đã chế biến, tự động đối chiếu tiếp qua TFLiteEngine (40 món ăn v2.0.0)
 * - Gộp các nguyên liệu trùng nhau xuyên suốt nhiều bức ảnh và gợi ý món từ kho công thức Việt Offline.
 */
export class LocalIngredientVisionDataSource {
  private recipeRotation = 0;

  constructor(
    private readonly ingredientEngine: ILocalIngredientClassifier,
    private readonly dishEngine?: IFoodClassifierEngine,
    private readonly foodLookup?: LocalFoodNutritionLookup
  ) {}

  async analyzeImages(input: AnalyzeIngredientsInput): Promise<IngredientAnalysisResult> {
    const images: VisionImageItem[] =
      input.images && input.images.length > 0
        ? input.images
        : input.imageBase64
          ? [{ base64: input.imageBase64, mimeType: input.mimeType || 'image/jpeg' }]
          : [];

    if (images.length === 0) {
      throw new Error('Chưa có hình ảnh nào để phân tích ngoại tuyến.');
    }

    const mergedMap = new Map<string, DetectedIngredient>();
    let rawCount = 0;
    let cookedCount = 0;
    let lastEngineError: Error | null = null;

    for (let idx = 0; idx < images.length; idx++) {
      const item = images[idx];
      const imageUri =
        item.uri ||
        (item.base64
          ? item.base64.startsWith('data:')
            ? item.base64
            : `data:${item.mimeType || 'image/jpeg'};base64,${item.base64}`
          : '');

      if (!imageUri) continue;

      let matchedThisPhoto = false;

      // 1. Thử nhận diện nguyên liệu thô (12 lớp rau củ đã hiệu chuẩn)
      try {
        const ingPreds = await this.ingredientEngine.classify(imageUri);
        if (ingPreds.length > 0) {
          const best = ingPreds[0];
          const catalogEntry = OFFLINE_INGREDIENT_CATALOG.find((c) => c.id === best.id);
          const detected = catalogEntry
            ? buildDetectedIngredientFromCatalog(catalogEntry, best.confidence)
            : {
                id: `local_${best.id}`,
                name: best.name,
                estimatedGrams: 120,
                calories: 32,
                protein: 1.5,
                carbs: 6.5,
                fat: 0.2,
                confidence: best.confidence,
                category: 'vegetable' as const,
              };

          this.mergeIngredient(mergedMap, detected);
          rawCount++;
          matchedThisPhoto = true;
        }
      } catch (e) {
        if (e instanceof Error) lastEngineError = e;
      }

      // 2. Nếu không phải 12 nguyên liệu rau củ, thử nhận diện qua model 40 món ăn v2.0.0
      if (!matchedThisPhoto && this.dishEngine) {
        try {
          const dishPreds = await this.dishEngine.classify(imageUri);
          if (dishPreds.length > 0) {
            const topDish = dishPreds[0];
            const foodRow = this.foodLookup
              ? await this.foodLookup.getFoodById(topDish.foodId)
              : null;

            const grams = foodRow?.servingWeightGrams || topDish.suggestedGrams || 250;
            const detectedDish: DetectedIngredient = {
              id: `local_dish_${topDish.foodId}`,
              name: foodRow?.name || topDish.foodName,
              estimatedGrams: grams,
              calories: Math.round(foodRow?.calories ?? topDish.estimatedNutrition?.calories ?? 320),
              protein: Number((foodRow?.protein ?? topDish.estimatedNutrition?.protein ?? 15).toFixed(1)),
              carbs: Number((foodRow?.carbs ?? topDish.estimatedNutrition?.carbs ?? 40).toFixed(1)),
              fat: Number((foodRow?.fat ?? topDish.estimatedNutrition?.fat ?? 10).toFixed(1)),
              confidence: Number(topDish.confidence.toFixed(2)),
              category: inferCategoryFromFood(
                foodRow?.category || '',
                foodRow?.protein ?? 15,
                foodRow?.carbs ?? 40
              ),
            };

            this.mergeIngredient(mergedMap, detectedDish);
            cookedCount++;
          }
        } catch (e) {
          if (e instanceof Error) lastEngineError = e;
        }
      }
    }

    const ingredients = Array.from(mergedMap.values());

    if (ingredients.length === 0) {
      if (lastEngineError) {
        throw lastEngineError;
      }
      throw new Error(
        'Mô hình ngoại tuyến chưa nhận diện rõ nguyên liệu hoặc món ăn trong ảnh. Vui lòng chụp gần, rõ sáng từng nguyên liệu hoặc thêm nhanh bên dưới.'
      );
    }

    this.recipeRotation = 0;
    const totals = calculateTotalNutrition(ingredients);
    const suggestedRecipes = rankOfflineRecipes(
      ingredients,
      input.dailyCalorieRemaining,
      this.recipeRotation
    );

    const inputType: FoodImageInputType =
      rawCount > 0 && cookedCount > 0
        ? 'mixed'
        : cookedCount > 0
          ? 'cooked_dish'
          : 'raw_ingredients';

    const dishName =
      ingredients.length === 1
        ? ingredients[0].name
        : `Tổ hợp ${ingredients.length} thành phần từ ${images.length} ảnh (Offline)`;

    const summary = `Đã phân tích ngoại tuyến ${images.length} ảnh trên thiết bị, nhận diện ${ingredients.length} thành phần. Bạn có thể chỉnh số gram hoặc thêm nhanh nguyên liệu bếp để lọc công thức nấu phù hợp.`;

    return {
      dishName,
      inputType,
      summary,
      ingredients,
      ...totals,
      suggestedRecipes,
      source: 'local_tflite',
    };
  }

  async suggestRecipesFromIngredients(
    input: SuggestRecipesInput
  ): Promise<RecipeSuggestion[]> {
    this.recipeRotation += 1;
    return rankOfflineRecipes(
      input.ingredients,
      input.dailyCalorieRemaining,
      this.recipeRotation
    );
  }

  private mergeIngredient(
    map: Map<string, DetectedIngredient>,
    incoming: DetectedIngredient
  ): void {
    const existing = map.get(incoming.id);
    if (!existing) {
      map.set(incoming.id, incoming);
      return;
    }
    const combined = scaleIngredientNutrition(
      existing,
      existing.estimatedGrams + incoming.estimatedGrams
    );
    map.set(incoming.id, {
      ...combined,
      confidence: Math.max(existing.confidence, incoming.confidence),
    });
  }
}
