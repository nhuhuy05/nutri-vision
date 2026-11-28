import { IIngredientAnalysisRepository } from '../../repositories/IIngredientAnalysisRepository';
import {
  AnalyzeIngredientsInput,
  IngredientAnalysisResult,
} from '../../entities/IngredientAnalysis';
import { Result, fail } from '../../common/Result';
import { Failure, ValidationFailure } from '../../common/Failure';

export class AnalyzeIngredientsUseCase {
  constructor(private ingredientAnalysisRepo: IIngredientAnalysisRepository) {}

  async execute(
    input: AnalyzeIngredientsInput
  ): Promise<Result<IngredientAnalysisResult, Failure>> {
    if (!input.imageBase64 || input.imageBase64.trim().length === 0) {
      return fail(new ValidationFailure('Dữ liệu hình ảnh không hợp lệ hoặc bị trống'));
    }

    return this.ingredientAnalysisRepo.analyzeImage({
      ...input,
      mimeType: input.mimeType || 'image/jpeg',
    });
  }
}
