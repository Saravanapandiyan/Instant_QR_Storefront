import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import * as express from 'express';
import * as path from 'path';
import { createLicenseGuard } from './common/license/appkodes-license';
import { assertProductionSecrets, isProduction } from './common/config/secrets';

async function bootstrap() {
  assertProductionSecrets();
  // rawBody: Stripe webhooks are verified against the exact bytes Stripe sent
  const app = await NestFactory.create<import('@nestjs/platform-express').NestExpressApplication>(AppModule, {
    rawBody: true,
  });

  // Behind nginx / a load balancer: take the visitor's address from the proxy, never from a
  // header the visitor writes themselves (rate limits rely on it). TRUST_PROXY: hops or a subnet.
  const trustProxy = process.env.TRUST_PROXY ?? 'loopback';
  app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);

  // 1. CORS: the listed sites only (comma separated CORS_ORIGINS); without the list any site may
  //    call the API, which is only acceptable while developing.
  const allowed = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (!allowed.length && isProduction()) {
    console.warn('⚠️  CORS_ORIGINS is not set: any website may call this API. Set it to your app addresses.');
  }
  app.enableCors({
    origin: allowed.length ? allowed : true,
    credentials: true,
  });

  // Basic security headers on every API answer
  app.use((_req: express.Request, res: express.Response, next: express.NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.removeHeader('X-Powered-By');
    next();
  });

  // AppKodes Store License Enforcement Middleware
  const licenseGuard = createLicenseGuard({
    productId: 'instant-qr-storefront',
    version: '1.0.0',
    onInvalid: (result) => {
      console.error(`🚨 AppKodes License invalid: ${result.message}`);
    },
  });
  app.use(licenseGuard.middleware());

  app.use(
    '/uploads',
    express.static(path.join(process.cwd(), 'uploads'), {
      setHeaders: (res: express.Response) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        // Uploaded files are pictures: never let one run as a page or script, whatever it contains
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
      },
    })
  );

  // 2. Set global API route prefix
  app.setGlobalPrefix('api/v1');

  // 2. Enable automatic data validation across all endpoints
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Strip out any properties not in the DTO
      forbidNonWhitelisted: true, // Throw an error if extra properties are sent
      transform: true, // Automatically transform payloads to DTO instances
    }),
  );

  // 3. Configure Swagger Interactive API Documentation
  const config = new DocumentBuilder()
    .setTitle('InstaDine API')
    .setDescription('Multi-restaurant in-store QR ordering platform API')
    .setVersion('1.0')
    .addTag('auth', 'Restaurant owner authentication & profile')
    .addTag('restaurants', 'Restaurant management & public storefront endpoints')
    .addBearerAuth()
    .build();

  // API docs: always while developing; in production only when ENABLE_SWAGGER=true
  const showDocs = !isProduction() || process.env.ENABLE_SWAGGER === 'true';
  if (showDocs) {
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  // 4. Start listening on port 3000
  const port = process.env.PORT ?? 3000;
  await app.listen(port, '0.0.0.0');
  console.log(`🚀 API is running on: http://0.0.0.0:${port}/api/v1`);
  if (showDocs) console.log(`📚 Swagger Docs available at: http://localhost:${port}/api/docs`);
}

void bootstrap();
