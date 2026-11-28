import { IFoodRecognitionRepository } from '../../domain/repositories/IFoodRecognitionRepository';
import { RecognitionResult } from '../../domain/entities/RecognitionResult';
import { FoodItem } from '../../domain/entities/FoodItem';
import { Result, ok, fail } from '../../domain/common/Result';
import { AIFailure, Failure, NotFoundFailure } from '../../domain/common/Failure';
import { TFLiteClassifier } from '../datasources/ai/TFLiteClassifier';
import { GeminiVisionDataSource } from '../datasources/ai/GeminiVisionDataSource';
import { FoodLocalDataSource } from '../datasources/local/FoodLocalDataSource';
import { FoodMapper } from '../mappers/FoodMapper';
import { RecognitionMapper } from '../mappers/RecognitionMapper';
import { ErrorMapper } from '../infrastructure/ErrorMapper';

export class FoodRecognitionRepositoryImpl implements IFoodRecognitionRepository {
  constructor(
    private classifier: TFLiteClassifier,
    private foodLocalDataSource: FoodLocalDataSource,
    private geminiVisionDataSource?: GeminiVisionDataSource
  ) {}

  async recognizeDish(
    imageUri: string,
    imageBase64?: string,
    mimeType?: string
  ): Promise<Result<RecognitionResult[], Failure>> {
    try {
      // Use real Gemini Vision AI when configured and image base64 is available
      if (this.geminiVisionDataSource?.isConfigured() && imageBase64) {
        const allFoodDtos = await this.foodLocalDataSource.getAllFoods();
        const foodMap = new Map(allFoodDtos.map((dto) => [dto.id, dto]));

        const aiCandidates = await this.geminiVisionDataSource.classifyDish({
          imageBase64,
          mimeType,
          availableFoods: allFoodDtos.map((f) => ({
            id: f.id,
            name: f.name,
            category: f.category,
          })),
        });

        const results: RecognitionResult[] = aiCandidates.map((cand, idx) => {
          const matchedDto = cand.matchedFoodId
            ? foodMap.get(cand.matchedFoodId)
            : undefined;

          if (matchedDto) {
            return {
              food: FoodMapper.toDomain(matchedDto),
              confidence: cand.confidence,
              suggestedPortion: 1.0,
            };
          }

          const customFood: FoodItem = {
            id: `ai_dish_${idx + 1}_${cand.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'dish'}`,
            name: cand.name,
            category: cand.category,
            calories: cand.calories,
            protein: cand.protein,
            carbs: cand.carbs,
            fat: cand.fat,
            servingUnit: cand.servingUnit,
            servingWeightGrams: cand.servingWeightGrams,
          };

          return {
            food: customFood,
            confidence: cand.confidence,
            suggestedPortion: 1.0,
          };
        });

        if (results.length > 0) {
          return ok(results);
        }
      }

      // Fallback to local TFLite classifier when Gemini API is not configured
      const predictions = await this.classifier.classify(imageUri);
      const results: RecognitionResult[] = [];

      for (const pred of predictions) {
        const foodDto = await this.foodLocalDataSource.getFoodById(pred.foodId);
        if (foodDto) {
          const foodEntity = FoodMapper.toDomain(foodDto);
          results.push(RecognitionMapper.toDomain(pred, foodEntity));
        }
      }

      if (results.length === 0) {
        return fail(new NotFoundFailure('Không nhận diện được món ăn nào trong ảnh'));
      }

      return ok(results);
    } catch (e) {
      if (e instanceof Error && e.message.includes('Gemini Vision API')) {
        return fail(new AIFailure(e.message));
      }
      return fail(ErrorMapper.toFailure(e));
    }
  }
}
