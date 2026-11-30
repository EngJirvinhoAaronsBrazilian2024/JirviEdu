import { createClient } from '@supabase/supabase-js';

const procEnv = typeof process !== 'undefined' && process.env ? process.env : {};

const rawUrl = String(
  import.meta.env?.VITE_SUPABASE_URL || procEnv.VITE_SUPABASE_URL || ''
).trim();
const supabaseUrl = rawUrl === '/' ? '' : rawUrl.replace(/\/$/, '');
const supabaseAnonKey = String(
  import.meta.env?.VITE_SUPABASE_ANON_KEY || procEnv.VITE_SUPABASE_ANON_KEY || ''
).trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

if (!isSupabaseConfigured) {
  console.warn(
    'Supabase environment variables missing: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
  );
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key'
);
