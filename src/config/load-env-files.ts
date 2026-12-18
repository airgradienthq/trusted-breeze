import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { getEnvFilePaths } from './env-file-paths';

export function loadEnvFiles(nodeEnv = process.env.NODE_ENV, cwd = process.cwd()): void {
  for (const envFilePath of getEnvFilePaths(nodeEnv)) {
    const absolutePath = resolve(cwd, envFilePath);
    if (!existsSync(absolutePath)) continue;

    const values = parseEnv(readFileSync(absolutePath, 'utf8')) as Record<string, string>;
    for (const [key, value] of Object.entries(values)) {
      process.env[key] ??= value;
    }
  }
}
