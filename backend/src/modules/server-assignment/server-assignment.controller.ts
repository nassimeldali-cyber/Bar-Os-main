import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/guards/auth.guard';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';
import { ServerAssignmentService } from './server-assignment.service';

@ApiTags('server-assignments')
@ApiBearerAuth()
@Controller()
export class ServerAssignmentController {
  constructor(private readonly service: ServerAssignmentService) {}

  @Post('restaurants/:restaurantId/service-requests/:requestId/assign')
  @Roles('MANAGER')
  async assign(@Param('restaurantId') restaurantId: string, @Param('requestId') requestId: string, @Req() req: AuthenticatedRequest) {
    return this.service.assign(restaurantId, requestId, req.headers.authorization);
  }

  @Post('restaurants/:restaurantId/service-requests/:requestId/reassign')
  @Roles('MANAGER')
  async reassign(@Param('restaurantId') restaurantId: string, @Param('requestId') requestId: string, @Req() req: AuthenticatedRequest) {
    return this.service.reassign(restaurantId, requestId, req.headers.authorization);
  }

  @Post('service-assignments/:assignmentId/acknowledge')
  @Roles('MANAGER', 'SERVER')
  async acknowledge(@Param('assignmentId') assignmentId: string, @Req() req: AuthenticatedRequest) {
    return this.service.acknowledge(assignmentId, req.headers.authorization);
  }

  @Post('service-assignments/:assignmentId/complete')
  @Roles('MANAGER', 'SERVER')
  async complete(@Param('assignmentId') assignmentId: string, @Req() req: AuthenticatedRequest) {
    return this.service.complete(assignmentId, req.headers.authorization);
  }

  @Get('restaurants/:restaurantId/service-assignments')
  @Roles('MANAGER', 'SERVER')
  async list(@Param('restaurantId') restaurantId: string, @Req() req: AuthenticatedRequest) {
    return this.service.list(restaurantId, undefined, req.headers.authorization);
  }

  @Post('internal/service-assignments/process-timeouts')
  async processTimeouts() {
    return this.service.processTimeouts();
  }
}