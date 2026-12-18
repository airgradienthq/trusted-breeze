import { Logger } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import appConfig from './config/app.config';
import { setupSwagger } from './config/swagger.config';

process.env.TZ = 'UTC';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const settings = app.get<ConfigType<typeof appConfig>>(appConfig.KEY);
  const { host, port } = settings;
  app.enableShutdownHooks();
  setupSwagger(app, settings);
  await app.listen(port, host);
  new Logger('Bootstrap').log(`Trusted Breeze listening on ${host}:${port}`);
}

void bootstrap();
