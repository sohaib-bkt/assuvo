import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { StorageService } from './storage/storage.service';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  const config = app.get(ConfigService);

  app.enableCors({
    origin: config.get<string>('WEB_URL') ?? 'http://localhost:3000',
    credentials: true,
  });

  app.setGlobalPrefix('api');

  // Serve uploaded client documents at /files/<key> so brokers and clients can
  // view documents while validating/correcting dossiers. Keys are opaque UUIDs.
  const storage = app.get(StorageService);
  app.useStaticAssets(storage.uploadRoot, { prefix: '/files' });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  if (config.get<string>('NODE_ENV') !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Assuvo API')
      .setDescription('AI Insurance Sales & Onboarding Platform')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = config.get<number>('PORT') ?? 3001;
  await app.listen(port);
  console.log(`Assuvo API running on http://localhost:${port}/api`);
}

void bootstrap();