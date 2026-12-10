import { useCallback, useEffect, useReducer, useState } from 'react';

export const ALL_AIRPORTS = 'ALL';
export const PLAY_STEP_MS = 1600;
/** Playback speeds the reader can cycle through; 1 is PLAY_STEP_MS per year. */
export const PLAY_SPEEDS = [0.5, 1, 2] as const;

export type ExplorerState = {
  year: number;
  airport: string; // ICAO or ALL_AIRPORTS
  playing: boolean;
  firstYear: number;
  lastYear: number;
};

export type ExplorerAction =
  | { type: 'setYear'; year: number }
  | { type: 'setAirport'; airport: string }
  | { type: 'togglePlay' }
  | { type: 'tick' };

const clamp = (state: ExplorerState, year: number) =>
  Math.min(state.lastYear, Math.max(state.firstYear, Math.round(year)));

/** One shared filter state for every view: year, selected airport and the year animation. */
export function explorerReducer(state: ExplorerState, action: ExplorerAction): ExplorerState {
  switch (action.type) {
    case 'setYear':
      return { ...state, year: clamp(state, action.year), playing: false };
    case 'setAirport':
      return { ...state, airport: action.airport || ALL_AIRPORTS };
    case 'togglePlay':
      if (state.playing) return { ...state, playing: false };
      // Starting at the end replays the whole series.
      return {
        ...state,
        playing: true,
        year: state.year >= state.lastYear ? state.firstYear : state.year,
      };
    case 'tick':
      if (!state.playing) return state;
      if (state.year >= state.lastYear) return { ...state, playing: false };
      return { ...state, year: state.year + 1 };
  }
}

export function useExplorer(initial: { year: number; firstYear: number; lastYear: number }) {
  const [state, dispatch] = useReducer(explorerReducer, {
    ...initial,
    airport: ALL_AIRPORTS,
    playing: false,
  });
  const [speedIndex, setSpeedIndex] = useState(1);
  const speed = PLAY_SPEEDS[speedIndex];
  useEffect(() => {
    if (!state.playing) return;
    const timer = window.setInterval(() => dispatch({ type: 'tick' }), PLAY_STEP_MS / speed);
    return () => window.clearInterval(timer);
  }, [state.playing, speed]);
  const cycleSpeed = useCallback(
    () => setSpeedIndex((index) => (index + 1) % PLAY_SPEEDS.length),
    [],
  );
  const setYear = useCallback((year: number) => dispatch({ type: 'setYear', year }), []);
  const setAirport = useCallback(
    (airport: string) => dispatch({ type: 'setAirport', airport }),
    [],
  );
  // Clicking the selected airport again clears the selection.
  const toggleAirport = useCallback(
    (airport: string) =>
      dispatch({ type: 'setAirport', airport: airport === state.airport ? ALL_AIRPORTS : airport }),
    [state.airport],
  );
  const togglePlay = useCallback(() => dispatch({ type: 'togglePlay' }), []);
  return { ...state, speed, cycleSpeed, setYear, setAirport, toggleAirport, togglePlay };
}
