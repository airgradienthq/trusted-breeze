import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import neighborsConfig from 'src/config/neighbors.config';
import { DatabaseService } from 'src/database/database.service';
import { NeighborRepository } from './neighbor.repository';

@Injectable()
export class NeighborService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(NeighborService.name);
  private timer?: NodeJS.Timeout;
  private active = false;
  ready = false;

  constructor(
    private readonly repository: NeighborRepository,
    private readonly database: DatabaseService,
    @Inject(neighborsConfig.KEY) private readonly config: ConfigType<typeof neighborsConfig>,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.tick(), this.config.refreshIntervalMs);
    void this.tick();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.active) return;
    this.active = true;
    try {
      await this.repository.refresh();
      this.ready = true;
    } catch (error) {
      this.ready = false;
      this.logger.error('Could not refresh neighbor lists', error as Error);
    }
    try {
      await this.database.removeExpiredCopies();
    } catch (error) {
      this.logger.error('Could not expire copied readings', error as Error);
    } finally {
      this.active = false;
    }
  }
}
