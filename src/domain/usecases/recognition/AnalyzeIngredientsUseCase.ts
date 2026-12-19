import { IIngredientAnalysisRepository } from '../../repositories/IIngredientAnalysisRepository';
import {
  AnalyzeIngredientsInput,
  IngredientAnalysisResult,
  VisionImageItem,
} from '../../entities/IngredientAnalysis';
import { Result, fail } from '../../common/Result';
import { Failure, ValidationFailure } from '../../common/Failure';

export class AnalyzeIngredientsUseCase {
  constructor(private ingredientAnalysisRepo: IIngredientAnalysisRepository) {}

  async execute(
    input: AnalyzeIngredientsInput
  ): Promise<Result<IngredientAnalysisResult, Failure>> {
    const validImages: VisionImageItem[] = (input.images ?? [])
      .map((img) => ({
        uri: img.uri?.trim() || undefined,
        base64: img.base64?.trim() || undefined,
        mimeType: img.mimeType?.trim() || 'image/jpeg',
      }))
      .filter((img) => Boolean(img.uri || img.base64));

    const singleBase64 = input.imageBase64?.trim();
    if (validImages.length === 0 && singleBase64) {
      validImages.push({
        base64: singleBase64,
        mimeType: input.mimeType || 'image/jpeg',
      });
    }

    if (validImages.length === 0) {
      return fail(new ValidationFailure('Dữ liệu hình ảnh không hợp lệ hoặc bị trống'));
    }

    const firstBase64 = singleBase64 || validImages.find((img) => img.base64)?.base64 || '';
    const firstMime = input.mimeType || validImages[0].mimeType || 'image/jpeg';

    return this.ingredientAnalysisRepo.analyzeImage({
      ...input,
      imageBase64: firstBase64,
      mimeType: firstMime,
      images: validImages,
    });
  }
}
