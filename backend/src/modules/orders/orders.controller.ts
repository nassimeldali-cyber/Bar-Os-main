import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/guards/auth.guard';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';
import { OrdersService } from './orders.service';
import { UpdateOrderStatusDto } from './dto/order.dto';

@ApiTags('orders')
@ApiBearerAuth()
@Controller()
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get('restaurants/:restaurantId/orders')
  @Roles('MANAGER', 'SERVER')
  async list(
    @Param('restaurantId') restaurantId: string,
    @Query('session_id') sessionId: string,
    @Query('status') status: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.ordersService.list(restaurantId, sessionId, status, req.headers.authorization);
  }

  @Get('orders/:orderId')
  @Roles('MANAGER', 'SERVER')
  async get(@Param('orderId') orderId: string, @Req() req: AuthenticatedRequest) {
    return this.ordersService.get(orderId, req.headers.authorization);
  }

  /** Status transition — validated server-side by staff_update_order_status RPC. */
  @Patch('orders/:orderId/status')
  @Roles('MANAGER', 'SERVER')
  async updateStatus(
    @Param('orderId') orderId: string,
    @Body() body: UpdateOrderStatusDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.ordersService.updateStatus(orderId, body.status, req.headers.authorization);
  }

  /** Manual POS transmission — staff_transmit_order_to_pos RPC. */
  @Post('orders/:orderId/transmit')
  @Roles('MANAGER', 'SERVER')
  async transmit(@Param('orderId') orderId: string, @Req() req: AuthenticatedRequest) {
    return this.ordersService.transmit(orderId, req.headers.authorization);
  }
}
