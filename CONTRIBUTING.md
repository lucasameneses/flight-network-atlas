# Contributing

- Discuss schema or methodology changes with the other teammate before implementation; treat contract changes as API changes.
- Open a small PR per deliverable: `feat/map-static`, `feat/timeline`, `feat/vega-charts`, `feat/linked-views`, `data/etl-exports`, etc.
- `main` remains protected when possible; use feature branches and review before merging.
- Commit messages in English, e.g. `feat(map): render annual route network`.
- Never commit bulk ANAC files, DuckDB databases, local `.env`, or uncertain data exports.
- Include tests and a screenshot for visual changes; state source-year and counting semantics when presenting numerical findings.
- Do not add new libraries without a clear requirement, and use accessible controls and reduced-motion alternatives.
- Before opening a PR, run `npm run check`; for pipeline edits also run `python -m pytest pipeline/tests` and `ruff check pipeline`.
