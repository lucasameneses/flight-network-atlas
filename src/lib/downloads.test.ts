import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dashboardIndexSchema } from '../types/dashboard';
import { downloadRows, formatBytes } from './downloads';

const index = dashboardIndexSchema.parse(
  JSON.parse(readFileSync(resolve(__dirname, '../../public/data/dashboard/index.json'), 'utf-8')),
);

describe('downloadRows', () => {
  const rows = downloadRows(index, '/flight-network-atlas/');

  it('lists every exported dataset with a pt-BR title and a CSV link under the base path', () => {
    expect(rows.map((row) => row.id)).toEqual(index.datasets.map((entry) => entry.id));
    expect(rows.every((row) => row.title !== row.id)).toBe(true);
    expect(rows.find((row) => row.id === 'national')?.csv.href).toBe(
      '/flight-network-atlas/data/dashboard/national.csv',
    );
  });

  it('offers JSON only when there is a single file to download', () => {
    expect(rows.find((row) => row.id === 'national')?.json?.href).toMatch(/national\.json$/);
    expect(rows.find((row) => row.id === 'routes')?.json).toBeNull();
  });

  it('formats sizes and periods for people', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(1_572_864)).toBe('1,5 MB');
    expect(rows.find((row) => row.id === 'national')?.period).toBe('2000–2026');
    expect(rows.find((row) => row.id === 'routes')?.period).toBe('2000–2026');
  });
});
