import { registerAs } from '@nestjs/config';
import * as Joi from 'joi';
import { readConfigEnvironment } from './environment';

const positiveInteger = Joi.number().integer().min(1).max(2_147_483_647);

export const neighborsConfigSchema = {
  NEIGHBORS_REFRESH_INTERVAL_MS: positiveInteger.default(60_000),
  NEIGHBORS_RADII_METERS: Joi.string()
    .pattern(/^\s*\d+\s*(,\s*\d+\s*)*$/)
    .custom((value: string, helpers) => {
      const radii = value.split(',').map(Number);
      if (radii.some((radius, i) => radius <= (radii[i - 1] ?? 0) || radius > 2_147_483_647)) {
        return helpers.error('any.invalid');
      }
      return value;
    })
    .messages({
      'any.invalid': 'NEIGHBORS_RADII_METERS must contain increasing positive integer radii',
    })
    .default('10000,50000,300000'),
  NEIGHBORS_MIN_CANDIDATES: positiveInteger.default(5),
  NEIGHBORS_MAX_NEIGHBORS: positiveInteger.default(20),
};

export function getNeighborsSettings(source?: NodeJS.ProcessEnv) {
  const env = readConfigEnvironment(neighborsConfigSchema, source);
  if (env.NEIGHBORS_MIN_CANDIDATES > env.NEIGHBORS_MAX_NEIGHBORS) {
    throw new Error('NEIGHBORS_MIN_CANDIDATES cannot exceed NEIGHBORS_MAX_NEIGHBORS');
  }
  return {
    refreshIntervalMs: env.NEIGHBORS_REFRESH_INTERVAL_MS,
    radiiMeters: env.NEIGHBORS_RADII_METERS.split(',').map(Number),
    minCandidates: env.NEIGHBORS_MIN_CANDIDATES,
    maxNeighbors: env.NEIGHBORS_MAX_NEIGHBORS,
  };
}

export default registerAs('neighbors', getNeighborsSettings);
