import { useState, useMemo, useCallback } from 'react';
import {
  analyzeIngredientsUseCase,
  suggestRecipesFromIngredientsUseCase,
} from '../../di/container';
import {
  DetectedIngredient,
  IngredientAnalysisResult,
  RecipeSuggestion,
} from '../../domain/entities/IngredientAnalysis';
import {
  calculateTotalNutrition,
  scaleIngredientNutrition,
} from '../../data/datasources/ai/GeminiVisionDataSource';

export interface SelectableIngredient extends DetectedIngredient {
  selected: boolean;
}

export function useIngredientAnalysis() {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isRefreshingRecipes, setIsRefreshingRecipes] = useState(false);
  const [analysis, setAnalysis] = useState<IngredientAnalysisResult | null>(null);
  const [ingredients, setIngredients] = useState<SelectableIngredient[]>([]);
  const [recipes, setRecipes] = useState<RecipeSuggestion[]>([]);
  const [error, setError] = useState<string | null>(null);

  const selectedIngredients = useMemo(
    () => ingredients.filter((item) => item.selected),
    [ingredients]
  );

  const totals = useMemo(
    () => calculateTotalNutrition(selectedIngredients),
    [selectedIngredients]
  );

  const analyzeImage = useCallback(
    async (
      imageBase64: string,
      mimeType: string = 'image/jpeg',
      dailyCalorieRemaining?: number
    ): Promise<{ data: IngredientAnalysisResult | null; error: string | null }> => {
      setIsAnalyzing(true);
      setError(null);
      try {
        const result = await analyzeIngredientsUseCase.execute({
          imageBase64,
          mimeType,
          dailyCalorieRemaining,
        });

        if (result.success) {
          setAnalysis(result.data);
          setIngredients(
            result.data.ingredients.map((item) => ({
              ...item,
              selected: true,
            }))
          );
          setRecipes(result.data.suggestedRecipes);
          return { data: result.data, error: null };
        } else {
          setError(result.error.message);
          return { data: null, error: result.error.message };
        }
      } catch (e) {
        const msg =
          e instanceof Error ? e.message : 'Không thể phân tích nguyên liệu từ ảnh.';
        setError(msg);
        return { data: null, error: msg };
      } finally {
        setIsAnalyzing(false);
      }
    },
    []
  );

  const toggleIngredient = useCallback((id: string) => {
    setIngredients((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, selected: !item.selected } : item
      )
    );
  }, []);

  const adjustIngredientGrams = useCallback((id: string, deltaGrams: number) => {
    setIngredients((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const scaled = scaleIngredientNutrition(
          item,
          item.estimatedGrams + deltaGrams
        );
        return { ...scaled, selected: item.selected };
      })
    );
  }, []);

  const refreshRecipes = useCallback(
    async (dailyCalorieRemaining?: number): Promise<RecipeSuggestion[]> => {
      if (selectedIngredients.length === 0) {
        setError('Hãy chọn ít nhất 1 nguyên liệu để gợi ý món nấu.');
        return [];
      }

      setIsRefreshingRecipes(true);
      setError(null);
      try {
        const result = await suggestRecipesFromIngredientsUseCase.execute({
          ingredients: selectedIngredients,
          dailyCalorieRemaining,
        });

        if (result.success) {
          setRecipes(result.data);
          return result.data;
        } else {
          setError(result.error.message);
          return [];
        }
      } catch (e) {
        const msg =
          e instanceof Error ? e.message : 'Không thể tạo gợi ý món ăn lúc này.';
        setError(msg);
        return [];
      } finally {
        setIsRefreshingRecipes(false);
      }
    },
    [selectedIngredients]
  );

  const reset = useCallback(() => {
    setAnalysis(null);
    setIngredients([]);
    setRecipes([]);
    setError(null);
    setIsAnalyzing(false);
    setIsRefreshingRecipes(false);
  }, []);

  return {
    isAnalyzing,
    isRefreshingRecipes,
    analysis,
    ingredients,
    selectedIngredients,
    recipes,
    totals,
    error,
    analyzeImage,
    toggleIngredient,
    adjustIngredientGrams,
    refreshRecipes,
    reset,
  };
}
