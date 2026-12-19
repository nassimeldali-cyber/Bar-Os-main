import { createClient, SupabaseClient } from '@supabase/supabase-js';

let viteUrl: string | undefined;
let viteAnonKey: string | undefined;

try {
  viteUrl = import.meta.env.VITE_SUPABASE_URL;
  viteAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
} catch {
  // import.meta.env is unavailable when executed outside Vite (e.g. Node/tsx tests)
}

const nodeEnv = typeof process !== 'undefined' ? process.env : undefined;
const supabaseUrl = viteUrl || nodeEnv?.VITE_SUPABASE_URL;
const supabaseAnonKey = viteAnonKey || nodeEnv?.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured: boolean = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  supabaseUrl !== 'your_supabase_url' &&
  supabaseUrl !== 'your_supabase_project_url' &&
  supabaseAnonKey !== 'your_supabase_anon_key'
);

let _supabase: SupabaseClient | null = null;

if (isSupabaseConfigured) {
  _supabase = createClient(supabaseUrl!, supabaseAnonKey!, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
    global: {
      headers: {
        'X-Client-Info': 'bar-os-app@1.0.0',
      },
    },
  });
}

export const supabase: SupabaseClient | null = _supabase;

if (!isSupabaseConfigured && typeof window !== 'undefined') {
  console.warn(
    '[Supabase] Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file. ' +
    'Without these, the application runs in local demo mode.'
  );
}
