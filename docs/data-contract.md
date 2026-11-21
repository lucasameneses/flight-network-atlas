# Browser data contract (v1)

**Owner agreement required before implementing the production ETL.** This is a proposed contract, not proof of the official ANAC CSV column names.

All technical keys are English; user-facing labels are pt-BR. CSV sources remain unchanged in `data/raw/`.

## Files

```text
public/data/
  manifest.json
  airports.json
  metrics-audit.json
  routes/
    2000.json
    ...
    2025.json
    2026.json  # explicitly partial if supplied
```

`metrics-audit.json` records definitions, filters, per-year CSV↔parquet reconciliation results,
month coverage and the endpoint list missing from the public aerodrome register. The exporter
(`pipeline/export_routes.py`) only grants `status: verified` after that reconciliation passes.

### `manifest.json`

```json
{
  "schemaVersion": 1,
  "status": "verified",
  "source": "ANAC",
  "updatedAt": "2026-11-01",
  "availableYears": [2000, 2025],
  "coverageNote": "2000 and 2025 complete; confirm revisions and filters in methodology."
}
```

Do not write `status: verified` before reconciling outputs with authoritative source totals. `availableYears` means files for these years actually exist. No fake continuity between missing years.

### `airports.json`

```json
[
  {"icao": "SBFZ", "name": "Fortaleza", "state": "CE", "latitude": -3.776, "longitude": -38.532}
]
```

Example coordinates are **illustrative**; verify and replace using the official aerodrome register. Coordinates are WGS 84 decimal degrees; longitude then latitude in GeoJSON. Historical ICAO codes require a reconciled mapping and an explicit decision about airports that moved or changed identifiers.

### `routes/2025.json`

```json
[
  {"year": 2025, "origin": "SBFZ", "destination": "SBGR", "passengers": 123, "departures": 4}
]
```

Numbers above are **synthetic schema examples**, not ANAC values.

- A record is a **directional origin→destination stage** aggregated within a year, not a connecting passenger itinerary.
- `passengers`: total paying + free passengers counted per stage, under explicitly stated filters.
- `departures`: departure count for the same route/filter/year; do not confuse with flights scheduled but cancelled.
- For *undirected* connections, normalize the pair with `min(ICAO), max(ICAO)` and then recompute aggregates. Never silently mix directions.
- Sum and rate denominators must be documented by view. Do not use totals across incomplete years to infer annual growth.
- The browser validates types using Zod, and the Python exporter checks a matching subset. Add strict reconciling checks for source-year totals when implementing ETL.

## Next contracts planned, not yet implemented
- `airport-month/{year}.json` for time series and Fortaleza-vs-Recife comparisons.
- `airline-share/{year}.json` for participation and concentration.
- `delays/{year}/{month}.json` for VRA daily calendar; only where VRA source is available.
- `geography/brazil-states.topojson` verified IBGE boundary (may be versioned due to size).

Each derived dataset should include its own metadata/definitions/coverage, not just values. When changing files, update Zod schemas, Python validator, tests and this document in the same PR.
