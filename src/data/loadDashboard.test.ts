import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DashboardDataError, loadDashboard } from './loadDashboard';

const exportDir = resolve(__dirname, '../../public/data');
const fromDisk = async (path: string): Promise<unknown> =>
  JSON.parse(readFileSync(resolve(exportDir, path), 'utf-8'));

describe('loadDashboard against the committed exports', () => {
  it('validates every dataset and keeps the comparison window', async () => {
    const dashboard = await loadDashboard(fromDisk);
    expect(dashboard.index.window.months.length).toBeGreaterThan(0);
    expect(dashboard.national.map((row) => row.year)).toContain(2000);
    expect(dashboard.mapRoutes.every((row) => row.a < row.b)).toBe(true);
  });
});

describe('loadDashboard rejects bad data', () => {
  const withOverride =
    (path: string, value: unknown) =>
    async (requested: string): Promise<unknown> =>
      requested === path ? value : fromDisk(requested);

  it('fails on an invalid row instead of rendering it', async () => {
    const fetcher = withOverride('dashboard/airline-concentration.json', [
      { year: 2025, airlines: 3, top3Share: 1.5, hhi: 3000 },
    ]);
    await expect(loadDashboard(fetcher)).rejects.toThrow(/airline-concentration/);
  });

  it('fails on an empty dataset', async () => {
    await expect(
      loadDashboard(withOverride('dashboard/ne-monthly.json', [])),
    ).rejects.toBeInstanceOf(DashboardDataError);
  });

  it('fails when the index misses a dataset', async () => {
    const index = (await fromDisk('dashboard/index.json')) as { datasets: { id: string }[] };
    const trimmed = {
      ...index,
      datasets: index.datasets.filter((entry) => entry.id !== 'map-routes'),
    };
    await expect(loadDashboard(withOverride('dashboard/index.json', trimmed))).rejects.toThrow(
      /map-routes/,
    );
  });

  it('fails on a state boundary file with the wrong number of states', async () => {
    const topology = (await fromDisk('geography/brazil-states.topojson')) as {
      objects: Record<string, { geometries: unknown[] }>;
    };
    const broken = {
      ...topology,
      objects: {
        BRUF: {
          ...topology.objects.BRUF,
          geometries: topology.objects.BRUF.geometries.slice(0, 3),
        },
      },
    };
    await expect(
      loadDashboard(withOverride('geography/brazil-states.topojson', broken)),
    ).rejects.toThrow(/Contorno/);
  });

  it('fails on unordered map pairs', async () => {
    const fetcher = withOverride('dashboard/map-routes.json', [
      {
        year: 2025,
        a: 'SBRF',
        b: 'SBFZ',
        passengers: 1,
        departures: 1,
        loadFactor: 80,
        stageKm: 600,
      },
    ]);
    await expect(loadDashboard(fetcher)).rejects.toThrow(/a < b/);
  });
});
