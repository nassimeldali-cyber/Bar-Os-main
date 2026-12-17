import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../../database/supabase.service';
import { CacheService } from '../../cache/cache.service';
import { Roles } from '../../common/guards/auth.guard';
import { unwrap } from '../../common/supabase.helpers';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';

@ApiTags('categories')
@ApiBearerAuth()
@Controller('restaurants/:restaurantId/categories')
export class CategoriesController {
  constructor(private readonly supabase: SupabaseService, private readonly cache: CacheService) {}

  @Get()
  async list(@Param('restaurantId') restaurantId: string, @Req() req: AuthenticatedRequest) {
    const cacheKey = this.cache.categoriesKey(restaurantId);
    const cached = await this.cache.get<any[]>(cacheKey);
    if (cached) return cached;

    const sb = this.supabase.userClient(req.headers.authorization);
    const data = unwrap(await sb.from('categories').select('*').eq('restaurant_id', restaurantId).order('display_order'));
    await this.cache.set(cacheKey, data, 300); // 5 minutes cache
    return data;
  }

  @Post()
  @Roles('MANAGER')
  async create(@Param('restaurantId') restaurantId: string, @Body() body: CreateCategoryDto, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    const { name, icon, section, display_order, is_active } = body;
    const data = unwrap(
      await sb.from('categories').insert({ restaurant_id: restaurantId, name, icon, section, display_order, is_active: is_active ?? true }).select().single(),
    );
    await this.cache.del(this.cache.menuKey(restaurantId));
    await this.cache.del(this.cache.categoriesKey(restaurantId));
    return data;
  }

  @Patch(':categoryId')
  @Roles('MANAGER')
  async update(@Param('restaurantId') restaurantId: string, @Param('categoryId') categoryId: string, @Body() body: UpdateCategoryDto, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    const { name, icon, section, display_order, is_active } = body;
    const data = unwrap(
      await sb.from('categories').update({ name, icon, section, display_order, is_active }).eq('id', categoryId).eq('restaurant_id', restaurantId).select().single(),
      'Category not found',
    );
    await this.cache.del(this.cache.menuKey(restaurantId));
    await this.cache.del(this.cache.categoriesKey(restaurantId));
    return data;
  }

  @Delete(':categoryId')
  @Roles('MANAGER')
  async remove(@Param('restaurantId') restaurantId: string, @Param('categoryId') categoryId: string, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    unwrap(await sb.from('categories').delete().eq('id', categoryId).eq('restaurant_id', restaurantId).select('id').single(), 'Category not found');
    await this.cache.del(this.cache.menuKey(restaurantId));
    await this.cache.del(this.cache.categoriesKey(restaurantId));
    return { deleted: true };
  }
}
