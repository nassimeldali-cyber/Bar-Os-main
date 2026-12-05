import { createClient } from '@supabase/supabase-js';

export async function GET(): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return Response.json(
      {
        ok: false,
        service: 'bar-os-backend',
        supabaseConfigured: false,
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
    });

    const { error } = await supabase
      .from('categories')
      .select('id', { count: 'exact', head: true });

    if (error) {
      console.error('[api/health] Supabase health check error:', error.message);
      return Response.json(
        {
          ok: false,
          service: 'bar-os-backend',
          supabaseConfigured: true,
          error: error.message,
          timestamp: new Date().toISOString(),
        },
        { status: 502 }
      );
    }

    return Response.json({
      ok: true,
      service: 'bar-os-backend',
      supabaseConfigured: true,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error('[api/health] Unexpected error:', err);
    return Response.json(
      {
        ok: false,
        service: 'bar-os-backend',
        error: err?.message || 'Internal error',
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}
