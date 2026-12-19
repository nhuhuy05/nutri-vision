import {
  ActivityLevelType,
  DietPreferenceCode,
  GenderType,
  GoalPlanType,
  UserProfile,
  getBirthYearFromAge,
} from '../../domain/entities/UserProfile';
import { UserProfileRow, UserProfileInsertRow } from '../dto/local';
import { RemoteUserProfileDTO } from '../dto/remote';
import { GUEST_USER_ID } from '../../domain/constants/defaultGoals';

const VALID_GENDERS: GenderType[] = ['male', 'female', 'other'];
const VALID_ACTIVITIES: ActivityLevelType[] = ['sedentary', 'light', 'moderate', 'very_active'];
const VALID_GOALS: GoalPlanType[] = ['fat_loss', 'maintenance', 'muscle_gain'];
const VALID_DIET_CODES: DietPreferenceCode[] = ['none', 'vegetarian', 'vegan', 'keto', 'low_carb'];

export interface LegacyBodyStatsPayload {
  gender?: string;
  age?: number;
  heightCm?: number;
  weightKg?: number;
  targetWeightKg?: number;
  activityLevel?: string;
  goal?: string;
  bmr?: number;
  tdee?: number;
  selectedDiets?: string[];
}

export function mapSelectedDietsToPreferenceCode(
  selectedDiets?: string[],
  fallback?: string | null
): DietPreferenceCode {
  if (selectedDiets && selectedDiets.length > 0) {
    const joined = selectedDiets.join(' ').toLowerCase();
    if (
      selectedDiets.some((diet) => diet.toLowerCase() === 'thuần chay') ||
      joined.includes('vegan')
    ) {
      return 'vegan';
    }
    if (fallback === 'vegan' && joined.includes('ăn chay / thuần chay')) return fallback;
    if (joined.includes('ăn chay') || joined.includes('chay') || joined.includes('vegetarian')) {
      return 'vegetarian';
    }
    if (joined.includes('keto')) {
      return 'keto';
    }
    if (joined.includes('low-carb') || joined.includes('low_carb') || joined.includes('ít tinh bột')) {
      return 'low_carb';
    }
  }
  if (fallback && VALID_DIET_CODES.includes(fallback as DietPreferenceCode)) {
    return fallback as DietPreferenceCode;
  }
  return 'none';
}

export function mapPreferenceCodeToDefaultTags(code?: string | null): string[] {
  switch (code) {
    case 'vegan':
      return ['Thuần chay'];
    case 'vegetarian':
      return ['Ăn chay'];
    case 'keto':
      return ['Keto linh hoạt'];
    case 'low_carb':
      return ['Ít tinh bột (Low-carb)'];
    default:
      return ['Không kiêng'];
  }
}

export function parseStoredDietTags(raw: string[] | string | null | undefined, dietCode?: string | null): string[] {
  if (Array.isArray(raw)) {
    const cleaned = raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
    return cleaned.length > 0 ? cleaned : mapPreferenceCodeToDefaultTags(dietCode);
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const cleaned = parsed.filter(
          (item): item is string => typeof item === 'string' && item.trim().length > 0
        );
        if (cleaned.length > 0) return cleaned;
      }
    } catch {
      // Ignore malformed JSON
    }
  }
  return mapPreferenceCodeToDefaultTags(dietCode);
}

export function deriveBmrBasis(gender?: GenderType | string | null): 'male' | 'female' | 'average' {
  if (gender === 'male') return 'male';
  if (gender === 'female') return 'female';
  return 'average';
}

function sanitizePositive(val?: number | null): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return Math.round(val * 100) / 100;
  }
  return undefined;
}

function sanitizeBirthYear(val?: number | null): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) {
    const rounded = Math.round(val);
    if (rounded >= 1900 && rounded <= 2100) {
      return rounded;
    }
  }
  return undefined;
}

export function toUserProfileEntity(row: UserProfileRow): UserProfile {
  const gender = VALID_GENDERS.includes(row.gender as GenderType)
    ? (row.gender as GenderType)
    : undefined;
  const activityLevel = VALID_ACTIVITIES.includes(row.activityLevel as ActivityLevelType)
    ? (row.activityLevel as ActivityLevelType)
    : undefined;
  const goalType = VALID_GOALS.includes(row.goalType as GoalPlanType)
    ? (row.goalType as GoalPlanType)
    : undefined;
  const dietPreference = VALID_DIET_CODES.includes(row.dietPreference as DietPreferenceCode)
    ? (row.dietPreference as DietPreferenceCode)
    : 'none';
  const selectedDiets = parseStoredDietTags(row.allergiesJson, dietPreference);

  return {
    id: row.id,
    email: row.email ?? (row.id === GUEST_USER_ID ? 'khach@nutrivision.app' : 'user@nutrivision.app'),
    name: row.name ?? (row.id === GUEST_USER_ID ? 'Khách (Offline)' : 'Người dùng NutriVision'),
    avatarUrl: row.avatarUrl ?? undefined,
    gender,
    birthYear: sanitizeBirthYear(row.birthYear),
    heightCm: sanitizePositive(row.heightCm),
    weightKg: sanitizePositive(row.startWeightKg),
    targetWeightKg: sanitizePositive(row.targetWeightKg),
    goalType,
    activityLevel,
    dietPreference,
    selectedDiets,
    bmr: sanitizePositive(row.bmr),
    tdee: sanitizePositive(row.tdee),
    isOnboardingCompleted: row.isOnboardingCompleted === 1,
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export function toUserProfileInsertRow(
  profile: UserProfile,
  options?: { synced?: boolean; nowMs?: number }
): UserProfileInsertRow {
  const nowMs = options?.nowMs ?? (profile.updatedAt ? new Date(profile.updatedAt).getTime() || Date.now() : Date.now());
  const isGuest = profile.id === GUEST_USER_ID ? 1 : 0;
  const gender = VALID_GENDERS.includes(profile.gender as GenderType)
    ? (profile.gender as GenderType)
    : null;
  const activityLevel = VALID_ACTIVITIES.includes(profile.activityLevel as ActivityLevelType)
    ? (profile.activityLevel as ActivityLevelType)
    : null;
  const goalType = VALID_GOALS.includes(profile.goalType as GoalPlanType)
    ? (profile.goalType as GoalPlanType)
    : null;
  const dietPreference = mapSelectedDietsToPreferenceCode(profile.selectedDiets, profile.dietPreference);
  const tagsToStore =
    profile.selectedDiets && profile.selectedDiets.length > 0
      ? profile.selectedDiets
      : mapPreferenceCodeToDefaultTags(dietPreference);

  return {
    id: profile.id,
    isGuest,
    email: profile.email || null,
    name: profile.name || (isGuest ? 'Khách' : 'Người dùng NutriVision'),
    avatarUrl: profile.avatarUrl ?? null,
    gender,
    bmrBasis: deriveBmrBasis(gender),
    birthYear: sanitizeBirthYear(profile.birthYear) ?? null,
    heightCm: sanitizePositive(profile.heightCm) ?? null,
    startWeightKg: sanitizePositive(profile.weightKg) ?? null,
    targetWeightKg: sanitizePositive(profile.targetWeightKg) ?? null,
    goalType,
    activityLevel,
    dietPreference,
    allergiesJson: JSON.stringify(tagsToStore),
    bmr: sanitizePositive(profile.bmr) ?? null,
    tdee: sanitizePositive(profile.tdee) ?? null,
    isOnboardingCompleted: profile.isOnboardingCompleted ? 1 : 0,
    createdAt: nowMs,
    updatedAt: nowMs,
    deletedAt: null,
    synced: options?.synced ? 1 : 0,
    syncAttempts: 0,
    syncError: null,
  };
}

export function toRemoteUserProfileDTO(row: UserProfileRow): RemoteUserProfileDTO {
  const gender = VALID_GENDERS.includes(row.gender as GenderType)
    ? (row.gender as GenderType)
    : null;
  const dietPreference = VALID_DIET_CODES.includes(row.dietPreference as DietPreferenceCode)
    ? (row.dietPreference as DietPreferenceCode)
    : 'none';
  const tags = parseStoredDietTags(row.allergiesJson, dietPreference);

  return {
    id: row.id,
    is_guest: false,
    email: row.email ?? null,
    name: row.name || 'Người dùng NutriVision',
    avatar_url: row.avatarUrl ?? null,
    gender,
    bmr_basis: deriveBmrBasis(gender),
    birth_year: sanitizeBirthYear(row.birthYear) ?? null,
    height_cm: sanitizePositive(row.heightCm) ?? null,
    start_weight_kg: sanitizePositive(row.startWeightKg) ?? null,
    target_weight_kg: sanitizePositive(row.targetWeightKg) ?? null,
    goal_type: VALID_GOALS.includes(row.goalType as GoalPlanType) ? (row.goalType as GoalPlanType) : null,
    activity_level: VALID_ACTIVITIES.includes(row.activityLevel as ActivityLevelType)
      ? (row.activityLevel as ActivityLevelType)
      : null,
    diet_preference: dietPreference,
    allergies_json: tags,
    bmr: sanitizePositive(row.bmr) ?? null,
    tdee: sanitizePositive(row.tdee) ?? null,
    is_onboarding_completed: row.isOnboardingCompleted === 1,
    updated_at: new Date(row.updatedAt || Date.now()).toISOString(),
  };
}

export function fromRemoteUserProfileToEntity(dto: RemoteUserProfileDTO): UserProfile {
  const gender = VALID_GENDERS.includes(dto.gender as GenderType)
    ? (dto.gender as GenderType)
    : undefined;
  const activityLevel = VALID_ACTIVITIES.includes(dto.activity_level as ActivityLevelType)
    ? (dto.activity_level as ActivityLevelType)
    : undefined;
  const goalType = VALID_GOALS.includes(dto.goal_type as GoalPlanType)
    ? (dto.goal_type as GoalPlanType)
    : undefined;
  const dietPreference = VALID_DIET_CODES.includes(dto.diet_preference as DietPreferenceCode)
    ? (dto.diet_preference as DietPreferenceCode)
    : 'none';
  const selectedDiets = parseStoredDietTags(dto.allergies_json, dietPreference);

  return {
    id: dto.id,
    email: dto.email ?? 'user@nutrivision.app',
    name: dto.name ?? 'Người dùng NutriVision',
    avatarUrl: dto.avatar_url ?? undefined,
    gender,
    birthYear: sanitizeBirthYear(dto.birth_year),
    heightCm: sanitizePositive(dto.height_cm),
    weightKg: sanitizePositive(dto.start_weight_kg),
    targetWeightKg: sanitizePositive(dto.target_weight_kg),
    goalType,
    activityLevel,
    dietPreference,
    selectedDiets,
    bmr: sanitizePositive(dto.bmr),
    tdee: sanitizePositive(dto.tdee),
    isOnboardingCompleted: Boolean(dto.is_onboarding_completed),
    updatedAt: dto.updated_at || new Date().toISOString(),
  };
}

export function mergeLegacyBodyStatsIntoProfile(
  base: UserProfile,
  legacy: LegacyBodyStatsPayload
): UserProfile {
  const gender = VALID_GENDERS.includes(legacy.gender as GenderType)
    ? (legacy.gender as GenderType)
    : base.gender;
  const activityLevel = VALID_ACTIVITIES.includes(legacy.activityLevel as ActivityLevelType)
    ? (legacy.activityLevel as ActivityLevelType)
    : base.activityLevel;
  const goalType = VALID_GOALS.includes(legacy.goal as GoalPlanType)
    ? (legacy.goal as GoalPlanType)
    : base.goalType;
  const birthYear =
    typeof legacy.age === 'number' && Number.isFinite(legacy.age)
      ? getBirthYearFromAge(legacy.age)
      : base.birthYear;
  const selectedDiets =
    Array.isArray(legacy.selectedDiets) && legacy.selectedDiets.length > 0
      ? legacy.selectedDiets
      : base.selectedDiets;
  const dietPreference = mapSelectedDietsToPreferenceCode(selectedDiets, base.dietPreference);

  return {
    ...base,
    gender,
    birthYear,
    heightCm: sanitizePositive(legacy.heightCm) ?? base.heightCm,
    weightKg: sanitizePositive(legacy.weightKg) ?? base.weightKg,
    targetWeightKg: sanitizePositive(legacy.targetWeightKg) ?? base.targetWeightKg,
    activityLevel,
    goalType,
    selectedDiets,
    dietPreference,
    bmr: sanitizePositive(legacy.bmr) ?? base.bmr,
    tdee: sanitizePositive(legacy.tdee) ?? base.tdee,
    isOnboardingCompleted: true,
  };
}
