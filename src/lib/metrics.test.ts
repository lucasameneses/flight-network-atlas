import { describe, expect, it } from 'vitest';
import { passengersByDestination, routeTotalPassengers } from './metrics';
import type { Route } from '../types/data';

const sample: Route[] = [
  { year: 2025, origin: 'SBFZ', destination: 'SBGR', passengers: 10, departures: 1 },
  { year: 2025, origin: 'SBRF', destination: 'SBGR', passengers: 20, departures: 2 },
  { year: 2025, origin: 'SBFZ', destination: 'SBRF', passengers: 5, departures: 1 },
];

describe('directional passenger aggregations', () => {
  it('sums all passenger legs by destination without claiming connections', () => {
    expect(passengersByDestination(sample, null)).toEqual([
      { destination: 'SBGR', passengers: 30 },
      { destination: 'SBRF', passengers: 5 },
    ]);
  });
  it('filters by origin when a specific airport is selected', () => {
    expect(passengersByDestination(sample, 'SBFZ')).toEqual([
      { destination: 'SBGR', passengers: 10 },
      { destination: 'SBRF', passengers: 5 },
    ]);
  });
  it('sums passenger legs', () => {
    expect(routeTotalPassengers(sample)).toBe(35);
  });
});
