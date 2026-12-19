export interface RemoteMealLogDTO {
  id: string;
  user_id: string;
  date: string;
  meal_type: string;
  food_id: string;
  food_name: string;
  portion_multiplier: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  photo_uri?: string | null;
  created_at: string;
  updated_at?: string | null;
  synced_at?: string;
  deleted_at?: string | null;
  weight_grams?: number;
}

export interface RemoteUserProfileDTO {
  id: string;
  is_guest?: boolean;
  email?: string | null;
  name: string;
  avatar_url?: string | null;
  gender?: 'male' | 'female' | 'other' | null;
  bmr_basis: 'male' | 'female' | 'average';
  birth_year?: number | null;
  height_cm?: number | null;
  start_weight_kg?: number | null;
  target_weight_kg?: number | null;
  goal_type?: 'fat_loss' | 'maintenance' | 'muscle_gain' | null;
  activity_level?: 'sedentary' | 'light' | 'moderate' | 'very_active' | null;
  diet_preference: 'none' | 'vegetarian' | 'vegan' | 'keto' | 'low_carb';
  allergies_json: string[] | string;
  bmr?: number | null;
  tdee?: number | null;
  is_onboarding_completed: boolean;
  updated_at?: string;
}

export interface RemoteNutritionGoalDTO {
  id: string;
  user_id: string;
  effective_from: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  water_ml: number;
  fiber_g: number;
  sodium_mg: number;
  source: 'auto' | 'manual';
  created_at: string;
  updated_at: string;
  synced_at?: string;
  deleted_at?: string | null;
}

export interface RemoteWaterLogDTO {
  id: string;
  user_id: string;
  date: string;
  amount_ml: number;
  recorded_at: number;
  created_at: string;
  updated_at: string;
  synced_at?: string;
  deleted_at?: string | null;
}
