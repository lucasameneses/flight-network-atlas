# Architecture

## Deployment model

The public site is a **static visualization**, not a real-time flight tracker. No server-side database or Python runtime is deployed.

```text
Official ANAC datasets + IBGE boundaries
    ↓ inspect raw header/coverage
Raw files (local, untracked; immutable)
    ↓ SQL / Python with DuckDB, documented aggregation rules
Cleaned canonical tables (local, untracked)
    ↓ validate semantic totals and export contracts
Small versioned/approved JSON exports in public/data
    ↓ fetch once per selected year
React (selectedYear, selectedAirport, later region and airline)
    ├── D3: geographic route map and timeline transitions
    └── Vega-Lite + Vega-Embed: statistical charts
    ↓
GitHub Pages / Vite built static assets
```

## Design decisions
- **Vite + React + TypeScript:** one place for filters and coordinated visualization state. React owns components; D3 only owns its own SVG descendants; Vega only owns its embed container. Always finalize embed instances.
- **Readymade aggregates:** do not load source-size raw CSVs into a browser. Avoid client-side high-cardinality joins.
- **Chunked exports:** `routes/{year}.json` limits per-year requests; preload neighboring years later if animations need it and memory permits.
- **Single source of truth:** global filter state in `src/state`. A view dispatches a selection; other views rerender from that same selection. Avoid D3→Vega imperative event cycles.
- **Data boundary:** `src/data/loadDashboard.ts` validates every dashboard export, the airport register and the IBGE topology via Zod before rendering. A missing or corrupted file shows an error state; there is no synthetic fallback.
- **Geospatial input:** IBGE state boundaries (TopoJSON, 27 states) are downloaded by `pipeline/download_all_data.py --only ibge`, checked and copied by `pipeline/export_dashboard.py`, and drawn by `src/map/RouteMap.tsx` with a projection fitted to them.
- **Charts:** `src/charts/specs.ts` builds Vega-Lite specs once per dataset; year and airport reach every view as Vega signals through `src/charts/VegaChart.tsx`, which loads Vega on demand. Chart data comes from pure functions in `src/charts/chartData.ts`.
- **Accessibility:** yellow marks only the answer and differs from the greys in lightness; every color-coded view has a text legend, Fortaleza is dashed in P3, and each question has a data table (`src/charts/tables.ts`).

## Performance constraints
- Simplify IBGE polygons ahead of time; avoid excess feature detail.
- Do not animate millions of individual flights; aggregate route/year and passenger/airport counts.
- Precompute top-N and out-of-scope categories when the network grows. Keep a clear 'all routes' option if analytical validity requires it.
- Use robust empty/loading/error states; avoid presenting missing values as zero.
- Test mobile layout, color contrast, keyboard selection and reduced-motion preferences.

## Known limitations
- Delays (VRA) are not part of the views; only 2025 is downloaded.
- The base counts flight legs, not itineraries: a stage landing in São Paulo is not a connection there.
- Story (scroll) mode from the proposal is not implemented; each question shows its answer as a headline figure instead.
