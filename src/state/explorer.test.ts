import { describe, expect, it } from 'vitest';
import { ALL_AIRPORTS, explorerReducer } from './explorer';
import type { ExplorerState } from './explorer';

const base: ExplorerState = {
  year: 2025,
  airport: ALL_AIRPORTS,
  playing: false,
  firstYear: 2000,
  lastYear: 2026,
};

describe('explorerReducer', () => {
  it('clamps the year and stops the animation when the reader moves the slider', () => {
    expect(
      explorerReducer({ ...base, playing: true }, { type: 'setYear', year: 1990 }),
    ).toMatchObject({
      year: 2000,
      playing: false,
    });
  });

  it('plays from the current year and stops at the last year', () => {
    let state = explorerReducer({ ...base, year: 2025 }, { type: 'togglePlay' });
    expect(state).toMatchObject({ playing: true, year: 2025 });
    state = explorerReducer(state, { type: 'tick' });
    expect(state.year).toBe(2026);
    state = explorerReducer(state, { type: 'tick' });
    expect(state).toMatchObject({ playing: false, year: 2026 });
  });

  it('restarts from the first year when play starts at the end', () => {
    expect(explorerReducer({ ...base, year: 2026 }, { type: 'togglePlay' })).toMatchObject({
      playing: true,
      year: 2000,
    });
  });

  it('ignores ticks while paused and falls back to all airports', () => {
    expect(explorerReducer(base, { type: 'tick' })).toBe(base);
    expect(
      explorerReducer({ ...base, airport: 'SBRF' }, { type: 'setAirport', airport: '' }).airport,
    ).toBe(ALL_AIRPORTS);
  });
});
