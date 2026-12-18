import { registerAs } from '@nestjs/config';
import * as Joi from 'joi';
import { readConfigEnvironment } from './environment';

export const appConfigSchema = {
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'staging', 'production')
    .default('production'),
  HOST: Joi.string().default('0.0.0.0'),
  PORT: Joi.number().integer().min(1).max(65535).default(3010),
  IMAGE_TAG: Joi.string().trim().empty('').default('latest'),
};

export function getAppSettings(source?: NodeJS.ProcessEnv) {
  const env = readConfigEnvironment(appConfigSchema, source);
  return {
    nodeEnv: env.NODE_ENV,
    host: env.HOST,
    port: env.PORT,
    imageTag: env.IMAGE_TAG,
  };
}

export default registerAs('app', getAppSettings);
