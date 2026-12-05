import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

export async function POST(request: Request): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseAnonKey =
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return Response.json({ error: 'Supabase is not configured on the server.' }, { status: 503 });
  }

  const authHeader = request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return Response.json({ error: 'Missing Authorization Bearer token.' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { tableId?: string };
    const tableId = body?.tableId?.trim();
    if (!tableId) {
      return Response.json({ error: 'tableId is required.' }, { status: 400 });
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) {
      return Response.json({ error: 'Invalid or expired session.' }, { status: 401 });
    }

    const { data: profile } = await userClient
      .from('profiles')
      .select('id, role, full_name, is_active')
      .eq('id', userData.user.id)
      .single();

    if (!profile || !profile.is_active || profile.role !== 'MANAGER') {
      return Response.json({ error: 'Manager role required.' }, { status: 403 });
    }

    const newQrToken = randomUUID();
    const { data: updatedTable, error: updateErr } = await userClient
      .from('tables')
      .update({ qr_token: newQrToken, updated_at: new Date().toISOString() })
      .eq('id', tableId)
      .select('*')
      .single();

    if (updateErr || !updatedTable) {
      console.error('[api/qr-rotate] Failed to rotate QR token:', updateErr?.message);
      return Response.json(
        { error: updateErr?.message || 'Unable to rotate QR token.' },
        { status: 400 }
      );
    }

    await userClient.from('audit_logs').insert({
      restaurant_id: updatedTable.restaurant_id,
      user_id: profile.id,
      user_name: profile.full_name,
      action: 'ROTATE_QR_TOKEN',
      entity_type: 'TABLE',
      entity_id: tableId,
      details: { tableNumber: updatedTable.table_number },
    });

    return Response.json({ table: updatedTable }, { status: 200 });
  } catch (err: any) {
    console.error('[api/qr-rotate] Unexpected error:', err);
    return Response.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}
