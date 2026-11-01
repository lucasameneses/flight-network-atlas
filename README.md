# Flight Network Atlas

**Working title:** _Todo voo passa por São Paulo? A malha aérea brasileira de 2000 a 2026 vista do Nordeste._

A research-oriented, interactive web visualization exploring Brazilian domestic air routes, airport connectivity and historical changes, with an emphasis on the Northeast and Fortaleza.

> **Status:** scaffold, not the completed academic visualization. The development-only fixture is synthetic and must never be presented as ANAC evidence. Production starts with an empty-data state until verified exports are provided.

## Stack

- React, TypeScript, Vite 8; D3 for maps, Vega-Lite/Vega-Embed for charts.
- Python + DuckDB for local ETL; Pytest + Ruff for processing quality.
- Vitest, ESLint, Prettier; GitHub Actions and GitHub Pages.
- Code and technical docs in English; UI and academic output in pt-BR.

## Requirements

- Node.js **22.12+** (or a currently supported Vite-compatible version)
- Python **3.11+**
- npm and Git

## First run

```bash
npm install
npm run dev
```

Commit the generated `package-lock.json` before collaborating; GitHub Actions prefers `npm ci` when that lockfile is present. Development displays a **clearly labeled synthetic fixture** until official data are exported.

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build

python -m venv .venv
source .venv/bin/activate   # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -e '.[dev]'
python -m pytest pipeline/tests
ruff check pipeline
python -m pipeline.inspect_csv --help
```

## Real data onboarding

1. Confirm the agreed definitions in [`docs/methodology.md`](docs/methodology.md) and [`docs/data-contract.md`](docs/data-contract.md).
2. Download source files from official ANAC and IBGE channels into **untracked** `data/raw/`.
3. Use `python -m pipeline.inspect_csv data/raw/your_file.csv` to inspect columns and inferred types.
4. Implement and validate aggregation against the documented contract (not included yet, because official raw columns have not been verified in this starter).
5. Export `public/data/manifest.json`, `public/data/airports.json`, and `public/data/routes/{year}.json`. Real data loader will then replace the fixture.

No binary/raw datasets are bundled, and no unverified ANAC statistics are generated.

## Architecture

```text
ANAC + IBGE (data/raw/ ignored)
       → Python / DuckDB
       → verified static exports (public/data/)
       → browser data loader + shared filters
       → D3 map + Vega-Lite charts
       → Vite build → GitHub Pages
```

See [Architecture](docs/architecture.md), [Data contract](docs/data-contract.md), [Methodology](docs/methodology.md), [Roadmap](docs/implementation-plan.md), [Contributing](CONTRIBUTING.md), and [Claude instructions](CLAUDE.md).

## Publication

This template includes a Pages workflow. Enable **Settings → Pages → Build and deployment → Source: GitHub Actions** after creating the repository. `vite.config.ts` uses `GITHUB_REPOSITORY` for the repo-base path in CI; when deploying from a custom domain, adjust `base` accordingly.

## Credit

Academic teamwork: Lucas Alves and Nelson Felipe. Original public datasets remain credited to ANAC and IBGE. An explicit software license is pending the team's decision.
