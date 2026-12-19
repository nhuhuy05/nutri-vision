import {
  DetectedIngredient,
  IngredientCategory,
  RecipeDifficulty,
  RecipeSuggestion,
} from '../../../../domain/entities/IngredientAnalysis';

export interface OfflineIngredientCatalogItem {
  id: string;
  name: string;
  defaultGrams: number;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  category: IngredientCategory;
  aliases: string[];
  isQuickAddChoice?: boolean;
}

export interface OfflineRecipeTemplate {
  id: string;
  name: string;
  description: string;
  coreIngredients: string[];
  pantryExtras: string[];
  estimatedCalories: number;
  protein: number;
  carbs: number;
  fat: number;
  cookingTimeMinutes: number;
  difficulty: RecipeDifficulty;
  steps: string[];
}

export function normalizeViKeyword(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const OFFLINE_INGREDIENT_CATALOG: OfflineIngredientCatalogItem[] = [
  // 12 lớp từ model ingredient_classifier.tflite
  {
    id: 'bean',
    name: 'Đậu que',
    defaultGrams: 120,
    caloriesPer100g: 31,
    proteinPer100g: 1.8,
    carbsPer100g: 7.0,
    fatPer100g: 0.2,
    category: 'vegetable',
    aliases: ['đậu que', 'đậu cô ve', 'dau que', 'dau co ve'],
    isQuickAddChoice: false,
  },
  {
    id: 'eggplant',
    name: 'Cà tím',
    defaultGrams: 150,
    caloriesPer100g: 25,
    proteinPer100g: 1.0,
    carbsPer100g: 5.9,
    fatPer100g: 0.2,
    category: 'vegetable',
    aliases: ['cà tím', 'ca tim'],
    isQuickAddChoice: false,
  },
  {
    id: 'broccoli',
    name: 'Bông cải xanh',
    defaultGrams: 130,
    caloriesPer100g: 34,
    proteinPer100g: 2.8,
    carbsPer100g: 6.6,
    fatPer100g: 0.4,
    category: 'vegetable',
    aliases: ['bông cải xanh', 'súp lơ xanh', 'bong cai xanh', 'sup lo xanh'],
    isQuickAddChoice: true,
  },
  {
    id: 'cabbage',
    name: 'Bắp cải',
    defaultGrams: 140,
    caloriesPer100g: 25,
    proteinPer100g: 1.3,
    carbsPer100g: 5.8,
    fatPer100g: 0.1,
    category: 'vegetable',
    aliases: ['bắp cải', 'cải bắp', 'bap cai'],
    isQuickAddChoice: false,
  },
  {
    id: 'bell-pepper',
    name: 'Ớt chuông',
    defaultGrams: 110,
    caloriesPer100g: 26,
    proteinPer100g: 1.0,
    carbsPer100g: 6.0,
    fatPer100g: 0.3,
    category: 'vegetable',
    aliases: ['ớt chuông', 'ớt ngọt', 'ot chuong'],
    isQuickAddChoice: false,
  },
  {
    id: 'carrot',
    name: 'Cà rốt',
    defaultGrams: 100,
    caloriesPer100g: 41,
    proteinPer100g: 0.9,
    carbsPer100g: 9.6,
    fatPer100g: 0.2,
    category: 'vegetable',
    aliases: ['cà rốt', 'ca rot'],
    isQuickAddChoice: true,
  },
  {
    id: 'cauliflower',
    name: 'Súp lơ trắng',
    defaultGrams: 130,
    caloriesPer100g: 25,
    proteinPer100g: 1.9,
    carbsPer100g: 5.0,
    fatPer100g: 0.3,
    category: 'vegetable',
    aliases: ['súp lơ trắng', 'bông cải trắng', 'sup lo trang'],
    isQuickAddChoice: false,
  },
  {
    id: 'cucumber',
    name: 'Dưa leo',
    defaultGrams: 120,
    caloriesPer100g: 15,
    proteinPer100g: 0.7,
    carbsPer100g: 3.6,
    fatPer100g: 0.1,
    category: 'vegetable',
    aliases: ['dưa leo', 'dưa chuột', 'dua leo', 'dua chuot'],
    isQuickAddChoice: false,
  },
  {
    id: 'potato',
    name: 'Khoai tây',
    defaultGrams: 150,
    caloriesPer100g: 77,
    proteinPer100g: 2.0,
    carbsPer100g: 17.5,
    fatPer100g: 0.1,
    category: 'carb',
    aliases: ['khoai tây', 'khoai tay'],
    isQuickAddChoice: false,
  },
  {
    id: 'pumpkin',
    name: 'Bí đỏ',
    defaultGrams: 150,
    caloriesPer100g: 26,
    proteinPer100g: 1.0,
    carbsPer100g: 6.5,
    fatPer100g: 0.1,
    category: 'vegetable',
    aliases: ['bí đỏ', 'bí ngô', 'bi do', 'bi ngo'],
    isQuickAddChoice: false,
  },
  {
    id: 'radish',
    name: 'Củ cải',
    defaultGrams: 120,
    caloriesPer100g: 18,
    proteinPer100g: 0.6,
    carbsPer100g: 4.1,
    fatPer100g: 0.1,
    category: 'vegetable',
    aliases: ['củ cải', 'củ cải trắng', 'cu cai'],
    isQuickAddChoice: false,
  },
  {
    id: 'tomato',
    name: 'Cà chua',
    defaultGrams: 120,
    caloriesPer100g: 18,
    proteinPer100g: 0.9,
    carbsPer100g: 3.9,
    fatPer100g: 0.2,
    category: 'vegetable',
    aliases: ['cà chua', 'cà chua bi', 'ca chua'],
    isQuickAddChoice: true,
  },

  // Nguyên liệu đạm & tinh bột phổ biến trong bếp Việt (hỗ trợ gợi ý & thêm nhanh 1 chạm)
  {
    id: 'egg',
    name: 'Trứng gà',
    defaultGrams: 100,
    caloriesPer100g: 143,
    proteinPer100g: 12.6,
    carbsPer100g: 0.7,
    fatPer100g: 9.5,
    category: 'protein',
    aliases: ['trứng gà', 'trứng', 'trung ga', 'trung'],
    isQuickAddChoice: true,
  },
  {
    id: 'chicken-breast',
    name: 'Ức gà',
    defaultGrams: 150,
    caloriesPer100g: 165,
    proteinPer100g: 31.0,
    carbsPer100g: 0,
    fatPer100g: 3.6,
    category: 'protein',
    aliases: ['ức gà', 'thịt gà', 'uc ga', 'thit ga'],
    isQuickAddChoice: true,
  },
  {
    id: 'beef',
    name: 'Thịt bò',
    defaultGrams: 120,
    caloriesPer100g: 182,
    proteinPer100g: 26.0,
    carbsPer100g: 0,
    fatPer100g: 8.2,
    category: 'protein',
    aliases: ['thịt bò', 'bò thăn', 'thit bo', 'bo'],
    isQuickAddChoice: true,
  },
  {
    id: 'pork-lean',
    name: 'Thịt heo nạc',
    defaultGrams: 120,
    caloriesPer100g: 145,
    proteinPer100g: 21.0,
    carbsPer100g: 0,
    fatPer100g: 6.2,
    category: 'protein',
    aliases: ['thịt heo', 'thịt lợn', 'thịt bằm', 'sườn non', 'thit heo', 'thit bam'],
    isQuickAddChoice: true,
  },
  {
    id: 'shrimp',
    name: 'Tôm tươi',
    defaultGrams: 120,
    caloriesPer100g: 99,
    proteinPer100g: 24.0,
    carbsPer100g: 0.2,
    fatPer100g: 0.3,
    category: 'protein',
    aliases: ['tôm tươi', 'tôm', 'tom tuoi', 'tom'],
    isQuickAddChoice: true,
  },
  {
    id: 'tofu',
    name: 'Đậu hũ',
    defaultGrams: 150,
    caloriesPer100g: 76,
    proteinPer100g: 8.1,
    carbsPer100g: 1.9,
    fatPer100g: 4.8,
    category: 'protein',
    aliases: ['đậu hũ', 'đậu phụ', 'dau hu', 'dau phu'],
    isQuickAddChoice: true,
  },
  {
    id: 'rice',
    name: 'Cơm trắng',
    defaultGrams: 150,
    caloriesPer100g: 130,
    proteinPer100g: 2.7,
    carbsPer100g: 28.2,
    fatPer100g: 0.3,
    category: 'carb',
    aliases: ['cơm trắng', 'cơm', 'gạo lứt', 'com trang', 'com'],
    isQuickAddChoice: true,
  },
];

export const QUICK_ADD_INGREDIENTS: OfflineIngredientCatalogItem[] =
  OFFLINE_INGREDIENT_CATALOG.filter((item) => item.isQuickAddChoice);

export function buildDetectedIngredientFromCatalog(
  catalogItem: OfflineIngredientCatalogItem,
  confidence: number = 1,
  customGrams?: number
): DetectedIngredient {
  const grams = Math.max(5, Math.round(customGrams ?? catalogItem.defaultGrams));
  const ratio = grams / 100;
  return {
    id: `local_${catalogItem.id}`,
    name: catalogItem.name,
    estimatedGrams: grams,
    calories: Math.max(0, Math.round(catalogItem.caloriesPer100g * ratio)),
    protein: Math.max(0, Math.round(catalogItem.proteinPer100g * ratio * 10) / 10),
    carbs: Math.max(0, Math.round(catalogItem.carbsPer100g * ratio * 10) / 10),
    fat: Math.max(0, Math.round(catalogItem.fatPer100g * ratio * 10) / 10),
    confidence: Number(Math.min(Math.max(confidence, 0), 1).toFixed(2)),
    category: catalogItem.category,
  };
}

export const OFFLINE_VIETNAMESE_RECIPES: OfflineRecipeTemplate[] = [
  {
    id: 'off_rec_1',
    name: 'Trứng bác cà chua cơm nhà',
    description: 'Món quốc dân nhanh gọn 10 phút, giàu đạm và lycopene tốt cho sức khỏe.',
    coreIngredients: ['Cà chua', 'Trứng gà'],
    pantryExtras: ['Hành lá', 'Nước mắm'],
    estimatedCalories: 265,
    protein: 15.2,
    carbs: 9.5,
    fat: 18.0,
    cookingTimeMinutes: 10,
    difficulty: 'easy',
    steps: [
      'Cà chua rửa sạch thái múi cau, trứng gà đánh tan với chút nước mắm.',
      'Phi thơm hành đầu trắng, cho cà chua vào đảo mềm nhuyễn.',
      'Đổ trứng vào đảo nhẹ lửa vừa cho trứng chín mềm, rắc hành lá.',
    ],
  },
  {
    id: 'off_rec_2',
    name: 'Đậu hũ sốt cà chua thanh đạm',
    description: 'Món chay/mặn đều dùng được, ít calo, mềm thơm dễ ăn.',
    coreIngredients: ['Đậu hũ', 'Cà chua'],
    pantryExtras: ['Hành lá', 'Nước tương'],
    estimatedCalories: 240,
    protein: 14.5,
    carbs: 11.2,
    fat: 14.8,
    cookingTimeMinutes: 15,
    difficulty: 'easy',
    steps: [
      'Cắt đậu hũ thành miếng vuông vừa ăn, áp chảo vàng nhẹ hai mặt.',
      'Xào nhuyễn cà chua với chút nước và gia vị vừa ăn.',
      'Cho đậu hũ vào rim nhỏ lửa 5 phút cho thấm sốt, rắc hành lá.',
    ],
  },
  {
    id: 'off_rec_3',
    name: 'Ức gà áp chảo bông cải xanh & cà rốt',
    description: 'Khẩu phần Eat Clean giàu đạm, ít béo, hỗ trợ giảm mỡ tăng cơ tối ưu.',
    coreIngredients: ['Ức gà', 'Bông cải xanh', 'Cà rốt'],
    pantryExtras: ['Tỏi', 'Dầu ô liu', 'Tiêu đen'],
    estimatedCalories: 355,
    protein: 46.5,
    carbs: 14.2,
    fat: 11.0,
    cookingTimeMinutes: 18,
    difficulty: 'easy',
    steps: [
      'Ướp ức gà với chút muối, tiêu đen và tỏi đập dập trong 5 phút.',
      'Luộc sơ bông cải xanh và cà rốt thái lát trong nước sôi 2 phút rồi vớt ra.',
      'Áp chảo ức gà vàng đều hai mặt, thái lát bày cùng rau củ.',
    ],
  },
  {
    id: 'off_rec_4',
    name: 'Thịt bò xào bông cải xanh & ớt chuông',
    description: 'Bò mềm ngọt kết hợp rau củ giòn giàu vitamin C và chất xơ.',
    coreIngredients: ['Thịt bò', 'Bông cải xanh', 'Ớt chuông'],
    pantryExtras: ['Tỏi băm', 'Dầu hào'],
    estimatedCalories: 340,
    protein: 32.8,
    carbs: 13.5,
    fat: 16.4,
    cookingTimeMinutes: 15,
    difficulty: 'easy',
    steps: [
      'Thái mỏng thịt bò, ướp nhanh với tỏi băm và 1 thìa nhỏ dầu hào.',
      'Chần sơ bông cải xanh 1 phút; ớt chuông thái miếng vừa ăn.',
      'Xào bò lửa lớn vừa tái thì trút ra, xào rau củ chín tới rồi đảo chung 30 giây.',
    ],
  },
  {
    id: 'off_rec_5',
    name: 'Đậu que xào thịt bò tỏi thơm',
    description: 'Món xào quen thuộc giàu đạm và chất xơ, giữ độ giòn ngọt tự nhiên.',
    coreIngredients: ['Đậu que', 'Thịt bò'],
    pantryExtras: ['Tỏi', 'Dầu hào'],
    estimatedCalories: 310,
    protein: 29.4,
    carbs: 11.0,
    fat: 15.5,
    cookingTimeMinutes: 15,
    difficulty: 'easy',
    steps: [
      'Đậu que tước xơ, cắt khúc xéo và chần sơ nước sôi cho xanh giòn.',
      'Xào nhanh thịt bò với tỏi phi trên lửa lớn rồi để riêng.',
      'Xào đậu que với chút gia vị, trút thịt bò vào đảo đều rồi tắt bếp.',
    ],
  },
  {
    id: 'off_rec_6',
    name: 'Đậu que xào trứng nhanh gọn',
    description: 'Giải pháp bữa ăn tiết kiệm thời gian dưới 300 kcal từ rau củ và trứng.',
    coreIngredients: ['Đậu que', 'Trứng gà'],
    pantryExtras: ['Tỏi', 'Hạt nêm'],
    estimatedCalories: 250,
    protein: 15.8,
    carbs: 10.2,
    fat: 16.0,
    cookingTimeMinutes: 12,
    difficulty: 'easy',
    steps: [
      'Đậu que rửa sạch, thái lát xéo mỏng để nhanh chín.',
      'Phi thơm tỏi, xào đậu que với 2 thìa nước lọc khoảng 3 phút cho chín mềm.',
      'Đập trứng gà vào đảo đều tay cho trứng bám quanh đậu que, nêm vừa miệng.',
    ],
  },
  {
    id: 'off_rec_7',
    name: 'Canh bí đỏ nấu tôm tươi ngọt mát',
    description: 'Món canh bổ dưỡng giàu vitamin A và đạm nạc ít béo.',
    coreIngredients: ['Bí đỏ', 'Tôm tươi'],
    pantryExtras: ['Hành ngò', 'Tiêu'],
    estimatedCalories: 215,
    protein: 26.5,
    carbs: 14.0,
    fat: 4.5,
    cookingTimeMinutes: 20,
    difficulty: 'easy',
    steps: [
      'Bí đỏ gọt vỏ cắt miếng vuông; tôm bóc vỏ băm sơ hoặc để nguyên con.',
      'Xào sơ tôm với đầu hành cho thơm rồi chế nước sôi vào đun.',
      'Cho bí đỏ vào nấu 8–10 phút tới khi mềm bùi, nêm gia vị và rắc ngò.',
    ],
  },
  {
    id: 'off_rec_8',
    name: 'Canh rau củ thập cẩm hầm khoai tây cà rốt',
    description: 'Nước dùng ngọt thanh tự nhiên từ củ quả, ấm bụng và giàu vi chất.',
    coreIngredients: ['Khoai tây', 'Cà rốt', 'Củ cải', 'Bông cải xanh'],
    pantryExtras: ['Hành lá', 'Gia vị canh'],
    estimatedCalories: 230,
    protein: 6.8,
    carbs: 44.5,
    fat: 2.5,
    cookingTimeMinutes: 25,
    difficulty: 'easy',
    steps: [
      'Gọt vỏ khoai tây, cà rốt, củ cải và cắt khúc vừa ăn.',
      'Đun sôi nước, cho củ cải, cà rốt và khoai tây vào ninh mềm 15 phút.',
      'Thêm bông cải xanh nấu thêm 3 phút, nêm thanh nhẹ và rắc hành ngò.',
    ],
  },
  {
    id: 'off_rec_9',
    name: 'Cà tím nướng mỡ hành / áp chảo sốt tỏi',
    description: 'Cà tím mềm mọng thấm sốt nước tương tỏi ớt bắt cơm, rất ít calo.',
    coreIngredients: ['Cà tím'],
    pantryExtras: ['Hành lá', 'Tỏi ớt', 'Nước tương'],
    estimatedCalories: 185,
    protein: 3.5,
    carbs: 14.5,
    fat: 12.2,
    cookingTimeMinutes: 15,
    difficulty: 'easy',
    steps: [
      'Cà tím bổ đôi khứa vảy rồng, ngâm nước muối loãng 5 phút cho khỏi thâm.',
      'Áp chảo hoặc nướng nồi chiên không dầu 180°C trong 10 phút cho chín mềm.',
      'Rưới hỗn hợp mỡ hành hoặc sốt nước tương tỏi ớt lên mặt cà tím.',
    ],
  },
  {
    id: 'off_rec_10',
    name: 'Cà tím om đậu hũ thịt bằm',
    description: 'Món om đậm đà hương vị Bắc Bộ, cân bằng đạm thực vật và động vật.',
    coreIngredients: ['Cà tím', 'Đậu hũ', 'Thịt heo nạc'],
    pantryExtras: ['Tía tô', 'Lá lốt', 'Hành tỏi'],
    estimatedCalories: 365,
    protein: 28.0,
    carbs: 15.6,
    fat: 21.0,
    cookingTimeMinutes: 22,
    difficulty: 'medium',
    steps: [
      'Cà tím cắt múi cau; đậu hũ rán sơ vàng cạnh.',
      'Phi thơm hành tỏi, xào săn thịt heo nạc rồi cho cà tím và đậu hũ vào đảo.',
      'Thêm xâm xấp nước om nhỏ lửa 8 phút, cuối cùng cho lá tía tô, lá lốt thái nhỏ.',
    ],
  },
  {
    id: 'off_rec_11',
    name: 'Bắp cải cuộn thịt heo hấp thanh ngọt',
    description: 'Hạn chế tối đa dầu mỡ nhờ phương pháp hấp, giữ trọn vị ngọt của rau.',
    coreIngredients: ['Bắp cải', 'Thịt heo nạc', 'Cà rốt'],
    pantryExtras: ['Hành lá', 'Nấm mèo', 'Tiêu'],
    estimatedCalories: 295,
    protein: 27.4,
    carbs: 14.8,
    fat: 13.5,
    cookingTimeMinutes: 25,
    difficulty: 'medium',
    steps: [
      'Tách lá bắp cải nguyên, chần nước sôi 1 phút cho lá mềm dễ cuộn.',
      'Trộn thịt heo bằm với cà rốt thái hạt lựu, hành tiêu vừa ăn.',
      'Đặt nhân vào lá bắp cải cuộn gọn, đem hấp cách thủy 12 phút.',
    ],
  },
  {
    id: 'off_rec_12',
    name: 'Bắp cải xào cà chua trứng gà',
    description: 'Món rau xào dân dã nhanh gọn, dễ kết hợp từ nguyên liệu sẵn có.',
    coreIngredients: ['Bắp cải', 'Cà chua', 'Trứng gà'],
    pantryExtras: ['Tỏi', 'Hành lá'],
    estimatedCalories: 255,
    protein: 15.0,
    carbs: 14.2,
    fat: 15.6,
    cookingTimeMinutes: 12,
    difficulty: 'easy',
    steps: [
      'Bắp cải thái sợi vừa, rửa sạch để ráo; cà chua bổ múi cau.',
      'Xào cà chua với tỏi cho lên màu, cho bắp cải vào đảo lửa lớn.',
      'Khi bắp cải gần chín, gạt sang bên đổ trứng vào đảo tơi rồi trộn đều.',
    ],
  },
  {
    id: 'off_rec_13',
    name: 'Súp lơ trắng & bông cải xanh xào tôm tươi',
    description: 'Đĩa rau củ hải sản giòn ngọt, ít tinh bột, cực hợp thực đơn Low-Carb.',
    coreIngredients: ['Súp lơ trắng', 'Bông cải xanh', 'Tôm tươi', 'Cà rốt'],
    pantryExtras: ['Tỏi', 'Dầu mè'],
    estimatedCalories: 275,
    protein: 31.2,
    carbs: 16.4,
    fat: 9.0,
    cookingTimeMinutes: 15,
    difficulty: 'easy',
    steps: [
      'Tách nhỏ súp lơ trắng, bông cải xanh và thái lát cà rốt, chần sơ 1 phút.',
      'Phi thơm tỏi, xào tôm tươi chuyển màu hồng săn lại.',
      'Cho toàn bộ rau củ vào đảo nhanh trên lửa lớn 2 phút, nêm nhẹ gia vị.',
    ],
  },
  {
    id: 'off_rec_14',
    name: 'Salad dưa leo cà chua ức gà xé',
    description: 'Bữa tối nhẹ bụng thanh mát, kiểm soát calo hiệu quả mà vẫn đủ đạm.',
    coreIngredients: ['Dưa leo', 'Cà chua', 'Ức gà'],
    pantryExtras: ['Chanh tươi', 'Dầu ô liu', 'Mè rang'],
    estimatedCalories: 290,
    protein: 38.0,
    carbs: 10.8,
    fat: 10.2,
    cookingTimeMinutes: 15,
    difficulty: 'easy',
    steps: [
      'Luộc chín ức gà với lát gừng rồi xé phay vừa ăn.',
      'Dưa leo thái lát mỏng, cà chua cắt múi hoặc bổ đôi.',
      'Trộn đều cùng nước cốt chanh, 1 thìa nhỏ dầu ô liu, chút muối tiêu và mè rang.',
    ],
  },
  {
    id: 'off_rec_15',
    name: 'Salad dưa leo cà chua trứng luộc',
    description: 'Món salad tươi mát 10 phút, phù hợp bữa sáng hoặc bữa tối giảm cân.',
    coreIngredients: ['Dưa leo', 'Cà chua', 'Trứng gà'],
    pantryExtras: ['Sốt mè rang hoặc chanh muối tiêu'],
    estimatedCalories: 235,
    protein: 14.6,
    carbs: 10.4,
    fat: 14.8,
    cookingTimeMinutes: 10,
    difficulty: 'easy',
    steps: [
      'Luộc chín 2 quả trứng gà trong 8 phút, bóc vỏ bổ múi cau.',
      'Thái miếng vừa ăn dưa leo và cà chua tươi.',
      'Bày ra đĩa và rưới sốt chanh dầu ô liu hoặc sốt mè rang vừa đủ.',
    ],
  },
  {
    id: 'off_rec_16',
    name: 'Bò lúc lắc khoai tây & ớt chuông',
    description: 'Món mặn giàu năng lượng cho ngày tập luyện với bò mềm và rau củ.',
    coreIngredients: ['Thịt bò', 'Khoai tây', 'Ớt chuông', 'Cà chua'],
    pantryExtras: ['Tỏi', 'Hành tây', 'Dầu hào'],
    estimatedCalories: 465,
    protein: 34.0,
    carbs: 34.5,
    fat: 20.8,
    cookingTimeMinutes: 25,
    difficulty: 'medium',
    steps: [
      'Khoai tây cắt quân cờ, áp chảo hoặc nướng nồi chiên không dầu cho vàng giòn.',
      'Thịt bò cắt khối vuông ướp tỏi, tiêu, dầu hào 10 phút.',
      'Xào lửa lớn thịt bò cùng ớt chuông và cà chua trong 2–3 phút để bò mềm mọng.',
    ],
  },
  {
    id: 'off_rec_17',
    name: 'Canh củ cải trắng nấu thịt heo bằm',
    description: 'Canh thanh nhiệt giải ngấy, vị ngọt dịu tự nhiên cực dễ nấu.',
    coreIngredients: ['Củ cải', 'Thịt heo nạc'],
    pantryExtras: ['Hành lá', 'Tiêu xay'],
    estimatedCalories: 225,
    protein: 22.4,
    carbs: 7.5,
    fat: 11.2,
    cookingTimeMinutes: 18,
    difficulty: 'easy',
    steps: [
      'Củ cải trắng gọt vỏ, thái khoanh mỏng hoặc thái con chì.',
      'Xào sơ thịt heo bằm với đầu hành rồi đổ nước đun sôi, hớt bọt.',
      'Cho củ cải vào nấu trong khoảng 8 phút, nêm gia vị và rắc tiêu hành.',
    ],
  },
  {
    id: 'off_rec_18',
    name: 'Thịt kho củ cải & trứng gà đậm đà',
    description: 'Biến tấu kho thanh nhẹ hơn nhờ củ cải thấm vị giúp giảm lượng mỡ.',
    coreIngredients: ['Củ cải', 'Thịt heo nạc', 'Trứng gà'],
    pantryExtras: ['Nước mắm', 'Hành tím'],
    estimatedCalories: 410,
    protein: 35.0,
    carbs: 11.5,
    fat: 24.5,
    cookingTimeMinutes: 30,
    difficulty: 'medium',
    steps: [
      'Luộc chín trứng gà bóc vỏ; củ cải cắt khúc dày vừa ăn.',
      'Ướp thịt heo với hành tím, nước mắm rồi đảo săn trên nồi.',
      'Thêm nước sôi, củ cải và trứng vào kho lửa nhỏ 20 phút cho thấm vị.',
    ],
  },
  {
    id: 'off_rec_19',
    name: 'Bí đỏ xào tỏi & trứng bùi béo',
    description: 'Món xào ngọt bùi tự nhiên, tốt cho trí não và thị lực.',
    coreIngredients: ['Bí đỏ', 'Trứng gà'],
    pantryExtras: ['Tỏi băm', 'Hành lá'],
    estimatedCalories: 260,
    protein: 14.8,
    carbs: 15.2,
    fat: 15.4,
    cookingTimeMinutes: 15,
    difficulty: 'easy',
    steps: [
      'Bí đỏ gọt vỏ, thái lát mỏng vừa để xào nhanh chín.',
      'Phi thơm tỏi, xào bí đỏ với chút nước đậy nắp 4 phút cho chín mềm.',
      'Đập trứng gà vào đảo nhẹ tay, rắc hành lá tươi và tiêu.',
    ],
  },
  {
    id: 'off_rec_20',
    name: 'Ớt chuông xào ức gà sốt tiêu đen',
    description: 'Màu sắc bắt mắt, giàu protein nạc và vitamin C chống oxy hóa.',
    coreIngredients: ['Ớt chuông', 'Ức gà'],
    pantryExtras: ['Tiêu đen', 'Tỏi', 'Nước tương'],
    estimatedCalories: 315,
    protein: 42.0,
    carbs: 11.5,
    fat: 10.5,
    cookingTimeMinutes: 15,
    difficulty: 'easy',
    steps: [
      'Ức gà thái miếng vuông vừa ăn, ướp tiêu đen và nước tương.',
      'Ớt chuông bỏ hạt thái miếng vuông tương đồng.',
      'Áp chảo gà chín vàng rồi cho ớt chuông vào đảo lửa lớn 2 phút.',
    ],
  },
  {
    id: 'off_rec_21',
    name: 'Rau củ ngũ sắc xào chay thanh đạm',
    description: 'Tận dụng trọn vẹn nhiều loại rau củ sẵn có trong tủ lạnh, cực nhẹ calo.',
    coreIngredients: ['Bông cải xanh', 'Súp lơ trắng', 'Cà rốt', 'Đậu que', 'Ớt chuông'],
    pantryExtras: ['Tỏi', 'Dầu hào chay', 'Nấm'],
    estimatedCalories: 195,
    protein: 7.2,
    carbs: 26.0,
    fat: 7.0,
    cookingTimeMinutes: 15,
    difficulty: 'easy',
    steps: [
      'Sơ chế cắt miếng vừa ăn các loại rau củ đang có, chần nước sôi 1 phút rồi xả mát.',
      'Phi thơm tỏi với 1 thìa nhỏ dầu thực vật trên chảo nóng.',
      'Đảo nhanh rau củ trên lửa lớn với chút dầu hào chay trong 2 phút để giữ độ giòn.',
    ],
  },
  {
    id: 'off_rec_22',
    name: 'Cơm chiên trứng rau củ thập cẩm ít dầu',
    description: 'Bữa cơm đủ tinh bột, đạm và chất xơ tận dụng rau củ thái hạt lựu.',
    coreIngredients: ['Cơm trắng', 'Trứng gà', 'Cà rốt', 'Đậu que'],
    pantryExtras: ['Hành lá', 'Nước tương'],
    estimatedCalories: 430,
    protein: 18.5,
    carbs: 56.0,
    fat: 14.5,
    cookingTimeMinutes: 15,
    difficulty: 'easy',
    steps: [
      'Thái hạt lựu cà rốt và đậu que, chần sơ nước sôi 1 phút cho mềm.',
      'Trộn đều cơm nguội với 1 lòng đỏ trứng để hạt cơm tơi vàng.',
      'Xào rau củ với phần trứng còn lại rồi cho cơm vào đảo săn trên lửa lớn.',
    ],
  },
  {
    id: 'off_rec_23',
    name: 'Khoai tây nghiền trộn trứng & dưa leo kiểu salad',
    description: 'Món ăn no lâu, mềm mịn kết hợp độ giòn mát của dưa leo và cà rốt.',
    coreIngredients: ['Khoai tây', 'Dưa leo', 'Cà rốt', 'Trứng gà'],
    pantryExtras: ['Sữa chua không đường', 'Tiêu'],
    estimatedCalories: 335,
    protein: 16.4,
    carbs: 36.2,
    fat: 13.5,
    cookingTimeMinutes: 20,
    difficulty: 'easy',
    steps: [
      'Hấp chín khoai tây, cà rốt và luộc trứng gà rồi tán nhuyễn vừa phải.',
      'Dưa leo thái lát mỏng bóp nhẹ chút muối rồi vắt ráo nước.',
      'Trộn đều tất cả với 2 thìa sữa chua không đường làm sốt béo nhẹ thanh mát.',
    ],
  },
  {
    id: 'off_rec_24',
    name: 'Súp bí đỏ khoai tây nghiền mịn ấm bụng',
    description: 'Món súp mềm mượt dễ tiêu hóa, phù hợp bữa sáng nhẹ hoặc bữa tối.',
    coreIngredients: ['Bí đỏ', 'Khoai tây', 'Cà rốt'],
    pantryExtras: ['Sữa tươi không đường', 'Tiêu'],
    estimatedCalories: 245,
    protein: 6.5,
    carbs: 42.0,
    fat: 5.8,
    cookingTimeMinutes: 22,
    difficulty: 'easy',
    steps: [
      'Gọt vỏ bí đỏ, khoai tây, cà rốt và cắt miếng nhỏ.',
      'Nấu chín mềm với lượng nước xâm xấp trong 15 phút rồi dầm hoặc xay mịn.',
      'Khuấy thêm chút sữa tươi không đường đun sôi lăn tăn, nêm muối tiêu nhẹ.',
    ],
  },
];

function ingredientMatchesTarget(userIngName: string, recipeIngName: string): boolean {
  const u = normalizeViKeyword(userIngName);
  const r = normalizeViKeyword(recipeIngName);
  if (!u || !r) return false;
  if (u === r || u.includes(r) || r.includes(u)) return true;

  for (const item of OFFLINE_INGREDIENT_CATALOG) {
    const normAliases = [item.name, ...item.aliases].map(normalizeViKeyword);
    const userMatchesCatalog = normAliases.some((a) => u === a || u.includes(a) || a.includes(u));
    const recipeMatchesCatalog = normAliases.some((a) => r === a || r.includes(a) || a.includes(r));
    if (userMatchesCatalog && recipeMatchesCatalog) {
      return true;
    }
  }
  return false;
}

export function rankOfflineRecipes(
  ingredients: DetectedIngredient[],
  dailyCalorieRemaining?: number,
  rotationOffset: number = 0,
  limit: number = 3
): RecipeSuggestion[] {
  const userNames = ingredients.map((i) => i.name).filter(Boolean);

  const scored = OFFLINE_VIETNAMESE_RECIPES.map((tpl) => {
    const matchedCore: string[] = [];
    const missingCore: string[] = [];

    for (const core of tpl.coreIngredients) {
      const isMatched = userNames.some((uName) => ingredientMatchesTarget(uName, core));
      if (isMatched) {
        matchedCore.push(core);
      } else {
        missingCore.push(core);
      }
    }

    const coverage =
      tpl.coreIngredients.length > 0 ? matchedCore.length / tpl.coreIngredients.length : 0;

    let calorieBonus = 0;
    if (typeof dailyCalorieRemaining === 'number' && dailyCalorieRemaining > 0) {
      if (tpl.estimatedCalories <= dailyCalorieRemaining) {
        calorieBonus = 0.35;
      } else {
        const overflowRatio =
          (tpl.estimatedCalories - dailyCalorieRemaining) / Math.max(dailyCalorieRemaining, 200);
        calorieBonus = -Math.min(0.6, overflowRatio);
      }
    }

    const score =
      matchedCore.length * 2.2 +
      coverage * 1.8 -
      missingCore.length * 0.45 +
      calorieBonus;

    return {
      tpl,
      matchedCore,
      missingCore,
      score,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  const candidatePool = scored.filter((item) => item.matchedCore.length > 0);
  const effectivePool = candidatePool.length >= limit ? candidatePool : scored.slice(0, 6);

  const safeOffset =
    effectivePool.length > 0
      ? ((rotationOffset % effectivePool.length) + effectivePool.length) % effectivePool.length
      : 0;

  const picked: typeof effectivePool = [];
  for (let i = 0; i < Math.min(limit, effectivePool.length); i++) {
    picked.push(effectivePool[(safeOffset + i) % effectivePool.length]);
  }

  return picked.map(({ tpl, matchedCore, missingCore }) => ({
    id: tpl.id,
    name: tpl.name,
    description: tpl.description,
    matchedIngredients: matchedCore.length > 0 ? matchedCore : userNames.slice(0, 1),
    missingIngredients: [...missingCore, ...tpl.pantryExtras.slice(0, 2)].slice(0, 4),
    estimatedCalories: tpl.estimatedCalories,
    protein: tpl.protein,
    carbs: tpl.carbs,
    fat: tpl.fat,
    cookingTimeMinutes: tpl.cookingTimeMinutes,
    difficulty: tpl.difficulty,
    steps: tpl.steps,
  }));
}
