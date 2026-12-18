import { registerAs } from '@nestjs/config';
import * as Joi from 'joi';
import { readConfigEnvironment } from './environment';

const booleanSetting = Joi.boolean().truthy('true', '1', 'yes').falsy('false', '0', 'no');

export const validationConfigSchema = {
  OUTLIER_WORKER_BATCH_SIZE: Joi.number().integer().min(1).default(1000),
  OUTLIER_WORKER_POLL_INTERVAL_MS: Joi.number().integer().min(1).default(1000),
  OUTLIER_PM25_HARD_MAX: Joi.number().positive().default(940),
  OUTLIER_MEASURED_AT_INTERVAL_HOURS: Joi.number().positive().default(2),
  OUTLIER_MIN_NEARBY_COUNT: Joi.number().integer().min(1).default(5),
  OUTLIER_Z_SCORE_MIN_MEAN: Joi.number().min(0).default(60),
  OUTLIER_Z_SCORE_THRESHOLD: Joi.number().positive().default(0.6),
  OUTLIER_ABSOLUTE_THRESHOLD: Joi.number().positive().default(36),
  OUTLIER_ENABLE_SAME_VALUE_CHECK: booleanSetting.default(true),
  OUTLIER_SAME_VALUE_WINDOW_HOURS: Joi.number().positive().default(48),
  OUTLIER_SAME_VALUE_MIN_COUNT: Joi.number().integer().min(1).default(24),
  OUTLIER_SAME_VALUE_TOLERANCE: Joi.number().min(0).default(0),
  OUTLIER_SAME_VALUE_INCLUDE_ZERO: booleanSetting.default(true),
  OUTLIER_SAME_VALUE_MIN_VALUE: Joi.number().min(0).default(9),
  OUTLIER_USE_STORED_OUTLIER_FLAG_FOR_NEIGHBORS: booleanSetting.default(false),
};

export function getValidationSettings(source?: NodeJS.ProcessEnv) {
  const env = readConfigEnvironment(validationConfigSchema, source);
  return {
    workerBatchSize: env.OUTLIER_WORKER_BATCH_SIZE,
    workerPollIntervalMs: env.OUTLIER_WORKER_POLL_INTERVAL_MS,
    pm25HardMax: env.OUTLIER_PM25_HARD_MAX,
    measuredAtIntervalHours: env.OUTLIER_MEASURED_AT_INTERVAL_HOURS,
    minNearbyCount: env.OUTLIER_MIN_NEARBY_COUNT,
    zScoreMinMean: env.OUTLIER_Z_SCORE_MIN_MEAN,
    zScoreThreshold: env.OUTLIER_Z_SCORE_THRESHOLD,
    absoluteThreshold: env.OUTLIER_ABSOLUTE_THRESHOLD,
    enableSameValueCheck: env.OUTLIER_ENABLE_SAME_VALUE_CHECK,
    sameValueWindowHours: env.OUTLIER_SAME_VALUE_WINDOW_HOURS,
    sameValueMinCount: env.OUTLIER_SAME_VALUE_MIN_COUNT,
    sameValueTolerance: env.OUTLIER_SAME_VALUE_TOLERANCE,
    sameValueIncludeZero: env.OUTLIER_SAME_VALUE_INCLUDE_ZERO,
    sameValueMinValue: env.OUTLIER_SAME_VALUE_MIN_VALUE,
    useStoredOutlierFlagForNeighbors: env.OUTLIER_USE_STORED_OUTLIER_FLAG_FOR_NEIGHBORS,
  };
}

export default registerAs('validation', getValidationSettings);
