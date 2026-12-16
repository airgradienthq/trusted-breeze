import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'staging', 'production')
    .default('production'),
  HOST: Joi.string().default('0.0.0.0'),
  PORT: Joi.number().integer().min(1).max(65535).default(3010),
  TRUSTED_BREEZE_API_TOKEN: Joi.string().min(32).required(),
  DEPENDENCY_RETRY_INTERVAL_MS: Joi.number().integer().min(100).default(5000),

  DATABASE_HOST: Joi.string().required(),
  DATABASE_PORT: Joi.number().integer().min(1).max(65535).default(5432),
  DATABASE_USER: Joi.string().required(),
  DATABASE_PASSWORD: Joi.string().allow('').required(),
  DATABASE_NAME: Joi.string().required(),

  VALKEY_HOST: Joi.string().default('valkey'),
  VALKEY_PORT: Joi.number().integer().min(1).max(65535).default(6379),
  VALKEY_DB_ID: Joi.number().integer().min(0).default(0),

  OUTLIER_WORKER_BATCH_SIZE: Joi.number().integer().min(1).default(1000),
  OUTLIER_WORKER_POLL_INTERVAL_MS: Joi.number().integer().min(1).default(1000),
  OUTLIER_WORKER_DB_SCAN_ENABLED: Joi.boolean()
    .truthy('true', '1', 'yes')
    .falsy('false', '0', 'no')
    .default(true),
  OUTLIER_PM25_HARD_MAX: Joi.number().positive().default(940),
  OUTLIER_MEASURED_AT_INTERVAL_HOURS: Joi.number().positive().default(2),
  OUTLIER_MIN_NEARBY_COUNT: Joi.number().integer().min(1).default(5),
  OUTLIER_Z_SCORE_MIN_MEAN: Joi.number().min(0).default(60),
  OUTLIER_Z_SCORE_THRESHOLD: Joi.number().positive().default(0.6),
  OUTLIER_ABSOLUTE_THRESHOLD: Joi.number().positive().default(36),
  OUTLIER_ENABLE_SAME_VALUE_CHECK: Joi.boolean()
    .truthy('true', '1', 'yes')
    .falsy('false', '0', 'no')
    .default(true),
  OUTLIER_SAME_VALUE_WINDOW_HOURS: Joi.number().positive().default(48),
  OUTLIER_SAME_VALUE_MIN_COUNT: Joi.number().integer().min(1).default(24),
  OUTLIER_SAME_VALUE_TOLERANCE: Joi.number().min(0).default(0),
  OUTLIER_SAME_VALUE_INCLUDE_ZERO: Joi.boolean()
    .truthy('true', '1', 'yes')
    .falsy('false', '0', 'no')
    .default(true),
  OUTLIER_SAME_VALUE_MIN_VALUE: Joi.number().min(0).default(9),
  OUTLIER_USE_STORED_OUTLIER_FLAG_FOR_NEIGHBORS: Joi.boolean()
    .truthy('true', '1', 'yes')
    .falsy('false', '0', 'no')
    .default(false),
});
