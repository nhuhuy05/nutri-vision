import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { compileTestSources } from './lib/compile-test-sources.mjs';

const require = createRequire(import.meta.url);
const { directory: outDir, dispose } = compileTestSources([
  'data/datasources/ai/GeminiVisionDataSource.ts',
  'data/datasources/local/db/offlineRecipes.ts',
  'data/datasources/ai/LocalIngredientVisionDataSource.ts',
  'data/repositories/IngredientAnalysisRepositoryImpl.ts',
  'domain/usecases/recognition/AnalyzeIngredientsUseCase.ts',
  'domain/usecases/recognition/SuggestRecipesFromIngredientsUseCase.ts',
]);

const {
  GeminiVisionDataSource,
  calculateTotalNutrition,
  scaleIngredientNutrition,
  parseIngredientAnalysisJson,
} = require(path.join(outDir, 'data/datasources/ai/GeminiVisionDataSource.js'));

const { LocalIngredientVisionDataSource } = require(
  path.join(outDir, 'data/datasources/ai/LocalIngredientVisionDataSource.js')
);

const { IngredientAnalysisRepositoryImpl } = require(
  path.join(outDir, 'data/repositories/IngredientAnalysisRepositoryImpl.js')
);

const { AnalyzeIngredientsUseCase } = require(
  path.join(outDir, 'domain/usecases/recognition/AnalyzeIngredientsUseCase.js')
);

const { SuggestRecipesFromIngredientsUseCase } = require(
  path.join(
    outDir,
    'domain/usecases/recognition/SuggestRecipesFromIngredientsUseCase.js'
  )
);

test.after(dispose);

test('parseIngredientAnalysisJson parses markdown-fenced JSON and recomputes totals', () => {
  const raw = `\`\`\`json
  {
    "dishName": "Cơm ức gà",
    "inputType": "cooked_dish",
    "summary": "Bữa ăn giàu đạm.",
    "ingredients": [
      {
        "name": "Ức gà",
        "estimatedGrams": 150,
        "calories": 248,
        "protein": 46.5,
        "carbs": 0,
        "fat": 5.4,
        "confidence": 95,
        "category": "protein"
      },
      {
        "name": "Cơm trắng",
        "estimatedGrams": 150,
        "calories": 195,
        "protein": 4.0,
        "carbs": 42.3,
        "fat": 0.4,
        "confidence": 0.89,
        "category": "carb"
      }
    ],
    "suggestedRecipes": [
      {
        "name": "Cơm gà xé phay",
        "description": "Món dễ ăn, ít dầu mỡ",
        "matchedIngredients": ["Ức gà", "Cơm trắng"],
        "missingIngredients": ["Hành tây", "Rau răm"],
        "estimatedCalories": 450,
        "protein": 48,
        "carbs": 44,
        "fat": 7,
        "cookingTimeMinutes": 15,
        "difficulty": "easy",
        "steps": ["Xé nhỏ ức gà", "Trộn cùng hành tây và gia vị"]
      }
    ]
  }
  \`\`\``;

  const result = parseIngredientAnalysisJson(raw, 'gemini');
  assert.equal(result.dishName, 'Cơm ức gà');
  assert.equal(result.inputType, 'cooked_dish');
  assert.equal(result.ingredients.length, 2);
  assert.equal(result.ingredients[0].confidence, 0.95);
  assert.equal(result.totalCalories, 443);
  assert.equal(result.totalProtein, 50.5);
  assert.equal(result.totalCarbs, 42.3);
  assert.equal(result.totalFat, 5.8);
  assert.equal(result.suggestedRecipes.length, 1);
  assert.equal(result.source, 'gemini');
});

test('scaleIngredientNutrition scales macros proportionally and clamps minimum 5g', () => {
  const base = {
    id: 'ing_1',
    name: 'Ức gà',
    estimatedGrams: 100,
    calories: 165,
    protein: 31,
    carbs: 0,
    fat: 3.6,
    confidence: 0.9,
    category: 'protein',
  };

  const doubled = scaleIngredientNutrition(base, 200);
  assert.equal(doubled.estimatedGrams, 200);
  assert.equal(doubled.calories, 330);
  assert.equal(doubled.protein, 62);
  assert.equal(doubled.fat, 7.2);

  const clamped = scaleIngredientNutrition(base, -20);
  assert.equal(clamped.estimatedGrams, 5);

  const totals = calculateTotalNutrition([base, doubled]);
  assert.equal(totals.totalCalories, 495);
});

test('GeminiVisionDataSource falls back to demo mode when unconfigured', async () => {
  const ds = new GeminiVisionDataSource({ apiKey: '', edgeFunctionUrl: '' });
  assert.equal(ds.isConfigured(), false);

  const res = await ds.analyzeImage({
    imageBase64: 'ZmFrZV9pbWFnZQ==',
    dailyCalorieRemaining: 650,
  });

  assert.equal(res.source, 'demo_fallback');
  assert.ok(res.ingredients.length >= 3);
  assert.ok(res.totalCalories > 0);
  assert.ok(res.suggestedRecipes.length >= 2);
});

test('GeminiVisionDataSource sends structured request to Gemini API and parses response', async () => {
  let capturedUrl = '';
  let capturedBody = null;

  const mockFetch = async (url, init) => {
    capturedUrl = String(url);
    capturedBody = JSON.parse(String(init?.body || '{}'));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    dishName: 'Nguyên liệu trứng cà chua',
                    inputType: 'raw_ingredients',
                    summary: '2 nguyên liệu cơ bản',
                    ingredients: [
                      {
                        name: 'Trứng gà',
                        estimatedGrams: 100,
                        calories: 143,
                        protein: 12.6,
                        carbs: 0.7,
                        fat: 9.5,
                        confidence: 0.96,
                        category: 'protein',
                      },
                      {
                        name: 'Cà chua',
                        estimatedGrams: 120,
                        calories: 22,
                        protein: 1.1,
                        carbs: 4.7,
                        fat: 0.2,
                        confidence: 0.93,
                        category: 'vegetable',
                      },
                    ],
                    suggestedRecipes: [
                      {
                        name: 'Trứng sốt cà chua',
                        description: 'Món cơm nhà nhanh gọn 10 phút',
                        matchedIngredients: ['Trứng gà', 'Cà chua'],
                        missingIngredients: ['Hành lá', 'Nước mắm'],
                        estimatedCalories: 230,
                        protein: 14,
                        carbs: 8,
                        fat: 15,
                        cookingTimeMinutes: 10,
                        difficulty: 'easy',
                        steps: ['Xào cà chua mềm', 'Đánh trứng đổ vào đảo đều'],
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
    };
  };

  const ds = new GeminiVisionDataSource({
    apiKey: 'test-key-123',
    model: 'gemini-2.5-flash',
    fetchImpl: mockFetch,
  });

  const repo = new IngredientAnalysisRepositoryImpl(ds);
  const analyzeUseCase = new AnalyzeIngredientsUseCase(repo);

  const result = await analyzeUseCase.execute({
    imageBase64: 'data:image/jpeg;base64,AAAA',
    mimeType: 'image/jpeg',
    dailyCalorieRemaining: 500,
  });

  assert.equal(result.success, true);
  assert.ok(capturedUrl.includes('gemini-2.5-flash:generateContent?key=test-key-123'));
  assert.equal(
    capturedBody.contents[0].parts[1].inline_data.data,
    'AAAA'
  );
  assert.equal(
    capturedBody.generationConfig.responseMimeType,
    'application/json'
  );
  assert.equal(result.data.source, 'gemini');
  assert.equal(result.data.totalCalories, 165);
  assert.equal(result.data.suggestedRecipes[0].name, 'Trứng sốt cà chua');
});

test('GeminiVisionDataSource sends multiple images and falls back on 503 high demand', async () => {
  const calledUrls = [];
  let capturedPartsCount = 0;

  const mockFetch = async (url, init) => {
    const urlStr = String(url);
    calledUrls.push(urlStr);
    const body = JSON.parse(String(init?.body || '{}'));
    capturedPartsCount = body.contents[0].parts.length;

    if (urlStr.includes('/gemini-2.5-flash:')) {
      return {
        ok: false,
        status: 503,
        json: async () => ({
          error: {
            message:
              'This model is currently experiencing high demand. Spikes in demand are usually temporary.',
          },
        }),
      };
    }

    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    dishName: 'Rau củ tổng hợp',
                    inputType: 'raw_ingredients',
                    summary: 'Tổng hợp từ 2 ảnh',
                    ingredients: [
                      {
                        name: 'Bông cải xanh',
                        estimatedGrams: 130,
                        calories: 44,
                        protein: 3.6,
                        carbs: 8.6,
                        fat: 0.5,
                        confidence: 0.94,
                        category: 'vegetable',
                      },
                    ],
                    suggestedRecipes: [
                      {
                        name: 'Bông cải xanh xào tỏi',
                        description: 'Giòn ngọt thanh đạm',
                        matchedIngredients: ['Bông cải xanh'],
                        missingIngredients: ['Tỏi'],
                        estimatedCalories: 120,
                        protein: 4,
                        carbs: 10,
                        fat: 6,
                        cookingTimeMinutes: 10,
                        difficulty: 'easy',
                        steps: ['Chần sơ bông cải', 'Xào lửa lớn với tỏi'],
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
    };
  };

  const ds = new GeminiVisionDataSource({
    apiKey: 'test-key-123',
    model: 'gemini-2.5-flash',
    fetchImpl: mockFetch,
  });

  const repo = new IngredientAnalysisRepositoryImpl(ds);
  const analyzeUseCase = new AnalyzeIngredientsUseCase(repo);

  const res = await analyzeUseCase.execute({
    images: [
      { base64: 'IMG_ONE', mimeType: 'image/jpeg' },
      { base64: 'IMG_TWO', mimeType: 'image/png' },
    ],
  });

  assert.equal(res.success, true);
  // 1 text prompt + 2 inline_data images = 3 parts
  assert.equal(capturedPartsCount, 3);
  assert.equal(calledUrls.length, 2);
  assert.ok(calledUrls[0].includes('gemini-2.5-flash:generateContent'));
  assert.ok(calledUrls[1].includes('gemini-2.5-flash-lite:generateContent'));
});

test('Offline multi-image automatically routes to LocalIngredientVisionDataSource and suggests recipes', async () => {
  let cloudCalled = false;
  const cloudDs = new GeminiVisionDataSource({
    apiKey: 'test-key-123',
    fetchImpl: async () => {
      cloudCalled = true;
      throw new Error('Should not call cloud when offline');
    },
  });

  const fakeIngredientClassifier = {
    classify: async (uri) => {
      if (uri.includes('broccoli')) {
        return [{ id: 'broccoli', name: 'Bông cải xanh', confidence: 0.98 }];
      }
      if (uri.includes('tomato')) {
        return [{ id: 'tomato', name: 'Cà chua', confidence: 0.96 }];
      }
      return [];
    },
  };

  const localDs = new LocalIngredientVisionDataSource(fakeIngredientClassifier);
  const offlineNetwork = { isConnected: async () => false };

  const repo = new IngredientAnalysisRepositoryImpl(
    cloudDs,
    localDs,
    offlineNetwork
  );
  const analyzeUseCase = new AnalyzeIngredientsUseCase(repo);
  const suggestUseCase = new SuggestRecipesFromIngredientsUseCase(repo);

  const result = await analyzeUseCase.execute({
    images: [
      { uri: 'file:///tmp/broccoli_1.jpg' },
      { uri: 'file:///tmp/tomato_1.jpg' },
      { uri: 'file:///tmp/tomato_2.jpg' },
    ],
    dailyCalorieRemaining: 500,
  });

  assert.equal(cloudCalled, false);
  assert.equal(result.success, true);
  assert.equal(result.data.source, 'local_tflite');
  // 2 distinct ingredients (tomato_1 + tomato_2 merged)
  assert.equal(result.data.ingredients.length, 2);
  const tomato = result.data.ingredients.find((i) => i.name === 'Cà chua');
  assert.equal(tomato.estimatedGrams, 240);
  assert.equal(result.data.suggestedRecipes.length, 3);

  const rotated = await suggestUseCase.execute({
    ingredients: result.data.ingredients,
    dailyCalorieRemaining: 500,
  });
  assert.equal(rotated.success, true);
  assert.equal(rotated.data.length, 3);
  assert.notEqual(rotated.data[0].id, result.data.suggestedRecipes[0].id);
});

test('UseCases validate empty inputs and repository handles API errors cleanly', async () => {
  const failingFetch = async () => ({
    ok: false,
    status: 429,
    json: async () => ({ error: { message: 'Quota exceeded' } }),
  });

  const ds = new GeminiVisionDataSource({
    apiKey: 'test-key-123',
    fetchImpl: failingFetch,
  });
  const repo = new IngredientAnalysisRepositoryImpl(ds);
  const analyzeUseCase = new AnalyzeIngredientsUseCase(repo);
  const recipeUseCase = new SuggestRecipesFromIngredientsUseCase(repo);

  const emptyImg = await analyzeUseCase.execute({ imageBase64: '   ' });
  assert.equal(emptyImg.success, false);
  assert.match(emptyImg.error.message, /không hợp lệ/i);

  const emptyIngs = await recipeUseCase.execute({ ingredients: [] });
  assert.equal(emptyIngs.success, false);
  assert.match(emptyIngs.error.message, /ít nhất 1 nguyên liệu/i);

  const apiErr = await analyzeUseCase.execute({ imageBase64: 'AAAA' });
  assert.equal(apiErr.success, false);
  assert.match(apiErr.error.message, /Quota exceeded/i);
});
