import { Test } from '@nestjs/testing';
import { HealthController } from '../health.controller';
import { getAppSettings } from './app.config';
import { setupSwagger } from './swagger.config';

describe('Swagger UI', () => {
  it.each([
    { nodeEnv: 'production', imageTag: 'v1.2.3', robots: null },
    { nodeEnv: 'staging', imageTag: '', robots: 'noindex, nofollow' },
  ])(
    'serves the health documentation in $nodeEnv without raw routes',
    async ({ nodeEnv, imageTag, robots }) => {
      const module = await Test.createTestingModule({ controllers: [HealthController] }).compile();
      const app = module.createNestApplication();
      try {
        setupSwagger(app, getAppSettings({ NODE_ENV: nodeEnv, IMAGE_TAG: imageTag }));
        await app.listen(0, '127.0.0.1');
        const url = await app.getUrl();

        const docs = await fetch(`${url}/docs`);
        expect(docs.status).toBe(200);
        expect(docs.headers.get('x-robots-tag')).toBe(robots);
        expect(await docs.text()).toContain('swagger-ui-init.js');

        const init = await fetch(`${url}/docs/swagger-ui-init.js`);
        expect(init.status).toBe(200);
        const script = await init.text();
        expect(script).toContain('Trusted Breeze API');
        expect(script).toContain(`"version": "${imageTag || 'latest'}"`);
        expect(script).toContain('"/health"');

        const health = await fetch(`${url}/health`);
        expect(health.status).toBe(200);
        expect(health.headers.get('x-robots-tag')).toBeNull();
        expect(await health.json()).toEqual({ status: 'ok' });

        for (const path of ['/docs-json', '/docs-yaml']) {
          expect((await fetch(url + path)).status).toBe(404);
        }
      } finally {
        await app.close();
      }
    },
  );
});
