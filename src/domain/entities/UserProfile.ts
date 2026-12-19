export type GenderType = 'male' | 'female' | 'other';
export type ActivityLevelType = 'sedentary' | 'light' | 'moderate' | 'very_active';
export type GoalPlanType = 'fat_loss' | 'maintenance' | 'muscle_gain';
export type DietPreferenceCode = 'none' | 'vegetarian' | 'vegan' | 'keto' | 'low_carb';

export interface BodyMetrics {
  gender?: GenderType;
  birthYear?: number;
  heightCm?: number;
  weightKg?: number;
  targetWeightKg?: number;
  goalType?: GoalPlanType;
  activityLevel?: ActivityLevelType;
  dietPreference?: DietPreferenceCode;
  selectedDiets?: string[];
  bmr?: number;
  tdee?: number;
  isOnboardingCompleted?: boolean;
}

export interface UserProfile extends BodyMetrics {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string;
  updatedAt?: string;
}

export function getBirthYearFromAge(age: number, referenceYear: number = new Date().getFullYear()): number {
  const safeAge = Math.min(Math.max(Math.round(age || 26), 10), 110);
  const year = referenceYear - safeAge;
  return Math.min(Math.max(year, 1900), 2100);
}

export function getAgeFromBirthYear(
  birthYear?: number | null,
  fallbackAge: number = 26,
  referenceYear: number = new Date().getFullYear()
): number {
  if (!birthYear || !Number.isFinite(birthYear) || birthYear < 1900 || birthYear > referenceYear) {
    return fallbackAge;
  }
  return Math.min(Math.max(referenceYear - Math.round(birthYear), 10), 110);
}
