import { getNeighborsSettings } from './neighbors.config';

describe('Neighbor settings', () => {
  it('keeps the existing search and refresh defaults', () => {
    expect(getNeighborsSettings({})).toEqual({
      refreshIntervalMs: 60_000,
      radiiMeters: [10000, 50000, 300000],
      minCandidates: 5,
      maxNeighbors: 20,
    });
  });

  it('parses each setting from the environment', () => {
    expect(
      getNeighborsSettings({
        NEIGHBORS_REFRESH_INTERVAL_MS: '2500',
        NEIGHBORS_RADII_METERS: '500, 2000, 12000',
        NEIGHBORS_MIN_CANDIDATES: '2',
        NEIGHBORS_MAX_NEIGHBORS: '8',
      }),
    ).toEqual({
      refreshIntervalMs: 2500,
      radiiMeters: [500, 2000, 12000],
      minCandidates: 2,
      maxNeighbors: 8,
    });
  });

  it.each(['', '100,', '0,100', '1.5', '1,1', '10,5', 'x', '2147483648'])(
    'rejects an invalid radius list %j',
    (radii) => {
      expect(() => getNeighborsSettings({ NEIGHBORS_RADII_METERS: radii })).toThrow(
        /NEIGHBORS_RADII_METERS/,
      );
    },
  );

  it('rejects invalid timers and unreachable candidate limits', () => {
    expect(() => getNeighborsSettings({ NEIGHBORS_REFRESH_INTERVAL_MS: '0' })).toThrow(
      /NEIGHBORS_REFRESH_INTERVAL_MS/,
    );
    expect(() => getNeighborsSettings({ NEIGHBORS_MAX_NEIGHBORS: '4' })).toThrow(
      /NEIGHBORS_MIN_CANDIDATES/,
    );
  });
});
