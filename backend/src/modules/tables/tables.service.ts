import { Injectable, Inject, BadRequestException, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../../database/supabase.service';
import type { ICacheProvider } from '../../cache/cache-provider.interface';
import { ICACHE_PROVIDER } from '../../cache/cache-provider.interface';
import { unwrap } from '../../common/supabase.helpers';
import { CreateTableDto, UpdateTableDto } from './dto/table.dto';

/**
 * TablesService - Business logic for table management
 * Single Responsibility: Handle table CRUD operations and caching
 * Dependency Inversion: Depends on ICacheProvider abstraction
 */
@Injectable()
export class TablesService {
  constructor(
    private readonly supabase: SupabaseService,
    @Inject(ICACHE_PROVIDER) private readonly cache: ICacheProvider,
  ) {}

  /**
   * Get all tables for a restaurant
   */
  async list(restaurantId: string, includeInactive: boolean, token: string) {
    const cacheKey = this.cache.tablesKey(restaurantId, includeInactive);
    const cached = await this.cache.get<any[]>(cacheKey);
    if (cached) return cached;

    const sb = this.supabase.userClient(token);
    let q = sb.from('tables').select('*').eq('restaurant_id', restaurantId).order('table_number');
    if (!includeInactive) q = q.eq('is_active', true);
    const data = unwrap(await q);
    await this.cache.set(cacheKey, data, 120); // 2 minutes cache
    return data;
  }

  /**
   * Create a new table
   */
  async create(restaurantId: string, dto: CreateTableDto, token: string) {
    const sb = this.supabase.userClient(token);
    const { table_number, zone, capacity, is_active } = dto;
    const row = { restaurant_id: restaurantId, table_number, zone, capacity, is_active: is_active ?? true };
    const data = unwrap(await sb.from('tables').insert(row).select().single());
    await this.invalidateCache(restaurantId);
    return data;
  }

  /**
   * Update an existing table
   */
  async update(restaurantId: string, tableId: string, dto: UpdateTableDto, token: string) {
    const sb = this.supabase.userClient(token);
    const { table_number, zone, capacity, is_active } = dto;
    const data = unwrap(
      await sb
        .from('tables')
        .update({ table_number, zone, capacity, is_active, updated_at: new Date().toISOString() })
        .eq('id', tableId)
        .eq('restaurant_id', restaurantId)
        .select()
        .single(),
      'Table not found',
    );
    await this.invalidateCache(restaurantId);
    return data;
  }

  /**
   * Rotate QR token for a table
   */
  async rotateQr(restaurantId: string, tableId: string, token: string, actorId?: string, actorName?: string) {
    const sb = this.supabase.userClient(token);
    const data = unwrap(
      await sb
        .from('tables')
        .update({ qr_token: crypto.randomUUID(), updated_at: new Date().toISOString() })
        .eq('id', tableId)
        .eq('restaurant_id', restaurantId)
        .select()
        .single(),
      'Table not found',
    );
    await this.invalidateCache(restaurantId);
    await this.logAudit(restaurantId, 'ROTATE_QR_TOKEN', 'TABLE', tableId, { tableId }, actorId, actorName);
    return data;
  }

  /**
   * Append an audit log entry for a table operation.
   */
  private async logAudit(
    restaurantId: string,
    action: string,
    entityType: string,
    entityId: string,
    details: Record<string, unknown>,
    userId?: string,
    userName?: string,
  ) {
    const sb = this.supabase.userClient();
    await sb.from('audit_logs').insert({
      restaurant_id: restaurantId,
      user_id: userId || null,
      user_name: userName ?? 'Manager',
      action,
      entity_type: entityType,
      entity_id: entityId,
      details,
      created_at: new Date().toISOString(),
    });
  }

  /**
   * Delete a table
   */
  async delete(restaurantId: string, tableId: string, token: string) {
    const sb = this.supabase.userClient(token);
    unwrap(await sb.from('tables').delete().eq('id', tableId).eq('restaurant_id', restaurantId).select('id').single(), 'Table not found');
    await this.invalidateCache(restaurantId);
    return { deleted: true };
  }

  /**
   * Invalidate all table-related cache keys
   */
  private async invalidateCache(restaurantId: string) {
    await this.cache.del(this.cache.menuKey(restaurantId));
    await this.cache.del(this.cache.tablesKey(restaurantId, false));
    await this.cache.del(this.cache.tablesKey(restaurantId, true));
  }
}
