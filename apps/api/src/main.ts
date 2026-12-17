import { NestFactory } from '@nestjs/core';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';

import { AppModule } from './app.module';
import { PrismaService } from './prisma/prisma.service';
import { ensureLiveAdministrator } from './bootstrap/live-admin';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log', 'debug'],
    rawBody: true,
  });
  // Render terminates TLS in front of Express; trust only that single proxy
  // hop so per-client throttles use the actual visitor IP.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);

  const configService = app.get(ConfigService);
  const nodeEnv = configService.get<string>('NODE_ENV', 'development');
  const defaultCorsOrigins =
    nodeEnv === 'production'
      ? 'https://cityriders.onrender.com,https://cityriders-demo.onrender.com'
      : 'http://localhost:3000';
  const corsOrigins = (configService.get<string>('CORS_ORIGINS')?.trim() || defaultCorsOrigins)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (corsOrigins.length === 0) {
    throw new Error('CORS_ORIGINS must contain at least one origin.');
  }

  if (nodeEnv === 'production') {
    const prisma = app.get(PrismaService);
    if (await ensureLiveAdministrator(prisma, configService)) {
      console.log('[Startup] Live administrator bootstrap completed: administrator ensured.');
    } else {
      console.warn('[Startup] Live administrator bootstrap skipped: required admin environment variables are missing.');
    }
  } else {
    console.log('[Startup] Live administrator bootstrap skipped: NODE_ENV is not production.');
  }
  const portValue = configService.get<string>('PORT') ?? configService.get<string>('API_PORT', '4000');
  const port = Number(portValue);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid API port: ${portValue}`);
  }

  // Security
  app.use(helmet());

  // CORS
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    maxAge: 86_400,
  });

  // Global prefix + versioning
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  // Global pipes
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // OpenAPI (Swagger)
  if (nodeEnv !== 'production') {
    const doc = new DocumentBuilder()
      .setTitle('CityRider API')
      .setDescription('Logistics Management System — REST API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, doc));
  }

  await app.listen(port, '0.0.0.0');
  console.log(`🚀 API running on http://localhost:${port}/api/v1`);
  if (nodeEnv !== 'production') {
    console.log(`📄 Swagger docs: http://localhost:${port}/api/docs`);
  }
}

bootstrap();
