import { UnauthorizedException } from '@nestjs/common';
import { ServiceTokenGuard } from './service-token.guard';

describe('ServiceTokenGuard', () => {
  const token = 'a-secure-service-token-with-32-characters';

  function context(authorization?: string) {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          header: (name: string) =>
            name.toLowerCase() === 'authorization' ? authorization : undefined,
        }),
      }),
    } as never;
  }

  it('accepts the configured bearer token', () => {
    const guard = new ServiceTokenGuard({ getOrThrow: () => token } as never);
    expect(guard.canActivate(context(`Bearer ${token}`))).toBe(true);
  });

  it.each([undefined, 'Bearer wrong-token', token])(
    'rejects an invalid authorization header',
    (authorization) => {
      const guard = new ServiceTokenGuard({ getOrThrow: () => token } as never);
      expect(() => guard.canActivate(context(authorization))).toThrow(UnauthorizedException);
    },
  );
});
