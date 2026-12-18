import {
  AnalyzeIngredientsInput,
  IngredientAnalysisResult,
  RecipeSuggestion,
  SuggestRecipesInput,
} from '../entities/IngredientAnalysis';
import { Result } from '../common/Result';
import { Failure } from '../common/Failure';

export interface IIngredientAnalysisRepository {
  analyzeImage(
    input: AnalyzeIngredientsInput
  ): Promise<Result<IngredientAnalysisResult, Failure>>;

  suggestRecipesFromIngredients(
    input: SuggestRecipesInput
  ): Promise<Result<RecipeSuggestion[], Failure>>;
}
