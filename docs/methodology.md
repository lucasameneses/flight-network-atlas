# Research methodology and caveats

This page is a checklist for finalizing the academic metrics. Do **not** interpret provisional exploration results as verified production evidence.

## Scope from team's proposal
- Historical domestic air network: **2000–2026**, with 2026 explicitly **partial** (at proposal time through Sep 2026).
- Historical network/passengers: ANAC *Dados Estatísticos do Transporte Aéreo*.
- Day-specific departures/delays: ANAC VRA, originally **2025 complete** with 2019–2026 proposed for acquisition.
- Geographic airports: ANAC aerodrome register; state geometry: IBGE.
- Focus: Brazilian domestic flights, Nordeste, Fortaleza, São Paulo airport share, Fortaleza vs Recife, airlines and punctuality.

## Five research questions
1. How did passenger volume and flight route availability change since 2000?
2. Did the share of Northeast outbound passenger **stages** ending at Guarulhos, Congonhas or Viracopos increase?
3. How did Fortaleza recover relative to Recife between 2019 and 2025?
4. How concentrated has the domestic airline market become?
5. When and where do domestic departures run over 15 minutes late?

## Definitions to validate together
- Passenger count: paying + free passengers per **flight stage** (not unique people or whole itineraries).
- Network route: define either ordered origin→destination or unordered pair; keep separate and explain weekly frequency threshold. A route with at least one flight per week needs a clear denominator (e.g. >=52 departures per full year is **not always equivalent** to a flight in each week).
- São Paulo: explicitly list ICAO codes and specify whether 'destination' is stage destination, not transfer hub use.
- Departure delay: actual departure time minus scheduled time for **completed** flights with usable scheduled and actual times. Cancellation is a different category and denominator.
- Historical month/year comparisons: use comparable completeness windows; never compare Jan–Sep 2026 directly to all of 2025 without normalization.
- Airline identity: establish stable historical aliases (mergers, corporate codes) and clarify market definition.
- Airports: maintain historic code mapping and avoid false renames/merges.

## Corrections or unresolved questions spotted in submitted proposal
- H1 says passengers 27.7m→100.9m, routes 408→426, and average per route **~5×**. Arithmetic on the two quoted pairs gives `(100.9/426)/(27.7/408)≈3.49×`. Verify the original SQL and metric definition or revise the claim.
- Do not claim flights **connect through** São Paulo merely because passenger stages **end** at São Paulo airports; itineraries are not fully known.
- 'Three basic graph types' should be unambiguously line, bar, **scatter**; stacked/diverging bars are both bars. Special types: geographic route map + calendar heatmap.
- The proposal's essential scope described bar types as distinct basics; align implementation with the teacher's rubric before marking criteria complete.
- 2026 is partial and VRA years differ from historical statistics. Charts must state unavailable coverage, not show zero.

## Evidence workflow for claims
For every public number, record: dataset URL/version, access date, exact filters, SQL/script path, numerator, denominator, comparison period, and cross-check. Preserve a small machine-readable `metrics-audit` file once real aggregations are implemented.
