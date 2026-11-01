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
- **Data boundary:** `src/data/loadData.ts` validates runtime data via Zod. A corrupted export blocks display rather than silently producing misleading charts.
- **Dev-only fixture:** local dev may display synthetic routes with a permanent warning; production shows an explicit empty state until verified official exports exist. Do not bundle or enable fake production fallback.
- **Geospatial input:** the present scaffold demonstrates projected points and edges, **not IBGE state boundaries**. Add simplified topology from official IBGE and topojson-client in the map milestone.

## Performance constraints
- Simplify IBGE polygons ahead of time; avoid excess feature detail.
- Do not animate millions of individual flights; aggregate route/year and passenger/airport counts.
- Precompute top-N and out-of-scope categories when the network grows. Keep a clear 'all routes' option if analytical validity requires it.
- Use robust empty/loading/error states; avoid presenting missing values as zero.
- Test mobile layout, color contrast, keyboard selection and reduced-motion preferences.

## Known initial limitations
The scaffold contains one D3 route-network chart and one Vega-Lite bar chart for validating shared filter plumbing. It does **not** implement the full five visualization types, ingest ANAC source files, load IBGE boundaries, expose narrative mode, or include authoritative statistical conclusions.
