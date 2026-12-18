import * as Joi from 'joi';

// Each setting is required or has a Joi default. Keep the converted numbers and
// booleans when Nest loads a namespace or the migration CLI runs on its own.
export function readConfigEnvironment<T extends Record<string, Joi.AnySchema>>(
  schema: T,
  source: NodeJS.ProcessEnv = process.env,
) {
  const { value, error } = Joi.object(schema).validate(source, {
    allowUnknown: true,
    abortEarly: false,
  });
  if (error) throw new Error(error.message);
  return value as { [K in keyof T]: T[K] extends Joi.AnySchema<infer V> ? V : never };
}
