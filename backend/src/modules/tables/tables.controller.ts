import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/guards/auth.guard';
import type { AuthUser } from '../../common/guards/auth.guard';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';
import { CreateTableDto, UpdateTableDto } from './dto/table.dto';
import { TablesService } from './tables.service';

@ApiTags('tables')
@ApiBearerAuth()
@Controller('restaurants/:restaurantId/tables')
export class TablesController {
  constructor(private readonly tablesService: TablesService) {}

  @Get()
  async list(@Param('restaurantId') restaurantId: string, @Query('includeInactive') includeInactive: string, @Req() req: AuthenticatedRequest) {
    const includeInactiveFlag = includeInactive === 'true';
    return this.tablesService.list(restaurantId, includeInactiveFlag, req.headers.authorization!);
  }

  @Post()
  @Roles('MANAGER')
  async create(@Param('restaurantId') restaurantId: string, @Body() body: CreateTableDto, @Req() req: AuthenticatedRequest) {
    return this.tablesService.create(restaurantId, body, req.headers.authorization!);
  }

  @Patch(':tableId')
  @Roles('MANAGER')
  async update(@Param('restaurantId') restaurantId: string, @Param('tableId') tableId: string, @Body() body: UpdateTableDto, @Req() req: AuthenticatedRequest) {
    return this.tablesService.update(restaurantId, tableId, body, req.headers.authorization!);
  }

  /** Rotate the table QR token (invalidates printed codes). Manager only. */
  @Post(':tableId/rotate-qr')
  @Roles('MANAGER')
  async rotateQr(@Param('restaurantId') restaurantId: string, @Param('tableId') tableId: string, @Req() req: AuthenticatedRequest, @CurrentUser() caller: AuthUser) {
    return this.tablesService.rotateQr(restaurantId, tableId, req.headers.authorization!, caller.id, caller.email ?? 'Manager');
  }

  @Delete(':tableId')
  @Roles('MANAGER')
  async remove(@Param('restaurantId') restaurantId: string, @Param('tableId') tableId: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.delete(restaurantId, tableId, req.headers.authorization!);
  }
}
