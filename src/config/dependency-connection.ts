export type DependencyConnectionLogger = {
  log(message: string): unknown;
  warn(message: string): unknown;
};

type DependencyConnectionOptions<T> = {
  name: string;
  address: string;
  retryIntervalMs: number;
  connect: () => Promise<T>;
  logger: DependencyConnectionLogger;
  wait?: (milliseconds: number) => Promise<void>;
};

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export async function connectWithRetry<T>(options: DependencyConnectionOptions<T>): Promise<T> {
  const waitForRetry = options.wait ?? wait;

  options.logger.log(`Connecting to ${options.name} at ${options.address}.`);
  for (;;) {
    try {
      const connection = await options.connect();
      options.logger.log(`Connected to ${options.name} at ${options.address}.`);
      return connection;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      options.logger.warn(
        `Startup is waiting for ${options.name} at ${options.address}. Check that the service is running and reachable. ` +
          `Retrying in ${options.retryIntervalMs / 1000} s. Error: ${message}`,
      );
      await waitForRetry(options.retryIntervalMs);
    }
  }
}
