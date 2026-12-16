import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { GlideClient, TimeUnit } from '@valkey/valkey-glide';

export const VALKEY_CLIENT = Symbol('VALKEY_CLIENT');

@Injectable()
export class ValkeyService implements OnModuleDestroy {
  constructor(@Inject(VALKEY_CLIENT) private readonly client: GlideClient) {}

  async sadd(key: string, members: string[]): Promise<number> {
    if (members.length === 0) return 0;
    return this.client.sadd(key, members);
  }

  async spop(key: string, count: number): Promise<string[]> {
    if (count <= 0) return [];
    if (count === 1) {
      const result = await this.client.spop(key);
      return result === null || result === undefined ? [] : [result.toString()];
    }
    const result = await this.client.spopCount(key, count);
    return result ? Array.from(result).map((value) => String(value)) : [];
  }

  async get(key: string): Promise<string | null> {
    const value = await this.client.get(key);
    return value === null ? null : String(value);
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    await this.client.set(key, value, { expiry: { type: TimeUnit.Seconds, count: ttlSeconds } });
  }

  onModuleDestroy(): void {
    this.client.close();
  }
}
