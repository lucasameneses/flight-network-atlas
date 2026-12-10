# Flight Network Atlas

**Todo voo passa por São Paulo? A malha aérea brasileira de 2000 a 2026 vista do Nordeste.**

Interactive web visualization of Brazilian domestic scheduled flights, built as a guided reading: one question per screen, a short note on how to read it, and the chart beside it. The interface is in pt-BR.

## Questions

1. Where do people boarding in the Northeast go? (route map and destination shares)
2. More routes or fuller planes?
3. Which airport became the gateway?
4. How many airlines run the network?
5. When does the Northeast fly?
6. Are the Northeast routes long and full?

The year and airport filters are shared by the charts; clicking an airport or a bar also filters. The map opens full screen with zoom and pan.

## Built with

- React, TypeScript and Vite
- D3 for the route map; Vega-Lite for the other charts
- Python and DuckDB for the data pipeline
- Vitest, ESLint, Prettier, GitHub Actions and GitHub Pages

## Run locally

Requires Node.js 22.12+ (and Python 3.11+ for the pipeline).

```bash
npm install
npm run dev
npm run check

pip install -e '.[dev]'
python -m pytest pipeline/tests
```

## Data

Source: [ANAC, Dados Estatísticos do Transporte Aéreo](https://www.anac.gov.br/acesso-a-informacao/dados-abertos/areas-de-atuacao/voos-e-operacoes-aereas/dados-estatisticos-do-transporte-aereo), domestic scheduled flights from 2000 to 2026 (the last year is partial), plus ANAC public aerodromes and IBGE state boundaries. The repository holds only the processed exports in `public/data/`.

See [architecture](docs/architecture.md), [data contract](docs/data-contract.md), [methodology](docs/methodology.md) and [sources](docs/sources.md).

## Credit

Academic teamwork by Lucas Alves and Nelson Felipe.
