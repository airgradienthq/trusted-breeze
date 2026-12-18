import { registerAs } from '@nestjs/config';
import * as Joi from 'joi';
import { LOCATION_VIEW, QUALIFIED_NAME, STAGING_TABLE } from '../database/contract';
import { readConfigEnvironment } from './environment';

export const databaseConfigSchema = {
  BREEZE_STAGING_TABLE: Joi.string().pattern(QUALIFIED_NAME).default(STAGING_TABLE),
  BREEZE_LOCATION_VIEW: Joi.string().pattern(QUALIFIED_NAME).default(LOCATION_VIEW),
  DATABASE_HOST: Joi.string().trim().min(1).default('postgrex-ts'),
  DATABASE_PORT: Joi.number().integer().min(1).max(65535).default(5432),
  DATABASE_USER: Joi.string().required(),
  DATABASE_PASSWORD: Joi.string().allow('').required(),
  DATABASE_NAME: Joi.string().required(),
};

export function getDatabaseSettings(source?: NodeJS.ProcessEnv) {
  const env = readConfigEnvironment(databaseConfigSchema, source);
  return {
    connection: {
      host: env.DATABASE_HOST,
      port: env.DATABASE_PORT,
      user: env.DATABASE_USER,
      password: env.DATABASE_PASSWORD,
      database: env.DATABASE_NAME,
      options: '-c timezone=UTC',
    },
    stagingTable: env.BREEZE_STAGING_TABLE,
    locationView: env.BREEZE_LOCATION_VIEW,
  };
}

export default registerAs('database', getDatabaseSettings);
