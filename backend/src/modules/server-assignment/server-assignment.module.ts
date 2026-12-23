import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { ServerAssignmentController } from './server-assignment.controller';
import { ServerAssignmentService } from './server-assignment.service';

@Module({
  imports: [DatabaseModule],
  controllers: [ServerAssignmentController],
  providers: [ServerAssignmentService],
  exports: [ServerAssignmentService],
})
export class ServerAssignmentModule {}