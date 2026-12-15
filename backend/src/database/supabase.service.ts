import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Injectable, UnauthorizedException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Centralized Supabase access.
 *
 * - userClient(authorization): creates a client bound to the CALLER's JWT.
 *   All PostgREST/RPC calls run under that user's identity, so PostgreSQL
 *   RLS + SECURITY DEFINER RPCs enforce authorization exactly as they do
 *   for the browser. The service-role key is NEVER used here.
 * - adminClient(): service-role client, restricted to operations that
 *   genuinely require it (e.g. auth.admin.createUser for staff onboarding).
 */
@Injectable()
export class SupabaseService {
  private readonly url: string;
  private readonly anonKey: string;
  private _admin: SupabaseClient | null = null;

  constructor(private readonly config: ConfigService) {
    this.url = this.config.get<string>('app.supabaseUrl') ?? '';
    this.anonKey = this.config.get<string>('app.supabaseAnonKey') ?? '';
    if (!this.url || !this.anonKey) {
      throw new ServiceUnavailableException('Supabase is not configured (SUPABASE_URL / SUPABASE_ANON_KEY).');
    }
  }

  /** User-scoped client: RLS applies with the caller's identity. */
  userClient(authorization?: string): SupabaseClient {
    return createClient(this.url, this.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: authorization ? { headers: { Authorization: authorization } } : {},
    });
  }

  /** Verify a bearer token and return the Supabase auth user id. */
  async verifyUser(authorization?: string): Promise<{ id: string; email?: string }> {
    if (!authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing Bearer token.');
    }
    const sb = this.userClient(authorization);
    const { data, error } = await sb.auth.getUser();
    if (error || !data?.user) throw new UnauthorizedException('Invalid or expired session.');
    return { id: data.user.id, email: data.user.email };
  }

  /** Service-role client — use ONLY for admin auth operations. */
  adminClient(): SupabaseClient {
    if (!this._admin) {
      const key = this.config.get<string>('app.supabaseServiceRoleKey');
      if (!key) throw new ServiceUnavailableException('SUPABASE_SERVICE_ROLE_KEY is not configured.');
      this._admin = createClient(this.url, key, { auth: { persistSession: false } });
    }
    return this._admin;
  }
}
