import { IIngredientAnalysisRepository } from '../../domain/repositories/IIngredientAnalysisRepository';
import { INetworkInfo } from '../../domain/repositories/INetworkInfo';
import {
  AnalyzeIngredientsInput,
  IngredientAnalysisResult,
  RecipeSuggestion,
  SuggestRecipesInput,
} from '../../domain/entities/IngredientAnalysis';
import { Result, ok, fail } from '../../domain/common/Result';
import { AIFailure, Failure, NotFoundFailure } from '../../domain/common/Failure';
import { GeminiVisionDataSource } from '../datasources/ai/GeminiVisionDataSource';
import { LocalIngredientVisionDataSource } from '../datasources/ai/LocalIngredientVisionDataSource';
import { ErrorMapper } from '../infrastructure/ErrorMapper';

export class IngredientAnalysisRepositoryImpl implements IIngredientAnalysisRepository {
  constructor(
    private visionDataSource: GeminiVisionDataSource,
    private localVisionDataSource?: LocalIngredientVisionDataSource,
    private networkInfo?: INetworkInfo
  ) {}

  private async shouldRunOfflineFirst(): Promise<boolean> {
    if (process.env.EXPO_PUBLIC_AI_MODE?.trim() === 'offline_only') {
      return true;
    }
    if (!this.networkInfo) {
      return false;
    }
    const connected = await this.networkInfo.isConnected();
    return !connected;
  }

  async analyzeImage(
    input: AnalyzeIngredientsInput
  ): Promise<Result<IngredientAnalysisResult, Failure>> {
    try {
      const preferOffline = await this.shouldRunOfflineFirst();

      if (preferOffline && this.localVisionDataSource) {
        const localResult = await this.localVisionDataSource.analyzeImages(input);
        return ok(localResult);
      }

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
      } catch (cloudErr) {
        // Khi Cloud API gặp lỗi mạng / hết quota / quá tải, tự động chuyển sang mô hình Local trên máy
        if (this.localVisionDataSource) {
          try {
            const fallbackLocal = await this.localVisionDataSource.analyzeImages(input);
            if (fallbackLocal.ingredients.length > 0) {
              return ok(fallbackLocal);
            }
          } catch {
            // Nếu Local không chạy được (ví dụ môi trường không có native TFLite), trả về lỗi gốc rõ ràng
          }
        }
        throw cloudErr;
      }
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
      const preferOffline = await this.shouldRunOfflineFirst();

      if (preferOffline && this.localVisionDataSource) {
        const localRecipes =
          await this.localVisionDataSource.suggestRecipesFromIngredients(input);
        return localRecipes.length > 0
          ? ok(localRecipes)
          : fail(
              new NotFoundFailure('Không tạo được gợi ý món ăn từ các nguyên liệu này.')
            );
      }

      try {
        const recipes = await this.visionDataSource.suggestRecipesFromIngredients(input);
        if (recipes.length > 0) {
          return ok(recipes);
        }
      } catch (cloudErr) {
        if (this.localVisionDataSource) {
          const fallbackRecipes =
            await this.localVisionDataSource.suggestRecipesFromIngredients(input);
          if (fallbackRecipes.length > 0) {
            return ok(fallbackRecipes);
          }
        } else {
          throw cloudErr;
        }
      }

      if (this.localVisionDataSource) {
        const localRecipes =
          await this.localVisionDataSource.suggestRecipesFromIngredients(input);
        if (localRecipes.length > 0) {
          return ok(localRecipes);
        }
      }

      return fail(
        new NotFoundFailure('Không tạo được gợi ý món ăn từ các nguyên liệu này.')
      );
    } catch (e) {
      if (e instanceof Error) {
        return fail(new AIFailure(e.message));
      }
      return fail(ErrorMapper.toFailure(e));
    }
  }
}
