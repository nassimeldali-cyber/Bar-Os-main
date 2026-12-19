import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { SecurityInterceptor } from './common/interceptors/security.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: ['log', 'warn', 'error'] });
  const config = app.get(ConfigService);
  const port = config.get<number>('app.port', 3001);
  const frontendUrl = config.get<string>('app.frontendUrl', 'http://localhost:3000');
  const isProduction = config.get<string>('app.nodeEnv') === 'production';

  // Enhanced Helmet security headers
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          mediaSrc: ["'self'"],
          frameSrc: ["'none'"],
        },
      },
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
      noSniff: true,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      xDownloadOptions: true,
      xFrameOptions: { action: 'deny' },
      xPermittedCrossDomainPolicies: false,
    })
  );

  // CORS with strict configuration
  const allowedOrigins = isProduction
    ? [frontendUrl]
    : [frontendUrl, 'http://localhost:3000', 'http://localhost:3002', 'http://localhost:5173'];

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 3600,
  });

  // API versioning
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  app.setGlobalPrefix('api');

  // Strict validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    })
  );

  // Global error filter
  app.useGlobalFilters(new HttpExceptionFilter());

  // Security interceptor (request ID, rate limit headers, etc.)
  app.useGlobalInterceptors(new LoggingInterceptor(), new SecurityInterceptor());

  // Request size limit
  app.use((req, res, next) => {
    const maxSize = 10 * 1024 * 1024; // 10MB
    if (req.headers['content-length'] && parseInt(req.headers['content-length']) > maxSize) {
      return res.status(413).json({ error: 'Payload too large', maxSize: '10MB' });
    }
    next();
  });

  // Disable Swagger in production
  if (!isProduction) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('BarLounge SaaS API')
      .setDescription('Restaurant ordering & service management API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const doc = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, doc);
  }

  await app.listen(port);
  Logger.log(`BarLounge API listening on http://localhost:${port}/api`, 'Bootstrap');
  Logger.log(`Environment: ${isProduction ? 'production' : 'development'}`, 'Bootstrap');
}
void bootstrap();
