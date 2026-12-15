import { Module } from '@nestjs/common';
import { TableSessionsController } from './table-sessions.controller';

@Module({ controllers: [TableSessionsController] })
export class TableSessionsModule {}
