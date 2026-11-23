import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadDashboard } from '../data/loadDashboard';
import { computeHeadlines } from './headlines';

const exportDir = resolve(__dirname, '../../public/data');
const fromDisk = async (path: string): Promise<unknown> =>
  JSON.parse(readFileSync(resolve(exportDir, path), 'utf-8'));

describe('computeHeadlines on the committed exports', () => {
  it('reproduces the figures of the approved proposal', async () => {
    const headlines = computeHeadlines(await loadDashboard(fromDisk));
    expect(headlines.latestYear).toBe(2026);
    expect(headlines.completeYear).toBe(2025);
    expect(headlines.passengerGrowth).toBeCloseTo(3.71, 2);
    expect(Math.round(headlines.weeklyRoutesIndex)).toBe(103);
    expect(Math.round(100 * (headlines.southeastShare(2025) ?? 0))).toBe(67);
    expect(Math.round(100 * (headlines.southeastShare(2000) ?? 0))).toBe(39);
    expect(headlines.southeastShare(1990)).toBeNull();
    expect(headlines.gatewayAirport).toBe('SBRF');
    expect(Math.round(headlines.fortalezaChange ?? 0)).toBe(-13);
    expect(headlines.top3Share).toBeCloseTo(0.998, 3);
    expect(headlines.peakMonths).toEqual([1, 7, 12]);
    expect(headlines.busiestNeToSaoPaulo?.minLoadFactor).toBeCloseTo(84.9, 1);
    expect(headlines.busiestNeToSaoPaulo?.minStageKm).toBeGreaterThanOrEqual(1400);
  });
});
