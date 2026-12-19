import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/guards/auth.guard';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';
import { CategoriesService } from './categories.service';

@ApiTags('categories')
@ApiBearerAuth()
@Controller('restaurants/:restaurantId/categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  async list(@Param('restaurantId') restaurantId: string, @Req() req: AuthenticatedRequest) {
    return this.categoriesService.list(restaurantId, req.headers.authorization!);
  }

  @Post()
  @Roles('MANAGER')
  async create(@Param('restaurantId') restaurantId: string, @Body() body: CreateCategoryDto, @Req() req: AuthenticatedRequest) {
    return this.categoriesService.create(restaurantId, body, req.headers.authorization!);
  }

  @Patch(':categoryId')
  @Roles('MANAGER')
  async update(@Param('restaurantId') restaurantId: string, @Param('categoryId') categoryId: string, @Body() body: UpdateCategoryDto, @Req() req: AuthenticatedRequest) {
    return this.categoriesService.update(restaurantId, categoryId, body, req.headers.authorization!);
  }

  @Delete(':categoryId')
  @Roles('MANAGER')
  async remove(@Param('restaurantId') restaurantId: string, @Param('categoryId') categoryId: string, @Req() req: AuthenticatedRequest) {
    return this.categoriesService.delete(restaurantId, categoryId, req.headers.authorization!);
  }
}
