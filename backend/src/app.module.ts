import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import configuration from './config/configuration';
import { DatabaseModule } from './database/database.module';
import { CacheModule } from './cache/cache.module';
import { JwtAuthGuard, RolesGuard } from './common/guards/auth.guard';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { RestaurantsModule } from './modules/restaurants/restaurants.module';
import { TablesModule } from './modules/tables/tables.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { ProductsModule } from './modules/products/products.module';
import { TableSessionsModule } from './modules/table-sessions/table-sessions.module';
import { OrdersModule } from './modules/orders/orders.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ServiceRequestsModule } from './modules/service-requests/service-requests.module';
import { ServerAssignmentModule } from './modules/server-assignment/server-assignment.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { StaffModule } from './modules/staff/staff.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { UploadModule } from './modules/upload/upload.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    // Multiple rate limit tiers:
    // - Global baseline: 300 req/min per IP
    // - Auth endpoints: 10 req/min per IP (prevent brute force)
    // - Staff creation: 5 req/hour per IP (prevent abuse)
    ThrottlerModule.forRoot([
      {
        ttl: 60_000, // 1 minute
        limit: 300, // 300 requests per minute
      },
      {
        name: 'auth',
        ttl: 60_000, // 1 minute
        limit: 10, // 10 requests per minute for auth endpoints
      },
      {
        name: 'strict',
        ttl: 3600_000, // 1 hour
        limit: 5, // 5 requests per hour for sensitive operations
      },
    ]),
    DatabaseModule,
    CacheModule,
    HealthModule,
    AuthModule,
    RestaurantsModule,
    TablesModule,
    CategoriesModule,
    ProductsModule,
    TableSessionsModule,
    OrdersModule,
    PaymentsModule,
    ServiceRequestsModule,
    ServerAssignmentModule,
    NotificationsModule,
    DashboardModule,
    StaffModule,
    AuditLogsModule,
    UploadModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
