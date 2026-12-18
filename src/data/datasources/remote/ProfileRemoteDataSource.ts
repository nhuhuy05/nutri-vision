import { supabase } from './supabaseClient';
import { RemoteUserProfileDTO } from '../../dto/remote';

const PROFILE_COLUMNS = [
  'id',
  'is_guest',
  'email',
  'name',
  'avatar_url',
  'gender',
  'bmr_basis',
  'birth_year',
  'height_cm',
  'start_weight_kg',
  'target_weight_kg',
  'goal_type',
  'activity_level',
  'diet_preference',
  'allergies_json',
  'bmr',
  'tdee',
  'is_onboarding_completed',
  'updated_at',
].join(', ');

export class ProfileRemoteDataSource {
  async fetchProfile(userId: string): Promise<RemoteUserProfileDTO | null> {
    const { data, error } = await supabase
      .from('user_profiles')
      .select(PROFILE_COLUMNS)
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      throw new Error(`Supabase Profile Fetch Error: ${error.message}`);
    }

    return (data as unknown as RemoteUserProfileDTO | null) ?? null;
  }

  async upsertProfile(dto: RemoteUserProfileDTO): Promise<void> {
    const { error } = await supabase
      .from('user_profiles')
      .upsert(dto, { onConflict: 'id' });

    if (error) {
      throw new Error(`Supabase Profile Upsert Error: ${error.message}`);
    }
  }
}
