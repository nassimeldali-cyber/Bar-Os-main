import { createClient } from '@supabase/supabase-js';

export async function POST(request: Request): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseAnonKey =
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return Response.json({ error: 'Supabase is not configured on the server.' }, { status: 503 });
  }
  if (!serviceRoleKey) {
    return Response.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY is missing in Vercel environment variables.' },
      { status: 503 }
    );
  }

  const authHeader = request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return Response.json({ error: 'Missing Authorization Bearer token.' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      restaurantId?: string;
      username?: string;
      fullName?: string;
      email?: string;
      password?: string;
    };

    const restaurantId = body?.restaurantId?.trim();
    const username = body?.username?.trim().toUpperCase();
    const fullName = body?.fullName?.trim();
    const email = body?.email?.trim().toLowerCase();
    const password = body?.password;

    if (!restaurantId || !username || !fullName || !email || !password || password.length < 8) {
      return Response.json(
        { error: 'restaurantId, username, fullName, email, and password (min 8 chars) are required.' },
        { status: 400 }
      );
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: authHeader } },
    });

    const { data: callerAuth, error: authErr } = await userClient.auth.getUser();
    if (authErr || !callerAuth?.user) {
      return Response.json({ error: 'Invalid or expired session.' }, { status: 401 });
    }

    const { data: callerMembership } = await userClient
      .from('restaurant_users')
      .select('role')
      .eq('restaurant_id', restaurantId)
      .eq('user_id', callerAuth.user.id)
      .single();

    if (!callerMembership || callerMembership.role !== 'MANAGER') {
      return Response.json({ error: 'Manager access required for this restaurant.' }, { status: 403 });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        username,
        role: 'SERVER',
      },
    });

    if (createErr || !created?.user) {
      console.error('[api/staff] createUser failed:', createErr?.message);
      return Response.json(
        { error: createErr?.message || 'Failed to create auth user.' },
        { status: 400 }
      );
    }

    const userId = created.user.id;
    const { data: profile, error: profErr } = await admin
      .from('profiles')
      .upsert({
        id: userId,
        email,
        full_name: fullName,
        username,
        role: 'SERVER',
        is_active: true,
      })
      .select('*')
      .single();

    if (profErr) {
      console.error('[api/staff] profile upsert failed:', profErr.message);
      return Response.json({ error: profErr.message }, { status: 500 });
    }

    await admin.from('restaurant_users').upsert(
      {
        restaurant_id: restaurantId,
        user_id: userId,
        role: 'SERVER',
      },
      { onConflict: 'restaurant_id,user_id' }
    );

    await admin.from('audit_logs').insert({
      restaurant_id: restaurantId,
      user_id: callerAuth.user.id,
      user_name: callerAuth.user.email || 'Manager',
      action: 'CREATE_SERVER',
      entity_type: 'PROFILE',
      entity_id: userId,
      details: { username, fullName, email },
    });

    return Response.json({ profile }, { status: 201 });
  } catch (err: any) {
    console.error('[api/staff] Unexpected error:', err);
    return Response.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}
