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

## Dashboard datasets (`public/data/dashboard/`)

Written by `pipeline/export_dashboard.py` from the same raw statistics CSV and the same stage
filter as `routes/` (domestic scheduled, four-letter ICAO endpoints, origin ≠ destination).
The exporter refuses to write when national passengers differ from the sum of
`routes/{year}.json` for any year. Each dataset is a JSON array (`<name>.json`);
`index.json` lists them with row counts, columns, year span and byte sizes, plus the
definitions below.

**Comparison window.** `window.months` are the months covered by the latest source year
(2026: January–September). Fields prefixed with `window` are computed over those months for
every year, so the partial year is compared like with like. `window.weeklyMinDepartures` is
`ceil(52 × months / 12)` (39 for nine months) and defines "weekly" routes/destinations.

| Dataset | One row per | Fields |
|---|---|---|
| `national` | year | `passengers`, `windowPassengers`, `windowDepartures`, `seatsPerDeparture`, `loadFactor` (100 × RPK / ASK), `stageKm` (flown km / departures), `windowWeeklyRoutes` (undirected pairs) |
| `ne-destinations` | year × destination region | `passengers` boarded at a Northeast origin |
| `ne-airport-years` | year × Northeast origin airport | `passengers`, `windowPassengers` |
| `hub-destinations` | year × hub (SBFZ, SBRF, SBSV) | `windowWeeklyDestinations` (directional) |
| `ne-monthly` | year × month | `passengers` on stages with origin or destination in the Northeast |
| `airline-concentration` | year | `airlines` (with passengers > 0), `top3Share` (0–1), `hhi` (0–10000) |
| `map-routes` | year × undirected pair `a`–`b` | top 160 pairs per year with both endpoints in the public register: `passengers`, `departures`, `loadFactor` (`null` when the source reports RPK above ASK; listed in `index.json` → `sourceIssues`), `stageKm` |

**Download.** `download/anac-domestico-regular-2000-2026.zip` holds one CSV with every
source row behind the views (`NATUREZA = DOMÉSTICA`, `GRUPO_DE_VOO = REGULAR`), unaggregated,
with ANAC's original column names and formatting (semicolon separator, decimal comma, UTF-8
with BOM). Rows are sorted and the zip timestamp is fixed, so the same source yields the same
file. `index.json` → `download` records rows, columns, sizes, the source update line and the
ANAC page for the full original file (international and non-scheduled flights included).

Region values are ANAC's (`NORDESTE`, `SUDESTE`, …). Labels in pt-BR are the frontend's job.

## Next contracts planned, not yet implemented
- `delays/{year}/{month}.json` for VRA daily calendar; only where VRA source is available.
- `geography/brazil-states.topojson` verified IBGE boundary (may be versioned due to size).

Each derived dataset should include its own metadata/definitions/coverage, not just values. When changing files, update Zod schemas, Python validator, tests and this document in the same PR.
