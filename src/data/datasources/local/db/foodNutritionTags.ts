import { FoodItem } from '../../../../domain/entities/FoodItem';
import { MealType } from '../../../../domain/entities/MealType';

export interface FoodTagMetadata {
  isVegan: boolean;
  isVegetarian: boolean;
  isLowCarb: boolean;
  isKeto: boolean;
  isEatClean: boolean;
  isHighProtein: boolean;
  isFriedOrSugary: boolean;
  mealSlots: MealType[];
  satietyIndex: number; // 0.0 .. 1.0
}

export const FOOD_NUTRITION_TAGS: Record<string, FoodTagMetadata> = {
  'pho-bo': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: false,
    isKeto: false,
    isEatClean: true,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['breakfast', 'lunch', 'dinner'],
    satietyIndex: 0.82,
  },
  'pho-ga': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: false,
    isKeto: false,
    isEatClean: true,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['breakfast', 'lunch', 'dinner'],
    satietyIndex: 0.8,
  },
  'bun-bo-hue': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: false,
    isKeto: false,
    isEatClean: false,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['breakfast', 'lunch', 'dinner'],
    satietyIndex: 0.85,
  },
  'com-tam-suon-bi-cha': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: false,
    isKeto: false,
    isEatClean: false,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['lunch', 'dinner'],
    satietyIndex: 0.9,
  },
  'banh-mi-thit': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: false,
    isKeto: false,
    isEatClean: false,
    isHighProtein: false,
    isFriedOrSugary: false,
    mealSlots: ['breakfast', 'snack'],
    satietyIndex: 0.68,
  },
  'banh-mi-op-la': {
    isVegan: false,
    isVegetarian: true,
    isLowCarb: false,
    isKeto: false,
    isEatClean: false,
    isHighProtein: false,
    isFriedOrSugary: false,
    mealSlots: ['breakfast'],
    satietyIndex: 0.66,
  },
  'bun-cha': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: false,
    isKeto: false,
    isEatClean: false,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['lunch', 'dinner'],
    satietyIndex: 0.83,
  },
  'goi-cuon': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: false,
    isKeto: false,
    isEatClean: true,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['snack', 'dinner', 'lunch'],
    satietyIndex: 0.62,
  },
  'cha-gio': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: false,
    isKeto: false,
    isEatClean: false,
    isHighProtein: false,
    isFriedOrSugary: true,
    mealSlots: ['lunch', 'snack'],
    satietyIndex: 0.52,
  },
  'com-ga-xoi-mo': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: false,
    isKeto: false,
    isEatClean: false,
    isHighProtein: true,
    isFriedOrSugary: true,
    mealSlots: ['lunch', 'dinner'],
    satietyIndex: 0.86,
  },
  'canh-chua-ca': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: true,
    isKeto: false,
    isEatClean: true,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['lunch', 'dinner'],
    satietyIndex: 0.72,
  },
  'thit-kho-tau': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: true,
    isKeto: true,
    isEatClean: false,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['lunch', 'dinner'],
    satietyIndex: 0.78,
  },
  'bo-kho': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: false,
    isKeto: false,
    isEatClean: false,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['breakfast', 'lunch', 'dinner'],
    satietyIndex: 0.87,
  },
  'ca-phe-sua-da': {
    isVegan: false,
    isVegetarian: true,
    isLowCarb: false,
    isKeto: false,
    isEatClean: false,
    isHighProtein: false,
    isFriedOrSugary: true,
    mealSlots: ['breakfast', 'snack'],
    satietyIndex: 0.25,
  },
  'pho-chay-nam': {
    isVegan: true,
    isVegetarian: true,
    isLowCarb: false,
    isKeto: false,
    isEatClean: true,
    isHighProtein: false,
    isFriedOrSugary: false,
    mealSlots: ['breakfast', 'lunch', 'dinner'],
    satietyIndex: 0.78,
  },
  'bun-rieu-chay': {
    isVegan: true,
    isVegetarian: true,
    isLowCarb: false,
    isKeto: false,
    isEatClean: true,
    isHighProtein: false,
    isFriedOrSugary: false,
    mealSlots: ['breakfast', 'lunch', 'dinner'],
    satietyIndex: 0.8,
  },
  'com-gao-lut-dau-hu-nam': {
    isVegan: true,
    isVegetarian: true,
    isLowCarb: false,
    isKeto: false,
    isEatClean: true,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['lunch', 'dinner'],
    satietyIndex: 0.88,
  },
  'goi-cuon-chay-bo': {
    isVegan: true,
    isVegetarian: true,
    isLowCarb: false,
    isKeto: false,
    isEatClean: true,
    isHighProtein: false,
    isFriedOrSugary: false,
    mealSlots: ['breakfast', 'snack', 'dinner'],
    satietyIndex: 0.65,
  },
  'dau-hu-non-sot-ca': {
    isVegan: true,
    isVegetarian: true,
    isLowCarb: true,
    isKeto: true,
    isEatClean: true,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['lunch', 'dinner'],
    satietyIndex: 0.76,
  },
  'uc-ga-ap-chao-gao-lut': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: false,
    isKeto: false,
    isEatClean: true,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['lunch', 'dinner'],
    satietyIndex: 0.94,
  },
  'salad-uc-ga-trung': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: true,
    isKeto: true,
    isEatClean: true,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['lunch', 'dinner', 'breakfast'],
    satietyIndex: 0.88,
  },
  'khoai-lang-trung-luoc': {
    isVegan: false,
    isVegetarian: true,
    isLowCarb: false,
    isKeto: false,
    isEatClean: true,
    isHighProtein: false,
    isFriedOrSugary: false,
    mealSlots: ['breakfast', 'snack'],
    satietyIndex: 0.84,
  },
  'sua-chua-hy-lap-yen-mach': {
    isVegan: false,
    isVegetarian: true,
    isLowCarb: false,
    isKeto: false,
    isEatClean: true,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['breakfast', 'snack'],
    satietyIndex: 0.79,
  },
  'chao-yen-mach-uc-ga': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: false,
    isKeto: false,
    isEatClean: true,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['breakfast', 'dinner'],
    satietyIndex: 0.86,
  },
  'bo-luc-lac-rau-cu': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: true,
    isKeto: true,
    isEatClean: true,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['lunch', 'dinner'],
    satietyIndex: 0.89,
  },
  'ca-hoi-ap-chao-mang-tay': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: true,
    isKeto: true,
    isEatClean: true,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['lunch', 'dinner'],
    satietyIndex: 0.91,
  },
  'ca-thu-sot-ca-bong-cai': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: true,
    isKeto: true,
    isEatClean: true,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['lunch', 'dinner'],
    satietyIndex: 0.87,
  },
  'trung-chien-nam-thit-nac': {
    isVegan: false,
    isVegetarian: false,
    isLowCarb: true,
    isKeto: true,
    isEatClean: true,
    isHighProtein: true,
    isFriedOrSugary: false,
    mealSlots: ['breakfast', 'dinner'],
    satietyIndex: 0.81,
  },
};

export function getFoodTagMetadata(food: FoodItem): FoodTagMetadata {
  const known = FOOD_NUTRITION_TAGS[food.id];
  if (known) {
    return known;
  }

  const nameLower = `${food.name} ${food.category}`.toLowerCase();
  const totalKcal = Math.max(food.calories, 1);
  const proteinRatio = (food.protein * 4) / totalKcal;
  const carbRatio = (food.carbs * 4) / totalKcal;
  const fatRatio = (food.fat * 9) / totalKcal;

  const hasMeatKeyword =
    /(bò|gà|heo|lợn|thịt|tôm|cá|sườn|chả|nem|trứng)/.test(nameLower) &&
    !nameLower.includes('chay');
  const isVegan = nameLower.includes('chay') || (!hasMeatKeyword && !nameLower.includes('sữa'));
  const isVegetarian = isVegan || (!/(bò|gà|heo|lợn|thịt|tôm|cá|sườn)/.test(nameLower));
  const isLowCarb = food.carbs <= 16 || carbRatio <= 0.18;
  const isKeto = food.carbs <= 13 && fatRatio >= 0.35;
  const isFriedOrSugary = /(chiên|rán|xối mỡ|trà sữa|cà phê sữa|chè)/.test(nameLower);
  const isHighProtein = proteinRatio >= 0.24 || food.protein >= 25;
  const isEatClean = !isFriedOrSugary && (isHighProtein || nameLower.includes('gạo lứt') || nameLower.includes('salad'));

  let mealSlots: MealType[] = ['lunch', 'dinner'];
  if (food.calories <= 280) {
    mealSlots = ['breakfast', 'snack'];
  } else if (/(phở|bánh mì|cháo|yến mạch|khoai)/.test(nameLower)) {
    mealSlots = ['breakfast', 'lunch', 'dinner'];
  }

  return {
    isVegan,
    isVegetarian,
    isLowCarb,
    isKeto,
    isEatClean,
    isHighProtein,
    isFriedOrSugary,
    mealSlots,
    satietyIndex: Math.min(0.95, Math.max(0.35, 0.5 + proteinRatio * 0.8 - (isFriedOrSugary ? 0.15 : 0))),
  };
}
