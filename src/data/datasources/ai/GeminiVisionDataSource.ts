import {
  AnalyzeIngredientsInput,
  DetectedIngredient,
  FoodImageInputType,
  IngredientAnalysisResult,
  IngredientCategory,
  RecipeDifficulty,
  RecipeSuggestion,
  SuggestRecipesInput,
  VisionImageItem,
} from '../../../domain/entities/IngredientAnalysis';

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const FALLBACK_GEMINI_MODELS = ['gemini-2.5-flash-lite', 'gemini-3.1-flash-lite'];
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

function isTransientOverloadError(status: number, message: string): boolean {
  if (status === 503 || status === 500 || status === 502 || status === 504) {
    return true;
  }
  return /high demand|overloaded|unavailable|temporarily/i.test(message);
}

const VALID_CATEGORIES: IngredientCategory[] = [
  'protein',
  'carb',
  'vegetable',
  'fat',
  'seasoning',
  'other',
];

const VALID_INPUT_TYPES: FoodImageInputType[] = [
  'cooked_dish',
  'raw_ingredients',
  'mixed',
];

const VALID_DIFFICULTIES: RecipeDifficulty[] = ['easy', 'medium', 'hard'];

const INGREDIENT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING' },
    estimatedGrams: { type: 'NUMBER' },
    calories: { type: 'NUMBER' },
    protein: { type: 'NUMBER' },
    carbs: { type: 'NUMBER' },
    fat: { type: 'NUMBER' },
    confidence: { type: 'NUMBER' },
    category: {
      type: 'STRING',
      enum: VALID_CATEGORIES,
    },
  },
  required: [
    'name',
    'estimatedGrams',
    'calories',
    'protein',
    'carbs',
    'fat',
    'confidence',
    'category',
  ],
};

const RECIPE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING' },
    description: { type: 'STRING' },
    matchedIngredients: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    missingIngredients: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    estimatedCalories: { type: 'NUMBER' },
    protein: { type: 'NUMBER' },
    carbs: { type: 'NUMBER' },
    fat: { type: 'NUMBER' },
    cookingTimeMinutes: { type: 'NUMBER' },
    difficulty: {
      type: 'STRING',
      enum: VALID_DIFFICULTIES,
    },
    steps: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
  },
  required: [
    'name',
    'description',
    'matchedIngredients',
    'missingIngredients',
    'estimatedCalories',
    'protein',
    'carbs',
    'fat',
    'cookingTimeMinutes',
    'difficulty',
    'steps',
  ],
};

const ANALYSIS_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    dishName: { type: 'STRING' },
    inputType: {
      type: 'STRING',
      enum: VALID_INPUT_TYPES,
    },
    summary: { type: 'STRING' },
    ingredients: {
      type: 'ARRAY',
      items: INGREDIENT_SCHEMA,
    },
    suggestedRecipes: {
      type: 'ARRAY',
      items: RECIPE_SCHEMA,
    },
  },
  required: ['inputType', 'summary', 'ingredients', 'suggestedRecipes'],
};

const RECIPES_ONLY_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    suggestedRecipes: {
      type: 'ARRAY',
      items: RECIPE_SCHEMA,
    },
  },
  required: ['suggestedRecipes'],
};

const QUICK_DISH_CANDIDATE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    matchedFoodId: { type: 'STRING' },
    name: { type: 'STRING' },
    category: { type: 'STRING' },
    calories: { type: 'NUMBER' },
    protein: { type: 'NUMBER' },
    carbs: { type: 'NUMBER' },
    fat: { type: 'NUMBER' },
    servingUnit: { type: 'STRING' },
    servingWeightGrams: { type: 'NUMBER' },
    confidence: { type: 'NUMBER' },
  },
  required: [
    'name',
    'category',
    'calories',
    'protein',
    'carbs',
    'fat',
    'servingUnit',
    'servingWeightGrams',
    'confidence',
  ],
};

const QUICK_DISH_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    candidates: {
      type: 'ARRAY',
      items: QUICK_DISH_CANDIDATE_SCHEMA,
    },
  },
  required: ['candidates'],
};

export interface QuickDishCandidate {
  matchedFoodId?: string;
  name: string;
  category: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  servingUnit: string;
  servingWeightGrams: number;
  confidence: number;
}

interface RawIngredient {
  name?: unknown;
  estimatedGrams?: unknown;
  calories?: unknown;
  protein?: unknown;
  carbs?: unknown;
  fat?: unknown;
  confidence?: unknown;
  category?: unknown;
}

interface RawRecipe {
  name?: unknown;
  description?: unknown;
  matchedIngredients?: unknown;
  missingIngredients?: unknown;
  estimatedCalories?: unknown;
  protein?: unknown;
  carbs?: unknown;
  fat?: unknown;
  cookingTimeMinutes?: unknown;
  difficulty?: unknown;
  steps?: unknown;
}

interface GeminiGenerateContentResponse {
  candidates?: {
    content?: {
      parts?: { text?: string }[];
    };
  }[];
  error?: {
    message?: string;
    code?: number;
  };
}

function toSafeNumber(val: unknown, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n) || n < 0) {
    return fallback;
  }
  return n;
}

function roundOneDecimal(val: number): number {
  return Math.round(val * 10) / 10;
}

function toStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0);
}

export function calculateTotalNutrition(ingredients: DetectedIngredient[]) {
  const totalCalories = Math.round(
    ingredients.reduce((sum, item) => sum + item.calories, 0)
  );
  const totalProtein = roundOneDecimal(
    ingredients.reduce((sum, item) => sum + item.protein, 0)
  );
  const totalCarbs = roundOneDecimal(
    ingredients.reduce((sum, item) => sum + item.carbs, 0)
  );
  const totalFat = roundOneDecimal(
    ingredients.reduce((sum, item) => sum + item.fat, 0)
  );
  return { totalCalories, totalProtein, totalCarbs, totalFat };
}

export function scaleIngredientNutrition(
  ingredient: DetectedIngredient,
  newGrams: number
): DetectedIngredient {
  const safeNewGrams = Math.max(5, Math.round(newGrams));
  if (ingredient.estimatedGrams <= 0) {
    return { ...ingredient, estimatedGrams: safeNewGrams };
  }
  const ratio = safeNewGrams / ingredient.estimatedGrams;
  return {
    ...ingredient,
    estimatedGrams: safeNewGrams,
    calories: Math.round(ingredient.calories * ratio),
    protein: roundOneDecimal(ingredient.protein * ratio),
    carbs: roundOneDecimal(ingredient.carbs * ratio),
    fat: roundOneDecimal(ingredient.fat * ratio),
  };
}

function sanitizeIngredient(raw: RawIngredient, index: number): DetectedIngredient | null {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) return null;

  const rawCategory = typeof raw.category === 'string' ? raw.category : 'other';
  const category: IngredientCategory = VALID_CATEGORIES.includes(
    rawCategory as IngredientCategory
  )
    ? (rawCategory as IngredientCategory)
    : 'other';

  const rawConfidence = toSafeNumber(raw.confidence, 0.8);
  const confidence = Math.min(1, rawConfidence > 1 ? rawConfidence / 100 : rawConfidence);

  return {
    id: `ing_${index + 1}_${name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'item'}`,
    name,
    estimatedGrams: Math.max(1, Math.round(toSafeNumber(raw.estimatedGrams, 50))),
    calories: Math.round(toSafeNumber(raw.calories, 0)),
    protein: roundOneDecimal(toSafeNumber(raw.protein, 0)),
    carbs: roundOneDecimal(toSafeNumber(raw.carbs, 0)),
    fat: roundOneDecimal(toSafeNumber(raw.fat, 0)),
    confidence: roundOneDecimal(confidence * 100) / 100,
    category,
  };
}

function sanitizeRecipe(raw: RawRecipe, index: number): RecipeSuggestion | null {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) return null;

  const rawDifficulty = typeof raw.difficulty === 'string' ? raw.difficulty : 'easy';
  const difficulty: RecipeDifficulty = VALID_DIFFICULTIES.includes(
    rawDifficulty as RecipeDifficulty
  )
    ? (rawDifficulty as RecipeDifficulty)
    : 'easy';

  return {
    id: `recipe_${index + 1}`,
    name,
    description:
      typeof raw.description === 'string' && raw.description.trim().length > 0
        ? raw.description.trim()
        : 'Món ăn gợi ý từ nguyên liệu bạn có.',
    matchedIngredients: toStringArray(raw.matchedIngredients),
    missingIngredients: toStringArray(raw.missingIngredients),
    estimatedCalories: Math.round(toSafeNumber(raw.estimatedCalories, 300)),
    protein: roundOneDecimal(toSafeNumber(raw.protein, 0)),
    carbs: roundOneDecimal(toSafeNumber(raw.carbs, 0)),
    fat: roundOneDecimal(toSafeNumber(raw.fat, 0)),
    cookingTimeMinutes: Math.max(5, Math.round(toSafeNumber(raw.cookingTimeMinutes, 20))),
    difficulty,
    steps: toStringArray(raw.steps),
  };
}

function stripMarkdownCodeFence(rawText: string): string {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

export function parseIngredientAnalysisJson(
  rawText: string,
  source: 'gemini' | 'demo_fallback' = 'gemini'
): IngredientAnalysisResult {
  const parsed = JSON.parse(stripMarkdownCodeFence(rawText)) as {
    dishName?: unknown;
    inputType?: unknown;
    summary?: unknown;
    ingredients?: RawIngredient[];
    suggestedRecipes?: RawRecipe[];
  };

  const ingredients = Array.isArray(parsed.ingredients)
    ? parsed.ingredients
        .map((item, idx) => sanitizeIngredient(item, idx))
        .filter((item): item is DetectedIngredient => item !== null)
    : [];

  const suggestedRecipes = Array.isArray(parsed.suggestedRecipes)
    ? parsed.suggestedRecipes
        .map((item, idx) => sanitizeRecipe(item, idx))
        .filter((item): item is RecipeSuggestion => item !== null)
    : [];

  const rawInputType = typeof parsed.inputType === 'string' ? parsed.inputType : 'mixed';
  const inputType: FoodImageInputType = VALID_INPUT_TYPES.includes(
    rawInputType as FoodImageInputType
  )
    ? (rawInputType as FoodImageInputType)
    : 'mixed';

  const totals = calculateTotalNutrition(ingredients);

  return {
    dishName:
      typeof parsed.dishName === 'string' && parsed.dishName.trim().length > 0
        ? parsed.dishName.trim()
        : undefined,
    inputType,
    summary:
      typeof parsed.summary === 'string' && parsed.summary.trim().length > 0
        ? parsed.summary.trim()
        : `Phát hiện ${ingredients.length} nguyên liệu với tổng khoảng ${totals.totalCalories} kcal.`,
    ingredients,
    ...totals,
    suggestedRecipes,
    source,
  };
}

export function parseRecipeSuggestionsJson(rawText: string): RecipeSuggestion[] {
  const parsed = JSON.parse(stripMarkdownCodeFence(rawText)) as {
    suggestedRecipes?: RawRecipe[];
  };

  if (!Array.isArray(parsed.suggestedRecipes)) {
    return [];
  }

  return parsed.suggestedRecipes
    .map((item, idx) => sanitizeRecipe(item, idx))
    .filter((item): item is RecipeSuggestion => item !== null);
}

export function parseQuickDishCandidatesJson(rawText: string): QuickDishCandidate[] {
  const parsed = JSON.parse(stripMarkdownCodeFence(rawText)) as {
    candidates?: Record<string, unknown>[];
  };

  if (!Array.isArray(parsed.candidates)) {
    return [];
  }

  return parsed.candidates
    .map((raw): QuickDishCandidate | null => {
      const name = typeof raw.name === 'string' ? raw.name.trim() : '';
      if (!name) return null;

      const rawConf = toSafeNumber(raw.confidence, 0.75);
      const confidence = Math.min(1, rawConf > 1 ? rawConf / 100 : rawConf);
      const matchedFoodId =
        typeof raw.matchedFoodId === 'string' && raw.matchedFoodId.trim().length > 0
          ? raw.matchedFoodId.trim()
          : undefined;

      return {
        matchedFoodId,
        name,
        category:
          typeof raw.category === 'string' && raw.category.trim().length > 0
            ? raw.category.trim()
            : 'Món chính',
        calories: Math.round(toSafeNumber(raw.calories, 350)),
        protein: roundOneDecimal(toSafeNumber(raw.protein, 15)),
        carbs: roundOneDecimal(toSafeNumber(raw.carbs, 40)),
        fat: roundOneDecimal(toSafeNumber(raw.fat, 12)),
        servingUnit:
          typeof raw.servingUnit === 'string' && raw.servingUnit.trim().length > 0
            ? raw.servingUnit.trim()
            : '1 suất',
        servingWeightGrams: Math.max(
          20,
          Math.round(toSafeNumber(raw.servingWeightGrams, 350))
        ),
        confidence: roundOneDecimal(confidence * 100) / 100,
      };
    })
    .filter((item): item is QuickDishCandidate => item !== null)
    .sort((a, b) => b.confidence - a.confidence);
}

export interface GeminiVisionConfig {
  apiKey?: string;
  model?: string;
  edgeFunctionUrl?: string;
  fetchImpl?: typeof fetch;
  resolveUriToBase64?: (
    uri: string
  ) => Promise<{ base64: string; mimeType: string }>;
}

export class GeminiVisionDataSource {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly edgeFunctionUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly resolveUriToBase64?: (
    uri: string
  ) => Promise<{ base64: string; mimeType: string }>;

  constructor(config?: GeminiVisionConfig) {
    this.apiKey = (
      config?.apiKey ??
      process.env.EXPO_PUBLIC_GEMINI_API_KEY ??
      ''
    ).trim();
    this.model = (
      config?.model ??
      process.env.EXPO_PUBLIC_GEMINI_MODEL ??
      DEFAULT_GEMINI_MODEL
    ).trim();
    this.edgeFunctionUrl = (
      config?.edgeFunctionUrl ??
      process.env.EXPO_PUBLIC_VISION_EDGE_URL ??
      ''
    ).trim();
    this.fetchImpl =
      config?.fetchImpl ?? ((url, init) => globalThis.fetch(url, init));
    this.resolveUriToBase64 = config?.resolveUriToBase64;
  }

  isConfigured(): boolean {
    const hasValidKey =
      this.apiKey.length > 0 && !this.apiKey.includes('your-gemini-api-key');
    return hasValidKey || this.edgeFunctionUrl.length > 0;
  }

  private async buildInlineImageParts(
    input: AnalyzeIngredientsInput
  ): Promise<{ inline_data: { mime_type: string; data: string } }[]> {
    const rawItems: VisionImageItem[] =
      input.images && input.images.length > 0
        ? input.images
        : input.imageBase64
          ? [{ base64: input.imageBase64, mimeType: input.mimeType || 'image/jpeg' }]
          : [];

    const parts: { inline_data: { mime_type: string; data: string } }[] = [];
    for (const item of rawItems) {
      let base64 = item.base64?.trim() || '';
      let mimeType = item.mimeType || 'image/jpeg';

      if (!base64 && item.uri) {
        if (item.uri.startsWith('data:image')) {
          const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(item.uri);
          if (match) {
            mimeType = match[1];
            base64 = match[2];
          }
        } else if (this.resolveUriToBase64) {
          const resolved = await this.resolveUriToBase64(item.uri);
          base64 = resolved.base64;
          mimeType = resolved.mimeType || mimeType;
        }
      }

      const cleaned = base64.replace(/^data:[^;]+;base64,/, '').trim();
      if (cleaned.length > 0) {
        parts.push({
          inline_data: {
            mime_type: mimeType,
            data: cleaned,
          },
        });
      }
    }

    if (parts.length === 0) {
      throw new Error('Không đọc được dữ liệu hình ảnh để gửi phân tích.');
    }

    return parts;
  }

  async analyzeImage(input: AnalyzeIngredientsInput): Promise<IngredientAnalysisResult> {
    if (!this.isConfigured()) {
      return this.buildDemoAnalysis(input.dailyCalorieRemaining);
    }

    const imageParts = await this.buildInlineImageParts(input);

    if (this.edgeFunctionUrl) {
      return this.callEdgeFunctionAnalysis({
        ...input,
        imageBase64: imageParts[0].inline_data.data,
        mimeType: imageParts[0].inline_data.mime_type,
        images: imageParts.map((p) => ({
          base64: p.inline_data.data,
          mimeType: p.inline_data.mime_type,
        })),
      });
    }

    const prompt = this.buildImageAnalysisPrompt(
      input.dailyCalorieRemaining,
      imageParts.length
    );

    const body = {
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }, ...imageParts],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: ANALYSIS_RESPONSE_SCHEMA,
      },
    };

    const rawText = await this.callGeminiApi(body);
    return parseIngredientAnalysisJson(rawText, 'gemini');
  }

  async suggestRecipesFromIngredients(
    input: SuggestRecipesInput
  ): Promise<RecipeSuggestion[]> {
    if (!this.isConfigured()) {
      return this.buildDemoRecipes(input.ingredients);
    }

    if (this.edgeFunctionUrl) {
      return this.callEdgeFunctionRecipes(input);
    }

    const prompt = this.buildRecipePrompt(
      input.ingredients,
      input.dailyCalorieRemaining
    );

    const body = {
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        temperature: 0.4,
        responseMimeType: 'application/json',
        responseSchema: RECIPES_ONLY_RESPONSE_SCHEMA,
      },
    };

    const rawText = await this.callGeminiApi(body);
    return parseRecipeSuggestionsJson(rawText);
  }

  async classifyDish(input: {
    imageBase64: string;
    mimeType?: string;
    availableFoods: { id: string; name: string; category: string }[];
  }): Promise<QuickDishCandidate[]> {
    const cleanedBase64 = input.imageBase64.replace(/^data:[^;]+;base64,/, '');
    const foodList = input.availableFoods
      .map((f) => `- id: "${f.id}" | tên: "${f.name}" (${f.category})`)
      .join('\n');

    const prompt = [
      'Bạn là chuyên gia nhận diện món ăn Việt Nam và quốc tế.',
      'Hãy quan sát thật kỹ món ăn trong ảnh và trả về danh sách 3–5 món ứng viên xếp theo độ tin cậy (confidence từ 0 đến 1) giảm dần.',
      'Quy tắc quan trọng:',
      '1. Món đứng ĐẦU TIÊN phải là tên CHÍNH XÁC nhất của món trong ảnh (ví dụ: nếu là cơm đùi gà chiên/xối mỡ thì ghi "Cơm gà xối mỡ" hoặc "Cơm đùi gà chiên", KHÔNG được đoán bừa sang Phở hay món khác).',
      '2. Nếu món ứng viên khớp với một món trong danh sách cơ sở dữ liệu bên dưới, điền đúng `matchedFoodId` tương ứng. Nếu món trong ảnh KHÔNG có trong danh sách dưới đây, để `matchedFoodId` là chuỗi rỗng "" và tự điền chính xác tên tiếng Việt, phân loại, calo, protein, carbs, fat, đơn vị khẩu phần (`servingUnit`) và khối lượng ước tính (`servingWeightGrams`).',
      'Danh sách món có sẵn trong DB:',
      foodList,
      'Trả về đúng JSON theo schema.',
    ].join('\n');

    const body = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: input.mimeType || 'image/jpeg',
                data: cleanedBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.15,
        responseMimeType: 'application/json',
        responseSchema: QUICK_DISH_RESPONSE_SCHEMA,
      },
    };

    const rawText = await this.callGeminiApi(body);
    return parseQuickDishCandidatesJson(rawText);
  }

  private async callGeminiApi(payload: unknown): Promise<string> {
    const candidateModels = Array.from(
      new Set([this.model, ...FALLBACK_GEMINI_MODELS].filter(Boolean))
    );

    let lastError: Error | null = null;

    for (let idx = 0; idx < candidateModels.length; idx++) {
      const targetModel = candidateModels[idx];
      const url = `${GEMINI_API_BASE}/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;

      const response = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as GeminiGenerateContentResponse;

      if (!response.ok) {
        const apiMsg = data?.error?.message || `HTTP ${response.status}`;
        lastError = new Error(`Gemini Vision API lỗi: ${apiMsg}`);

        if (
          isTransientOverloadError(response.status, apiMsg) &&
          idx < candidateModels.length - 1
        ) {
          await new Promise((resolve) => setTimeout(resolve, 350 * (idx + 1)));
          continue;
        }

        throw lastError;
      }

      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        throw new Error('Gemini Vision API không trả về dữ liệu phân tích.');
      }

      return text;
    }

    throw lastError ?? new Error('Gemini Vision API không khả dụng.');
  }

  private async callEdgeFunctionAnalysis(
    input: AnalyzeIngredientsInput
  ): Promise<IngredientAnalysisResult> {
    const response = await this.fetchImpl(this.edgeFunctionUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'analyze_image',
        ...input,
      }),
    });

    if (!response.ok) {
      throw new Error(`Vision Edge Function lỗi (HTTP ${response.status})`);
    }

    const rawText = await response.text();
    return parseIngredientAnalysisJson(rawText, 'gemini');
  }

  private async callEdgeFunctionRecipes(
    input: SuggestRecipesInput
  ): Promise<RecipeSuggestion[]> {
    const response = await this.fetchImpl(this.edgeFunctionUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'suggest_recipes',
        ...input,
      }),
    });

    if (!response.ok) {
      throw new Error(`Vision Edge Function lỗi (HTTP ${response.status})`);
    }

    const rawText = await response.text();
    return parseRecipeSuggestionsJson(rawText);
  }

  private buildImageAnalysisPrompt(
    dailyCalorieRemaining?: number,
    imageCount: number = 1
  ): string {
    const calorieHint =
      typeof dailyCalorieRemaining === 'number' && dailyCalorieRemaining > 0
        ? `Người dùng còn khoảng ${Math.round(dailyCalorieRemaining)} kcal cho mục tiêu hôm nay — hãy ưu tiên gợi ý món phù hợp mức calo này.`
        : '';

    const multiImageInstruction =
      imageCount > 1
        ? `Người dùng cung cấp ${imageCount} bức ảnh (có thể là nhiều nguyên liệu bếp hoặc nhiều món ăn khác nhau). Hãy quan sát TẤT CẢ ${imageCount} ảnh, gộp các nguyên liệu trùng nhau và tổng hợp đầy đủ mọi thành phần xuất hiện trong các ảnh.`
        : 'Hãy phân tích hình ảnh được cung cấp (có thể là món ăn đã nấu hoặc các nguyên liệu sống/tủ lạnh).';

    return [
      'Bạn là chuyên gia dinh dưỡng và đầu bếp ẩm thực Việt Nam.',
      multiImageInstruction,
      'Yêu cầu bắt buộc (trả lời hoàn toàn bằng tiếng Việt):',
      '1. Xác định inputType: "cooked_dish" (món đã nấu), "raw_ingredients" (nguyên liệu thô), hoặc "mixed".',
      '2. Liệt kê TỪNG nguyên liệu nhận diện được xuyên suốt các ảnh kèm ước lượng tổng khối lượng (gram), lượng calo (kcal), protein (g), carbs (g), fat (g), độ tin cậy (0 đến 1), và phân loại (protein, carb, vegetable, fat, seasoning, other).',
      '3. Từ tập hợp các nguyên liệu đã nhận diện ở trên, gợi ý 3 món ăn ngon, dễ nấu kiểu Việt Nam hoặc healthy kết hợp được nhiều nguyên liệu nhất. Với mỗi món nêu rõ: nguyên liệu đã khớp (matchedIngredients), nguyên liệu cần thêm (missingIngredients), tổng calo/macro ước tính cho 1 khẩu phần, thời gian nấu (phút), độ khó (easy/medium/hard), và 3-5 bước nấu ngắn gọn.',
      calorieHint,
      'Trả về đúng JSON theo schema, không thêm text ngoài JSON.',
    ]
      .filter(Boolean)
      .join('\n');
  }

  private buildRecipePrompt(
    ingredients: DetectedIngredient[],
    dailyCalorieRemaining?: number
  ): string {
    const ingredientLines = ingredients
      .map((i) => `- ${i.name} (~${i.estimatedGrams}g, ${i.calories} kcal)`)
      .join('\n');

    const calorieHint =
      typeof dailyCalorieRemaining === 'number' && dailyCalorieRemaining > 0
        ? `Mục tiêu calo còn lại trong ngày của người dùng: ~${Math.round(dailyCalorieRemaining)} kcal.`
        : '';

    return [
      'Bạn là chuyên gia dinh dưỡng và đầu bếp ẩm thực Việt Nam.',
      'Dựa trên danh sách nguyên liệu sau:',
      ingredientLines,
      calorieHint,
      'Hãy gợi ý 3 món ăn ngon, thực tế, dễ nấu (bằng tiếng Việt). Mỗi món nêu rõ matchedIngredients, missingIngredients, estimatedCalories, protein, carbs, fat, cookingTimeMinutes, difficulty (easy/medium/hard), và 3-5 bước nấu ngắn gọn.',
      'Trả về đúng JSON theo schema.',
    ]
      .filter(Boolean)
      .join('\n');
  }

  private async buildDemoAnalysis(
    dailyCalorieRemaining?: number
  ): Promise<IngredientAnalysisResult> {
    // Simulate realistic network latency
    await new Promise((resolve) => setTimeout(resolve, 650));

    const demoIngredients: DetectedIngredient[] = [
      {
        id: 'ing_1_ucga',
        name: 'Ức gà áp chảo',
        estimatedGrams: 150,
        calories: 248,
        protein: 46.5,
        carbs: 0,
        fat: 5.4,
        confidence: 0.94,
        category: 'protein',
      },
      {
        id: 'ing_2_trungga',
        name: 'Trứng gà',
        estimatedGrams: 100,
        calories: 143,
        protein: 12.6,
        carbs: 0.7,
        fat: 9.5,
        confidence: 0.91,
        category: 'protein',
      },
      {
        id: 'ing_3_bongcai',
        name: 'Bông cải xanh',
        estimatedGrams: 120,
        calories: 41,
        protein: 3.4,
        carbs: 7.9,
        fat: 0.4,
        confidence: 0.92,
        category: 'vegetable',
      },
      {
        id: 'ing_4_cachua',
        name: 'Cà chua bi',
        estimatedGrams: 80,
        calories: 14,
        protein: 0.7,
        carbs: 3.1,
        fat: 0.2,
        confidence: 0.88,
        category: 'vegetable',
      },
      {
        id: 'ing_5_comtrang',
        name: 'Cơm gạo lứt',
        estimatedGrams: 150,
        calories: 167,
        protein: 3.9,
        carbs: 34.5,
        fat: 1.4,
        confidence: 0.86,
        category: 'carb',
      },
    ];

    const totals = calculateTotalNutrition(demoIngredients);
    const calorieNote =
      typeof dailyCalorieRemaining === 'number' && dailyCalorieRemaining > 0
        ? ` (Phù hợp với ~${Math.round(dailyCalorieRemaining)} kcal còn lại hôm nay)`
        : '';

    return {
      dishName: 'Nguyên liệu bữa ăn Eat Clean (Demo)',
      inputType: 'mixed',
      summary: `Phát hiện ${demoIngredients.length} nguyên liệu chính với tổng ~${totals.totalCalories} kcal${calorieNote}.`,
      ingredients: demoIngredients,
      ...totals,
      suggestedRecipes: this.buildDemoRecipes(demoIngredients),
      source: 'demo_fallback',
    };
  }

  private buildDemoRecipes(ingredients: DetectedIngredient[]): RecipeSuggestion[] {
    const names = ingredients.map((i) => i.name);
    const has = (keyword: string) =>
      names.find((n) => n.toLowerCase().includes(keyword));

    const firstThree = names.slice(0, 3);
    const mainMatched = firstThree.length > 0 ? firstThree : ['Nguyên liệu đã chọn'];

    return [
      {
        id: 'recipe_1',
        name: 'Cơm gà áp chảo bông cải sốt tiêu đen',
        description:
          'Món eat clean giàu đạm, ít dầu mỡ, tận dụng trọn bộ nguyên liệu hiện có.',
        matchedIngredients: mainMatched,
        missingIngredients: ['Tỏi băm', 'Tiêu đen', 'Nước tương ít muối'],
        estimatedCalories: 460,
        protein: 48,
        carbs: 42,
        fat: 9,
        cookingTimeMinutes: 20,
        difficulty: 'easy',
        steps: [
          'Ướp ức gà với 1 thìa nước tương, tiêu đen và tỏi băm trong 10 phút.',
          'Chần sơ bông cải xanh 2 phút rồi vớt ra giữ độ giòn.',
          'Áp chảo ức gà mỗi mặt 4–5 phút đến khi chín vàng, thái lát vừa ăn.',
          'Dọn cùng cơm và rau củ, rưới nhẹ sốt tiêu đen.',
        ],
      },
      {
        id: 'recipe_2',
        name: 'Trứng xào cà chua & rau củ thanh đạm',
        description:
          'Nhanh gọn trong 10 phút, cực kỳ bắt cơm và giữ trọn vitamin từ rau củ.',
        matchedIngredients: [
          has('trứng') || mainMatched[0],
          has('cà chua') || mainMatched[Math.min(1, mainMatched.length - 1)],
        ].filter(Boolean),
        missingIngredients: ['Hành lá', 'Dầu ô liu', 'Muối tiêu'],
        estimatedCalories: 285,
        protein: 16,
        carbs: 14,
        fat: 18,
        cookingTimeMinutes: 12,
        difficulty: 'easy',
        steps: [
          'Đánh tan trứng với chút muối tiêu và hành lá thái nhỏ.',
          'Xào cà chua bổ múi cau với 1 thìa dầu ô liu đến khi mềm thơm.',
          'Đổ trứng vào đảo nhẹ tay đến khi chín tới, tắt bếp dùng nóng.',
        ],
      },
      {
        id: 'recipe_3',
        name: 'Salad ức gà trứng luộc sốt mè rang',
        description:
          'Lựa chọn ít tinh bột cho bữa tối nhẹ bụng, nhiều chất xơ và protein.',
        matchedIngredients: mainMatched,
        missingIngredients: ['Xà lách', 'Sốt mè rang'],
        estimatedCalories: 350,
        protein: 38,
        carbs: 15,
        fat: 14,
        cookingTimeMinutes: 15,
        difficulty: 'easy',
        steps: [
          'Luộc trứng 7 phút để lòng đào, cắt đôi; áp chảo hoặc luộc ức gà rồi xé sợi.',
          'Trụng sơ bông cải xanh, bổ đôi cà chua bi và trộn cùng rau xanh.',
          'Xếp gà và trứng lên trên, rưới 1–2 thìa sốt mè rang trước khi thưởng thức.',
        ],
      },
    ];
  }
}
