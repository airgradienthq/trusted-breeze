import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ServiceTokenGuard } from 'src/auth/service-token.guard';
import { NeighborService } from 'src/neighbors/neighbor.service';
import { ValidationQueueService } from './validation-queue.service';
import { NeighborUpdateDto, ValidationBatchDto } from './validation.dto';

@Controller('internal')
@UseGuards(ServiceTokenGuard)
export class ValidationController {
  constructor(
    private readonly queue: ValidationQueueService,
    private readonly neighbors: NeighborService,
  ) {}

  @Post('validation')
  @HttpCode(HttpStatus.ACCEPTED)
  async submit(@Body() body: ValidationBatchDto): Promise<{ accepted: number }> {
    await this.queue.enqueue(
      body.measurements.map((measurement) => ({
        locationId: measurement.locationId,
        measuredAt: new Date(measurement.measuredAt),
      })),
    );
    return { accepted: body.measurements.length };
  }

  @Post('neighbors/update')
  @HttpCode(HttpStatus.OK)
  async updateNeighbors(@Body() body: NeighborUpdateDto): Promise<{ updated: number }> {
    await Promise.all(
      body.locations.map((entry) => this.neighbors.store(entry.locationId, entry.neighborIds)),
    );
    return { updated: body.locations.length };
  }
}
