import { createClient } from '@supabase/supabase-js';
import { secureSessionStorage } from '../../infrastructure/SecureSessionStorage';

const rawSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const rawSupabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();

export const isSupabaseConfigured = Boolean(
  rawSupabaseUrl &&
    rawSupabaseAnonKey &&
    rawSupabaseUrl.startsWith('http') &&
    !rawSupabaseUrl.includes('your-project-id')
);

const SUPABASE_URL =
  rawSupabaseUrl && rawSupabaseUrl.startsWith('http')
    ? rawSupabaseUrl
    : 'https://jswxvjwwjafhmvpelvpm.supabase.co';
const SUPABASE_ANON_KEY =
  rawSupabaseAnonKey || 'sb_publishable_cFITFNoxJFeBaY5-5jrzVA_ESIZwGlt';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: secureSessionStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
