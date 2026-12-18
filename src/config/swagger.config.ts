import { INestApplication } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ServerResponse } from 'node:http';
import appConfig from './app.config';

const SWAGGER_DOCS_PATH = '/docs';

export function setupSwagger(app: INestApplication, settings: ConfigType<typeof appConfig>) {
  const server =
    settings.nodeEnv === 'production'
      ? 'Production Server'
      : settings.nodeEnv === 'staging'
        ? 'Staging Server'
        : 'Local Development';

  const config = new DocumentBuilder()
    .setTitle('Trusted Breeze API')
    .setDescription(
      'Check whether Trusted Breeze is running. Reading validation runs in the background through the shared database.',
    )
    .setVersion(settings.imageTag)
    .setContact(
      'AirGradient Support',
      'https://www.airgradient.com/support/',
      'support@airgradient.com',
    )
    .addServer('/', server)
    .addTag('Health', 'Service availability')
    .build();

  if (settings.nodeEnv !== 'production') {
    app.use(SWAGGER_DOCS_PATH, (_request: unknown, response: ServerResponse, next: () => void) => {
      response.setHeader('X-Robots-Tag', 'noindex, nofollow');
      next();
    });
  }

  const documentFactory = () => SwaggerModule.createDocument(app, config);
  SwaggerModule.setup(SWAGGER_DOCS_PATH, app, documentFactory, { raw: false });
}
