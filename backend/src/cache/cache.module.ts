import { Global, Module, Inject } from '@nestjs/common';
import { CacheService } from './cache.service';
import { ICACHE_PROVIDER } from './cache-provider.interface';

@Global()
@Module({
  providers: [CacheService, { provide: ICACHE_PROVIDER, useClass: CacheService }],
  exports: [CacheService, ICACHE_PROVIDER],
})
export class CacheModule {}
