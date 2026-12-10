import { describe, expect, it } from 'vitest';
import {
  MAP_ROUTE_LIMITS,
  networkForYear,
  routeTier,
  visibleRoutes,
  type MapRoute,
  type RouteTier,
} from './network';
import type { Airport } from '../types/data';
import type { MapRouteRow } from '../types/dashboard';

const airport = (icao: string, state: string): Airport => ({
  icao,
  name: icao,
  state,
  latitude: 0,
  longitude: 0,
});
const FZ = airport('SBFZ', 'CE');
const GR = airport('SBGR', 'SP');
const RF = airport('SBRF', 'PE');
const BR = airport('SBBR', 'DF');
const PA = airport('SBPA', 'RS');

const row = (year: number, a: string, b: string, passengers: number): MapRouteRow => ({
  year,
  a,
  b,
  passengers,
  departures: 1,
  loadFactor: 80,
  stageKm: 1000,
});

describe('routeTier', () => {
  it('marks Northeast to São Paulo routes as the answer tier', () => {
    expect(routeTier(FZ, GR)).toBe(2);
    expect(routeTier(FZ, RF)).toBe(1);
    expect(routeTier(BR, PA)).toBe(0);
  });
});

describe('networkForYear', () => {
  const airports = new Map([FZ, GR, RF, BR].map((item) => [item.icao, item]));
  const rows = [
    row(2025, 'SBFZ', 'SBGR', 100),
    row(2025, 'SBFZ', 'SBRF', 30),
    row(2019, 'SBBR', 'SBGR', 50),
    row(2025, 'SBGR', 'SBXX', 9),
  ];

  it('keeps only the year, joins airports and sums node passengers', () => {
    const { routes, nodes } = networkForYear(rows, airports, 2025);
    expect(routes.map((route) => `${route.a}-${route.b}`)).toEqual(['SBFZ-SBRF', 'SBFZ-SBGR']);
    expect(nodes.find((node) => node.icao === 'SBFZ')?.passengers).toBe(130);
    expect(nodes.find((node) => node.icao === 'SBFZ')?.northeast).toBe(true);
    expect(nodes.some((node) => node.icao === 'SBBR')).toBe(false);
  });
});

describe('visibleRoutes', () => {
  const route = (a: string, b: string, tier: RouteTier, passengers: number): MapRoute => ({
    year: 2025,
    a,
    b,
    passengers,
    departures: 1,
    loadFactor: 80,
    stageKm: 100,
    tier,
    from: airport(a, 'SP'),
    to: airport(b, 'SP'),
  });

  it('keeps the largest routes of each tier and drops the rest', () => {
    const rest = Array.from({ length: 30 }, (_, i) => route(`A${i}`, `B${i}`, 0, 1000 + i));
    const shown = visibleRoutes(rest, null);
    expect(shown).toHaveLength(MAP_ROUTE_LIMITS[0]);
    expect(Math.min(...shown.map((r) => r.passengers))).toBe(1000 + 30 - MAP_ROUTE_LIMITS[0]);
  });

  it('always keeps the routes of the selected airport', () => {
    const rest = Array.from({ length: 30 }, (_, i) => route(`A${i}`, `B${i}`, 0, 1000 + i));
    const shown = visibleRoutes(rest, 'A0');
    expect(shown.some((r) => r.a === 'A0')).toBe(true);
    expect(shown).toHaveLength(MAP_ROUTE_LIMITS[0] + 1);
  });
});
