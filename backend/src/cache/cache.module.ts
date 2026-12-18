import { Global, Module } from '@nestjs/common';
import { CacheService } from './cache.service';
import { ICacheProvider } from './cache-provider.interface';

@Global()
@Module({
  providers: [CacheService],
  exports: [CacheService, ICacheProvider],
})
export class CacheModule {}
