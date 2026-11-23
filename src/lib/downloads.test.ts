import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dashboardIndexSchema } from '../types/dashboard';
import { downloadCard, formatBytes, sourceDate } from './downloads';

const index = dashboardIndexSchema.parse(
  JSON.parse(readFileSync(resolve(__dirname, '../../public/data/dashboard/index.json'), 'utf-8')),
);

describe('downloadCard', () => {
  const card = downloadCard(index.download, '/flight-network-atlas/');

  it('points to the zipped source base under the site base path', () => {
    expect(card.href).toBe(
      '/flight-network-atlas/data/download/anac-domestico-regular-2000-2026.zip',
    );
    expect(card.columns).toBe(38);
    expect(card.rows).toBe('536.574');
    expect(card.sourcePage).toMatch(/^https:\/\/www\.anac\.gov\.br\//);
  });

  it('formats sizes and the source date for people', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(1_572_864)).toBe('1,5 MB');
    expect(sourceDate('Atualizado em: 2026-10-20')).toBe('20/10/2026');
    expect(sourceDate('sem data')).toBe('sem data');
  });
});
