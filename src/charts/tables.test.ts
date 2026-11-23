import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadDashboard } from '../data/loadDashboard';
import type { Dashboard } from '../types/dashboard';
import {
  calendarTable,
  changeTable,
  destinationTable,
  growthTable,
  hubTable,
  mapTable,
  scatterTable,
  top3Table,
} from './tables';

const exportDir = resolve(__dirname, '../../public/data');
let dashboard: Dashboard;
let airports: Map<string, Dashboard['airports'][number]>;
beforeAll(async () => {
  dashboard = await loadDashboard(async (path) =>
    JSON.parse(readFileSync(resolve(exportDir, path), 'utf-8')),
  );
  airports = new Map(dashboard.airports.map((item) => [item.icao, item]));
});

describe('alternative data tables', () => {
  it('keep one row per year with as many cells as columns', () => {
    for (const table of [
      growthTable(dashboard, 'jan–set'),
      destinationTable(dashboard),
      hubTable(dashboard, 'jan–set'),
      top3Table(dashboard),
      calendarTable(dashboard),
    ]) {
      expect(table.rows).toHaveLength(27);
      expect(table.rows.every((row) => row.length === table.columns.length)).toBe(true);
    }
  });

  it('name routes by city and label the tier in words', () => {
    const map = mapTable(dashboard, airports, 2025);
    expect(map.rows).toHaveLength(15);
    expect(map.rows.some((row) => row[2] === 'Nordeste ↔ São Paulo')).toBe(true);
    expect(scatterTable(dashboard, airports, 2025).rows).toHaveLength(20);
    const change = changeTable(dashboard, airports, 2019, 2025);
    expect(change.rows.at(-1)?.[0]).toBe('Fortaleza');
  });
});
