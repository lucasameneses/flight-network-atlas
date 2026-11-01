import type { Airport, Route } from '../types/data';

// Development fixture only: real locations are illustrative and ALL counts are fabricated.
// Never use these figures in the academic report or release build.
export const demoAirports: Airport[] = [
  { icao: 'SBFZ', name: 'Fortaleza', state: 'CE', latitude: -3.776, longitude: -38.532 },
  { icao: 'SBRF', name: 'Recife', state: 'PE', latitude: -8.126, longitude: -34.923 },
  { icao: 'SBGR', name: 'Guarulhos', state: 'SP', latitude: -23.435, longitude: -46.473 },
];

export const demoRoutes: Route[] = [
  { year: 2000, origin: 'SBFZ', destination: 'SBGR', passengers: 22, departures: 2 },
  { year: 2000, origin: 'SBRF', destination: 'SBGR', passengers: 31, departures: 3 },
  { year: 2000, origin: 'SBFZ', destination: 'SBRF', passengers: 16, departures: 2 },
  { year: 2019, origin: 'SBFZ', destination: 'SBGR', passengers: 75, departures: 6 },
  { year: 2019, origin: 'SBRF', destination: 'SBGR', passengers: 85, departures: 7 },
  { year: 2019, origin: 'SBFZ', destination: 'SBRF', passengers: 35, departures: 3 },
  { year: 2025, origin: 'SBFZ', destination: 'SBGR', passengers: 95, departures: 9 },
  { year: 2025, origin: 'SBRF', destination: 'SBGR', passengers: 100, departures: 10 },
  { year: 2025, origin: 'SBFZ', destination: 'SBRF', passengers: 27, departures: 3 },
];
