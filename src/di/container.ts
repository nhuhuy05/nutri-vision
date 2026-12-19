// Local DataSources
import { FoodLocalDataSource } from '../data/datasources/local/FoodLocalDataSource';
import { MealLogLocalDataSource } from '../data/datasources/local/MealLogLocalDataSource';
import { GoalLocalDataSource } from '../data/datasources/local/GoalLocalDataSource';
import { SyncMetaLocalDataSource } from '../data/datasources/local/SyncMetaLocalDataSource';
import { WaterLocalDataSource } from '../data/datasources/local/WaterLocalDataSource';
import { ProfileLocalDataSource } from '../data/datasources/local/ProfileLocalDataSource';

// Remote DataSources
import { MealLogRemoteDataSource } from '../data/datasources/remote/MealLogRemoteDataSource';
import { AuthRemoteDataSource } from '../data/datasources/remote/AuthRemoteDataSource';
import { ProfileRemoteDataSource } from '../data/datasources/remote/ProfileRemoteDataSource';
import { GoalRemoteDataSource } from '../data/datasources/remote/GoalRemoteDataSource';
import { WaterRemoteDataSource } from '../data/datasources/remote/WaterRemoteDataSource';

// AI DataSources
import { ImagePreprocessor } from '../data/datasources/ai/ImagePreprocessor';
import { GeminiVisionEngine } from '../data/datasources/ai/engines/GeminiVisionEngine';
import { TFLiteEngine } from '../data/datasources/ai/engines/TFLiteEngine';
import { IngredientClassifierEngine } from '../data/datasources/ai/engines/IngredientClassifierEngine';
import { RecognitionStrategy } from '../data/datasources/ai/RecognitionStrategy';
import { GeminiVisionDataSource } from '../data/datasources/ai/GeminiVisionDataSource';
import { LocalIngredientVisionDataSource } from '../data/datasources/ai/LocalIngredientVisionDataSource';
import { FoodRecommenderEngine } from '../data/datasources/ai/engines/FoodRecommenderEngine';

// Infrastructure
import { NetworkInfo } from '../data/infrastructure/NetworkInfo';

// Repositories
import { FoodRepositoryImpl } from '../data/repositories/FoodRepositoryImpl';
import { MealLogRepositoryImpl } from '../data/repositories/MealLogRepositoryImpl';
import { GoalRepositoryImpl } from '../data/repositories/GoalRepositoryImpl';
import { WaterRepositoryImpl } from '../data/repositories/WaterRepositoryImpl';
import { AuthRepositoryImpl } from '../data/repositories/AuthRepositoryImpl';
import { ProfileRepositoryImpl } from '../data/repositories/ProfileRepositoryImpl';
import { SyncRepositoryImpl } from '../data/repositories/SyncRepositoryImpl';
import { FoodRecognitionRepositoryImpl } from '../data/repositories/FoodRecognitionRepositoryImpl';
import { IngredientAnalysisRepositoryImpl } from '../data/repositories/IngredientAnalysisRepositoryImpl';
import { FoodRecommendationRepositoryImpl } from '../data/repositories/FoodRecommendationRepositoryImpl';

// Use Cases
import { GetAllFoodsUseCase } from '../domain/usecases/food/GetAllFoodsUseCase';
import { SearchFoodsUseCase } from '../domain/usecases/food/SearchFoodsUseCase';
import { GetFoodByIdUseCase } from '../domain/usecases/food/GetFoodByIdUseCase';
import { CreateCustomFoodUseCase } from '../domain/usecases/food/CreateCustomFoodUseCase';
import { SaveMealLogUseCase } from '../domain/usecases/meal/SaveMealLogUseCase';
import { GetMealLogsByDateUseCase } from '../domain/usecases/meal/GetMealLogsByDateUseCase';
import { DeleteMealLogUseCase } from '../domain/usecases/meal/DeleteMealLogUseCase';
import { GetDailySummaryUseCase } from '../domain/usecases/summary/GetDailySummaryUseCase';
import { GetWeeklyReportUseCase } from '../domain/usecases/report/GetWeeklyReportUseCase';
import { GetNutritionReportUseCase } from '../domain/usecases/report/GetNutritionReportUseCase';
import { RecognizeDishUseCase } from '../domain/usecases/recognition/RecognizeDishUseCase';
import { GetFoodRecommendationsUseCase } from '../domain/usecases/recognition/GetFoodRecommendationsUseCase';
import { AnalyzeIngredientsUseCase } from '../domain/usecases/recognition/AnalyzeIngredientsUseCase';
import { SuggestRecipesFromIngredientsUseCase } from '../domain/usecases/recognition/SuggestRecipesFromIngredientsUseCase';
import { GetDailyGoalsUseCase } from '../domain/usecases/goals/GetDailyGoalsUseCase';
import { UpdateDailyGoalsUseCase } from '../domain/usecases/goals/UpdateDailyGoalsUseCase';
import { SignUpUseCase } from '../domain/usecases/auth/SignUpUseCase';
import { SignInUseCase } from '../domain/usecases/auth/SignInUseCase';
import { SignOutUseCase } from '../domain/usecases/auth/SignOutUseCase';
import { ResetPasswordUseCase } from '../domain/usecases/auth/ResetPasswordUseCase';
import { MigrateGuestDataUseCase } from '../domain/usecases/auth/MigrateGuestDataUseCase';
import { GetCurrentSessionUseCase } from '../domain/usecases/auth/GetCurrentSessionUseCase';
import { GetProfileUseCase } from '../domain/usecases/profile/GetProfileUseCase';
import { UpdateProfileUseCase } from '../domain/usecases/profile/UpdateProfileUseCase';
import { SyncPendingMealLogsUseCase } from '../domain/usecases/sync/SyncPendingMealLogsUseCase';
import { GetPendingSyncCountUseCase } from '../domain/usecases/sync/GetPendingSyncCountUseCase';
import { PullRemoteChangesUseCase } from '../domain/usecases/sync/PullRemoteChangesUseCase';
import { GetDailyWaterUseCase } from '../domain/usecases/water/GetDailyWaterUseCase';
import { LogWaterUseCase } from '../domain/usecases/water/LogWaterUseCase';
import { ResetDailyWaterUseCase } from '../domain/usecases/water/ResetDailyWaterUseCase';

// 1. DataSources & Infrastructure
export const foodLocalDataSource = new FoodLocalDataSource();
export const mealLogLocalDataSource = new MealLogLocalDataSource();
export const goalLocalDataSource = new GoalLocalDataSource();
export const syncMetaLocalDataSource = new SyncMetaLocalDataSource();
export const waterLocalDataSource = new WaterLocalDataSource();
const profileLocalDataSource = new ProfileLocalDataSource();

export const mealLogRemoteDataSource = new MealLogRemoteDataSource();
export const authRemoteDataSource = new AuthRemoteDataSource();
export const profileRemoteDataSource = new ProfileRemoteDataSource();
const goalRemoteDataSource = new GoalRemoteDataSource();
const waterRemoteDataSource = new WaterRemoteDataSource();

export const networkInfo = new NetworkInfo();
export const imagePreprocessor = new ImagePreprocessor();
export const geminiVisionEngine = new GeminiVisionEngine(imagePreprocessor);
export const tfliteEngine = new TFLiteEngine(imagePreprocessor);
export const ingredientClassifierEngine = new IngredientClassifierEngine(imagePreprocessor);
export const recognitionStrategy = new RecognitionStrategy(
  geminiVisionEngine,
  tfliteEngine,
  networkInfo
);
export const geminiVisionDataSource = new GeminiVisionDataSource({
  resolveUriToBase64: (uri) => imagePreprocessor.toCompressedBase64ForCloud(uri),
});
export const localIngredientVisionDataSource = new LocalIngredientVisionDataSource(
  ingredientClassifierEngine,
  tfliteEngine,
  foodLocalDataSource
);

// 2. Repositories
export const foodRepository = new FoodRepositoryImpl(foodLocalDataSource);
export const mealLogRepository = new MealLogRepositoryImpl(mealLogLocalDataSource);
export const goalRepository = new GoalRepositoryImpl(goalLocalDataSource);
export const waterRepository = new WaterRepositoryImpl(waterLocalDataSource);
export const authRepository = new AuthRepositoryImpl(authRemoteDataSource);
export const profileRepository = new ProfileRepositoryImpl(profileLocalDataSource, profileRemoteDataSource);
export const syncRepository = new SyncRepositoryImpl(
  mealLogLocalDataSource,
  mealLogRemoteDataSource,
  syncMetaLocalDataSource,
  profileLocalDataSource,
  profileRemoteDataSource,
  goalLocalDataSource,
  goalRemoteDataSource,
  waterLocalDataSource,
  waterRemoteDataSource,
);
export const foodRecognitionRepository = new FoodRecognitionRepositoryImpl(
  recognitionStrategy,
  foodLocalDataSource
);
export const ingredientAnalysisRepository = new IngredientAnalysisRepositoryImpl(
  geminiVisionDataSource,
  localIngredientVisionDataSource,
  networkInfo
);

// 3. Use Cases
export const getAllFoodsUseCase = new GetAllFoodsUseCase(foodRepository);
export const searchFoodsUseCase = new SearchFoodsUseCase(foodRepository);
export const getFoodByIdUseCase = new GetFoodByIdUseCase(foodRepository);
export const createCustomFoodUseCase = new CreateCustomFoodUseCase(foodRepository);

export const saveMealLogUseCase = new SaveMealLogUseCase(mealLogRepository);
export const getMealLogsByDateUseCase = new GetMealLogsByDateUseCase(mealLogRepository);
export const deleteMealLogUseCase = new DeleteMealLogUseCase(mealLogRepository);

export const getDailySummaryUseCase = new GetDailySummaryUseCase(mealLogRepository, goalRepository);
export const getWeeklyReportUseCase = new GetWeeklyReportUseCase(mealLogRepository);
export const getNutritionReportUseCase = new GetNutritionReportUseCase(mealLogRepository);
export const recognizeDishUseCase = new RecognizeDishUseCase(foodRecognitionRepository);
export const getFoodRecommendationsUseCase = new GetFoodRecommendationsUseCase(
  new FoodRecommendationRepositoryImpl(foodRepository, new FoodRecommenderEngine()),
);
export const analyzeIngredientsUseCase = new AnalyzeIngredientsUseCase(
  ingredientAnalysisRepository
);
export const suggestRecipesFromIngredientsUseCase =
  new SuggestRecipesFromIngredientsUseCase(ingredientAnalysisRepository);

export const getDailyGoalsUseCase = new GetDailyGoalsUseCase(goalRepository);
export const updateDailyGoalsUseCase = new UpdateDailyGoalsUseCase(goalRepository);

export const signUpUseCase = new SignUpUseCase(authRepository);
export const signInUseCase = new SignInUseCase(authRepository);
export const signOutUseCase = new SignOutUseCase(authRepository);
export const resetPasswordUseCase = new ResetPasswordUseCase(authRepository);
export const migrateGuestDataUseCase = new MigrateGuestDataUseCase(mealLogRepository, profileRepository);
export const getCurrentSessionUseCase = new GetCurrentSessionUseCase(authRepository);
export const getProfileUseCase = new GetProfileUseCase(profileRepository);
export const updateProfileUseCase = new UpdateProfileUseCase(profileRepository);

export const syncPendingMealLogsUseCase = new SyncPendingMealLogsUseCase(
  mealLogRepository,
  syncRepository,
  networkInfo
);
export const getPendingSyncCountUseCase = new GetPendingSyncCountUseCase(syncRepository);
export const pullRemoteChangesUseCase = new PullRemoteChangesUseCase(syncRepository, networkInfo);

export const getDailyWaterUseCase = new GetDailyWaterUseCase(waterRepository);
export const logWaterUseCase = new LogWaterUseCase(waterRepository);
export const resetDailyWaterUseCase = new ResetDailyWaterUseCase(waterRepository);
