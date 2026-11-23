import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadDashboard } from '../data/loadDashboard';
import type { Dashboard } from '../types/dashboard';
import {
  airportChange,
  destinationShares,
  growthIndex,
  hubSeries,
  monthlySeries,
  scatterRoutes,
  top3Series,
} from './chartData';

const exportDir = resolve(__dirname, '../../public/data');
const fromDisk = async (path: string): Promise<unknown> =>
  JSON.parse(readFileSync(resolve(exportDir, path), 'utf-8'));

let dashboard: Dashboard;
let airports: Map<string, Dashboard['airports'][number]>;
beforeAll(async () => {
  dashboard = await loadDashboard(fromDisk);
  airports = new Map(dashboard.airports.map((item) => [item.icao, item]));
});

describe('chart data derived from the exports', () => {
  it('indexes passengers and weekly routes to the first year', () => {
    const rows = growthIndex(dashboard);
    const at = (year: number, measure: string) =>
      rows.find((row) => row.year === year && row.measure === measure)?.index ?? 0;
    expect(at(2000, 'PASSAGEIROS')).toBe(100);
    expect(Math.round(at(2026, 'PASSAGEIROS'))).toBe(371);
    expect(Math.round(at(2026, 'ROTAS SEMANAIS'))).toBe(103);
  });

  it('splits Northeast boardings into shares that add up to one', () => {
    const rows = destinationShares(dashboard).filter((row) => row.year === 2025);
    expect(rows.reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(1, 10);
    expect(rows.find((row) => row.group === 'Nordeste')?.share).toBeCloseTo(0.178, 3);
  });

  it('builds one series per hub and the 2019 to 2025 change', () => {
    expect(new Set(hubSeries(dashboard).map((row) => row.airport))).toEqual(
      new Set(['SBRF', 'SBSV', 'SBFZ']),
    );
    const change = airportChange(dashboard, airports, 2019, 2025);
    expect(Math.round(change.find((row) => row.icao === 'SBFZ')?.change ?? 0)).toBe(-13);
    expect(change.find((row) => row.icao === 'SBFZ')?.name).toBe('Fortaleza');
    expect(change.every((row) => row.start >= 150_000)).toBe(true);
  });

  it('keeps every month and the airline share in percent', () => {
    expect(monthlySeries(dashboard)).toHaveLength(dashboard.neMonthly.length);
    expect(top3Series(dashboard).find((row) => row.year === 2025)?.share).toBeCloseTo(99.8, 1);
  });

  it('drops routes whose load factor the source cannot support', () => {
    const nulls = dashboard.mapRoutes.filter((row) => row.loadFactor === null).length;
    expect(nulls).toBeGreaterThan(0);
    expect(scatterRoutes(dashboard, airports)).toHaveLength(dashboard.mapRoutes.length - nulls);
  });
});
