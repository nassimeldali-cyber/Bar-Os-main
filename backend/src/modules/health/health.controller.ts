import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/guards/auth.guard';
import { SupabaseService } from '../../database/supabase.service';
import { SupabaseCacheService } from '../../cache/supabase-cache.service';

@Controller('health')
export class HealthController {
  constructor(private readonly supabase: SupabaseService, private readonly cache: SupabaseCacheService) {}

  @Public()
  @Get()
  async check() {
    let db = false;
    try {
      const sb = this.supabase.userClient();
      const { error } = await sb.from('categories').select('id').limit(1);
      db = !error;
    } catch {
      db = false;
    }

    const cache = await this.cache.ping();
    return {
      status: db ? 'ok' : 'degraded',
      database: db ? 'up' : 'down',
      cache: cache ? 'up' : 'down',
      timestamp: new Date().toISOString(),
    };
  }
}
