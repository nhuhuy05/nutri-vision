import { IIngredientAnalysisRepository } from '../../domain/repositories/IIngredientAnalysisRepository';
import {
  AnalyzeIngredientsInput,
  IngredientAnalysisResult,
  RecipeSuggestion,
  SuggestRecipesInput,
} from '../../domain/entities/IngredientAnalysis';
import { Result, ok, fail } from '../../domain/common/Result';
import { AIFailure, Failure, NotFoundFailure } from '../../domain/common/Failure';
import { GeminiVisionDataSource } from '../datasources/ai/GeminiVisionDataSource';
import { ErrorMapper } from '../infrastructure/ErrorMapper';

export class IngredientAnalysisRepositoryImpl implements IIngredientAnalysisRepository {
  constructor(private visionDataSource: GeminiVisionDataSource) {}

  async analyzeImage(
    input: AnalyzeIngredientsInput
  ): Promise<Result<IngredientAnalysisResult, Failure>> {
    try {
      const analysis = await this.visionDataSource.analyzeImage(input);

      if (analysis.ingredients.length === 0) {
        return fail(
          new NotFoundFailure(
            'Không nhận diện được nguyên liệu nào trong ảnh. Vui lòng chụp rõ hơn.'
          )
        );
      }

      return ok(analysis);
    } catch (e) {
      if (e instanceof Error) {
        return fail(new AIFailure(e.message));
      }
      return fail(ErrorMapper.toFailure(e));
    }
  }

  async suggestRecipesFromIngredients(
    input: SuggestRecipesInput
  ): Promise<Result<RecipeSuggestion[], Failure>> {
    try {
      const recipes = await this.visionDataSource.suggestRecipesFromIngredients(input);

      if (recipes.length === 0) {
        return fail(
          new NotFoundFailure('Không tạo được gợi ý món ăn từ các nguyên liệu này.')
        );
      }

      return ok(recipes);
    } catch (e) {
      if (e instanceof Error) {
        return fail(new AIFailure(e.message));
      }
      return fail(ErrorMapper.toFailure(e));
    }
  }
}
