export type IngredientCategory =
  | 'protein'
  | 'carb'
  | 'vegetable'
  | 'fat'
  | 'seasoning'
  | 'other';

export type FoodImageInputType = 'cooked_dish' | 'raw_ingredients' | 'mixed';

export type RecipeDifficulty = 'easy' | 'medium' | 'hard';

export type VisionAnalysisSource = 'gemini' | 'local_tflite' | 'demo_fallback';

export interface VisionImageItem {
  uri?: string;
  base64?: string;
  mimeType?: string;
}

export interface DetectedIngredient {
  id: string;
  name: string;
  estimatedGrams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  confidence: number;
  category: IngredientCategory;
}

export interface RecipeSuggestion {
  id: string;
  name: string;
  description: string;
  matchedIngredients: string[];
  missingIngredients: string[];
  estimatedCalories: number;
  protein: number;
  carbs: number;
  fat: number;
  cookingTimeMinutes: number;
  difficulty: RecipeDifficulty;
  steps: string[];
}

export interface IngredientAnalysisResult {
  dishName?: string;
  inputType: FoodImageInputType;
  summary: string;
  ingredients: DetectedIngredient[];
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  suggestedRecipes: RecipeSuggestion[];
  source: VisionAnalysisSource;
}

export interface AnalyzeIngredientsInput {
  imageBase64?: string;
  mimeType?: string;
  images?: VisionImageItem[];
  dailyCalorieRemaining?: number;
}

export interface SuggestRecipesInput {
  ingredients: DetectedIngredient[];
  dailyCalorieRemaining?: number;
}
