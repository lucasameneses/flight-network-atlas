"""Basic correctness checks for browser-ready route exports.

This does not replace domain-level checks against ANAC subtotals.
"""
from __future__ import annotations

import json
from pathlib import Path


def validate_routes(records: list[dict], year: int) -> None:
    seen: set[tuple[str, str]] = set()
    for index, record in enumerate(records):
        required = {"year", "origin", "destination", "passengers", "departures"}
        missing = required - record.keys()
        if missing:
            raise ValueError(f"route[{index}] missing {sorted(missing)}")
        if record["year"] != year:
            raise ValueError(f"route[{index}] has unexpected year")
        if record["origin"] == record["destination"]:
            raise ValueError(f"route[{index}] is self-referential")
        if not all(isinstance(record[key], str) and record[key] for key in ("origin", "destination")):
            raise ValueError(f"route[{index}] invalid airport code")
        if any(len(record[code]) != 4 or not record[code].isupper() for code in ("origin", "destination")):
            raise ValueError(f"route[{index}] invalid airport code format")
        key = (record["origin"], record["destination"])
        if key in seen:
            raise ValueError(f"route[{index}] duplicate directional route")
        seen.add(key)
        for field in ("passengers", "departures"):
            value = record[field]
            if isinstance(value, bool) or not isinstance(value, int) or value < 0:
                raise ValueError(f"route[{index}] invalid {field}")


def validate_file(path: Path, year: int) -> None:
    records = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(records, list):
        raise ValueError("route export must be an array")
    validate_routes(records, year)
    print(f"Validated {len(records)} route records for {year}")


def main() -> None:
    import argparse

    parser = argparse.ArgumentParser(description="Validate route JSON export")
    parser.add_argument("file", type=Path)
    parser.add_argument("--year", type=int, required=True)
    args = parser.parse_args()
    validate_file(args.file, args.year)


if __name__ == "__main__":
    main()
