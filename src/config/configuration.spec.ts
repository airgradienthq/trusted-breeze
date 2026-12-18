import { getAppSettings } from './app.config';
import { getDatabaseSettings } from './database.config';
import { validationSchema } from './validation';
import { getValidationSettings } from './validation.config';

describe('Trusted Breeze configuration', () => {
  const database = {
    DATABASE_NAME: 'breeze',
    DATABASE_USER: 'postgres',
    DATABASE_PASSWORD: '',
  };

  it('starts with database settings alone and uses the worker defaults', () => {
    expect(validationSchema.validate(database).error).toBeUndefined();
    expect(getDatabaseSettings(database)).toMatchObject({
      connection: { host: 'postgrex-ts', port: 5432, password: '' },
      stagingTable: 'trusted_breeze.measurement_staging',
      locationView: 'public.trusted_breeze_locations',
    });
    expect(getAppSettings({})).toMatchObject({
      nodeEnv: 'production',
      port: 3010,
      imageTag: 'latest',
    });
    expect(getValidationSettings({})).toMatchObject({
      sameValueWindowHours: 48,
      useStoredOutlierFlagForNeighbors: false,
    });
  });

  it('converts string overrides to typed values, including false and zero', () => {
    expect(getAppSettings({ PORT: '3123', IMAGE_TAG: ' v1.2.3 ' })).toMatchObject({
      port: 3123,
      imageTag: 'v1.2.3',
    });
    expect(
      getValidationSettings({
        OUTLIER_WORKER_BATCH_SIZE: '13',
        OUTLIER_SAME_VALUE_INCLUDE_ZERO: '0',
        OUTLIER_USE_STORED_OUTLIER_FLAG_FOR_NEIGHBORS: 'yes',
        OUTLIER_SAME_VALUE_MIN_VALUE: '0',
      }),
    ).toMatchObject({
      workerBatchSize: 13,
      sameValueIncludeZero: false,
      useStoredOutlierFlagForNeighbors: true,
      sameValueMinValue: 0,
    });
  });

  it('reports invalid settings across modules at startup', () => {
    const { error } = validationSchema.validate(
      {
        ...database,
        BREEZE_LOCATION_VIEW: 'missing_schema',
        OUTLIER_WORKER_BATCH_SIZE: '0',
        NEIGHBORS_RADII_METERS: '100,10',
      },
      { abortEarly: false },
    );
    expect(error?.details.map((detail) => detail.path[0])).toEqual(
      expect.arrayContaining([
        'BREEZE_LOCATION_VIEW',
        'OUTLIER_WORKER_BATCH_SIZE',
        'NEIGHBORS_RADII_METERS',
      ]),
    );
  });
});
