# ADR 0001 — Static site with offline aggregation

**Status:** Proposed (confirm with the team)

## Context
The source datasets span many years and contain numerous records; the public artifact must be accessible without a managed server and allow coordinated maps and charts.

## Decision
Use a React/TypeScript Vite site hosted on GitHub Pages, D3 for geographic maps, Vega-Lite for statistics, and Python + DuckDB for reproducible local aggregation. Validate static browser exports before publication. Keep a single shared filter state.

## Consequences
- Lower hosting and operational complexity; fast client exploration from small files.
- Requires precomputation/versioned aggregate refreshes rather than live querying.
- Must plan chart coverage across differing temporal source ranges.
- A nontrivial data-contract migration may be needed if exports grow beyond acceptable per-year loads.
