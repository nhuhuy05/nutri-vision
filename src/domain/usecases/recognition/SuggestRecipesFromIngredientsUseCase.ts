import { IIngredientAnalysisRepository } from '../../repositories/IIngredientAnalysisRepository';
import {
  RecipeSuggestion,
  SuggestRecipesInput,
} from '../../entities/IngredientAnalysis';
import { Result, fail } from '../../common/Result';
import { Failure, ValidationFailure } from '../../common/Failure';

export class SuggestRecipesFromIngredientsUseCase {
  constructor(private ingredientAnalysisRepo: IIngredientAnalysisRepository) {}

  async execute(
    input: SuggestRecipesInput
  ): Promise<Result<RecipeSuggestion[], Failure>> {
    if (!input.ingredients || input.ingredients.length === 0) {
      return fail(new ValidationFailure('Cần ít nhất 1 nguyên liệu để gợi ý món ăn'));
    }

    return this.ingredientAnalysisRepo.suggestRecipesFromIngredients(input);
  }
}
