# Implementation roadmap and ownership

Derived from the team's project proposal dated Oct 20, 2026. Dates are historical targets from that proposal; replan with your teammate if changed. Final delivery: **Dec 10, 2026**.

| Proposed window | Owner | Result / acceptance check |
|---|---|---|
| Oct 28–Nov 3 | Lucas | Data cleaning and aggregated exports; real ANAC files validated and small JSON generated |
| Oct 28–Nov 3 | Nelson | Static D3 route network from real processed exports, Brazil outlines from IBGE |
| Nov 4–10 | Nelson | Timeline controls and annual transitions, 2000–2026 with 2026 partial marker |
| Nov 4–10 | Lucas | Vega-Lite line, stacked and divergent bar charts |
| Nov 11–17 | Lucas | Delay calendar; add **scatter** to guarantee third distinct basic type |
| Nov 11–17 | Nelson | Coordinated airport selection and year filters across all views |
| Nov 18–24 | Both | Research conclusions, review methods, prioritize stretch features |
| Nov 25–Dec 1 | Both | Accessibility, responsiveness, user testing |
| Dec 2–4 | Nelson | GitHub Pages publication and verification |
| Dec 5–9 | Both | Buffer, presentation, final QA |
| Dec 10 | Both | Deliver |

## Required for rubric
- Three **different** basic chart types: lines, bars, scatterplot.
- Two special chart types: geographic route map/network, calendar heatmap.
- Coordinated views with meaningful linked filtering; user can select airport and time.
- D3/Vega/Vega-Lite as the visual implementation technologies.
- Justified visual encodings (effectiveness and expressiveness), valid research questions.

## First four vertical slices
1. **Scaffold** (this package): bootstrapped app, synthetic DEV only, one D3 map and Vega bar linked by airport/year, quality checks, docs.
2. **Verified data**: inspect official columns, encode ETL, compare aggregate totals with published ANAC figures, export manifest + annual routes.
3. **Actual network map**: load IBGE boundaries, join real airports, route widths and selection, time slider.
4. **Coordinated analysis**: several statistical views and calendar, selected time/region/company; audit a complete flow from click to all updated charts.

### Stretch only after required criteria are met
Guided storytelling, animated step-by-step narratives, hover-rich scatter, sophisticated time brushing, extra motion. Prioritize the research questions, data integrity and interactivity before cosmetic polish.
