import * as Joi from 'joi';
import { appConfigSchema } from './app.config';
import { databaseConfigSchema } from './database.config';
import { neighborsConfigSchema } from './neighbors.config';
import { validationConfigSchema } from './validation.config';

export const validationSchema = Joi.object({
  ...appConfigSchema,
  ...databaseConfigSchema,
  ...neighborsConfigSchema,
  ...validationConfigSchema,
});
