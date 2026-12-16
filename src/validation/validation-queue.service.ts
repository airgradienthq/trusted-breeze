import { Injectable } from '@nestjs/common';
import { ValkeyService } from 'src/valkey/valkey.service';
import { MeasurementIdentifier } from './validation.types';

const VALIDATION_QUEUE_KEY = 'validation:queue';

@Injectable()
export class ValidationQueueService {
  constructor(private readonly valkey: ValkeyService) {}

  async enqueue(measurements: MeasurementIdentifier[]): Promise<number> {
    const keys = measurements.map(
      (measurement) => `${measurement.locationId}:${measurement.measuredAt.getTime()}`,
    );
    return this.valkey.sadd(VALIDATION_QUEUE_KEY, keys);
  }

  async pop(count: number): Promise<string[]> {
    return this.valkey.spop(VALIDATION_QUEUE_KEY, count);
  }
}
