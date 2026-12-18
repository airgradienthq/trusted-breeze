export function getEnvFilePaths(nodeEnv = process.env.NODE_ENV): string[] {
  const normalizedNodeEnv = String(nodeEnv || 'production')
    .trim()
    .toLowerCase();

  if (normalizedNodeEnv === 'test') return [];

  if (normalizedNodeEnv === 'production') {
    return ['.env'];
  }

  if (normalizedNodeEnv === 'staging') {
    return ['.env.staging'];
  }

  return normalizedNodeEnv === 'development' ? ['.env.development'] : ['.env'];
}
