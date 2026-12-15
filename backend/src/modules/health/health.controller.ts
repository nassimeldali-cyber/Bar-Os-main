import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/guards/auth.guard';
import { SupabaseService } from '../../database/supabase.service';
import { CacheService } from '../../cache/cache.service';

@Controller('health')
export class HealthController {
  constructor(private readonly supabase: SupabaseService, private readonly cache: CacheService) {}

  @Public()
  @Get()
  async check() {
    let db = false;
    try {
      const sb = this.supabase.userClient();
      // categories is readable by anon under RLS — a connectivity + RLS probe.
      const { error } = await sb.from('categories').select('id').limit(1);
      db = !error;
    } catch {
      db = false;
    }
    const redis = await this.cache.ping();
    return {
      status: db ? 'ok' : 'degraded',
      database: db ? 'up' : 'down',
      redis: this.cache.enabled ? (redis ? 'up' : 'down') : 'disabled',
      timestamp: new Date().toISOString(),
    };
  }
}
