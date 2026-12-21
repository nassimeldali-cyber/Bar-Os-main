import { Global, Module, Inject } from '@nestjs/common';
import { SupabaseCacheService } from './supabase-cache.service';
import { ICACHE_PROVIDER } from './cache-provider.interface';

@Global()
@Module({
  providers: [SupabaseCacheService, { provide: ICACHE_PROVIDER, useExisting: SupabaseCacheService }],
  exports: [SupabaseCacheService, ICACHE_PROVIDER],
})
export class CacheModule {}
