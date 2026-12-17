import { randomUUID } from 'node:crypto';
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiConsumes } from '@nestjs/swagger';
import { UseInterceptors, UploadedFile } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { SupabaseService } from '../../database/supabase.service';
import { CacheService } from '../../cache/cache.service';
import { CurrentUser, Roles } from '../../common/guards/auth.guard';
import type { AuthUser } from '../../common/guards/auth.guard';
import { unwrap } from '../../common/supabase.helpers';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';
import { CreateTableDto, UpdateTableDto } from './dto/table.dto';

@ApiTags('tables')
@ApiBearerAuth()
@Controller('restaurants/:restaurantId/tables')
export class TablesController {
  constructor(private readonly supabase: SupabaseService, private readonly cache: CacheService) {}

  @Get()
  async list(@Param('restaurantId') restaurantId: string, @Query('includeInactive') includeInactive: string, @Req() req: AuthenticatedRequest) {
    const includeInactiveFlag = includeInactive === 'true';
    const cacheKey = this.cache.tablesKey(restaurantId, includeInactiveFlag);
    const cached = await this.cache.get<any[]>(cacheKey);
    if (cached) return cached;

    const sb = this.supabase.userClient(req.headers.authorization);
    let q = sb.from('tables').select('*').eq('restaurant_id', restaurantId).order('table_number');
    if (!includeInactiveFlag) q = q.eq('is_active', true);
    const data = unwrap(await q);
    await this.cache.set(cacheKey, data, 120); // 2 minutes cache (tables change more frequently)
    return data;
  }

  @Post()
  @Roles('MANAGER')
  async create(@Param('restaurantId') restaurantId: string, @Body() body: CreateTableDto, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    const { table_number, zone, capacity, is_active } = body;
    const row = { restaurant_id: restaurantId, table_number, zone, capacity, is_active: is_active ?? true };
    const data = unwrap(await sb.from('tables').insert(row).select().single());
    await this.cache.del(this.cache.menuKey(restaurantId));
    await this.cache.del(this.cache.tablesKey(restaurantId, false));
    await this.cache.del(this.cache.tablesKey(restaurantId, true));
    return data;
  }

  @Patch(':tableId')
  @Roles('MANAGER')
  async update(@Param('restaurantId') restaurantId: string, @Param('tableId') tableId: string, @Body() body: UpdateTableDto, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    const { table_number, zone, capacity, is_active } = body;
    const data = unwrap(
      await sb.from('tables').update({ table_number, zone, capacity, is_active, updated_at: new Date().toISOString() }).eq('id', tableId).eq('restaurant_id', restaurantId).select().single(),
      'Table not found',
    );
    await this.cache.del(this.cache.menuKey(restaurantId));
    await this.cache.del(this.cache.tablesKey(restaurantId, false));
    await this.cache.del(this.cache.tablesKey(restaurantId, true));
    return data;
  }

  /** Rotate the table QR token (invalidates printed codes). Manager only. */
  @Post(':tableId/rotate-qr')
  @Roles('MANAGER')
  async rotateQr(@Param('restaurantId') restaurantId: string, @Param('tableId') tableId: string, @Req() req: AuthenticatedRequest, @CurrentUser() caller: AuthUser) {
    const sb = this.supabase.userClient(req.headers.authorization);
    const newToken = randomUUID();
    const data = unwrap(
      await sb.from('tables').update({ qr_token: newToken, updated_at: new Date().toISOString() })
        .eq('id', tableId).eq('restaurant_id', restaurantId).select().single(),
      'Table not found',
    );
    await sb.from('audit_logs').insert({
      restaurant_id: restaurantId,
      user_id: caller.id,
      user_name: caller.email ?? 'Manager',
      action: 'ROTATE_QR_TOKEN',
      entity_type: 'TABLE',
      entity_id: tableId,
      details: { tableId },
    });
    await this.cache.del(this.cache.menuKey(restaurantId));
    await this.cache.del(this.cache.tablesKey(restaurantId, false));
    await this.cache.del(this.cache.tablesKey(restaurantId, true));
    return data;
  }

  @Delete(':tableId')
  @Roles('MANAGER')
  async remove(@Param('restaurantId') restaurantId: string, @Param('tableId') tableId: string, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    unwrap(await sb.from('tables').delete().eq('id', tableId).eq('restaurant_id', restaurantId).select('id').single(), 'Table not found');
    await this.cache.del(this.cache.menuKey(restaurantId));
    await this.cache.del(this.cache.tablesKey(restaurantId, false));
    await this.cache.del(this.cache.tablesKey(restaurantId, true));
    return { deleted: true };
  }
}
