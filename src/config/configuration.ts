import { ConfigModuleOptions } from '@nestjs/config';
import appConfig from './app.config';
import databaseConfig from './database.config';
import { getEnvFilePaths } from './env-file-paths';
import neighborsConfig from './neighbors.config';
import validationConfig from './validation.config';
import { validationSchema } from './validation';

export const configModuleOptions: ConfigModuleOptions = {
  isGlobal: true,
  envFilePath: getEnvFilePaths(),
  load: [appConfig, databaseConfig, neighborsConfig, validationConfig],
  validationSchema,
  validationOptions: { abortEarly: false, allowUnknown: true },
};
