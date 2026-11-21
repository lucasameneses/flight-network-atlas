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
        if not all(
            isinstance(record[key], str) and record[key] for key in ("origin", "destination")
        ):
            raise ValueError(f"route[{index}] invalid airport code")
        if any(
            len(record[code]) != 4 or not record[code].isupper()
            for code in ("origin", "destination")
        ):
            raise ValueError(f"route[{index}] invalid airport code format")
        key = (record["origin"], record["destination"])
        if key in seen:
            raise ValueError(f"route[{index}] duplicate directional route")
        seen.add(key)
        for field in ("passengers", "departures"):
            value = record[field]
            if isinstance(value, bool) or not isinstance(value, int) or value < 0:
                raise ValueError(f"route[{index}] invalid {field}")


def validate_manifest(manifest: dict) -> None:
    required = {"schemaVersion", "status", "source", "updatedAt", "availableYears", "coverageNote"}
    missing = required - manifest.keys()
    if missing:
        raise ValueError(f"manifest missing {sorted(missing)}")
    if manifest["schemaVersion"] != 1:
        raise ValueError("manifest schemaVersion must be 1")
    if manifest["status"] != "verified":
        raise ValueError("manifest status must be 'verified' for browser exports")
    if manifest["source"] != "ANAC":
        raise ValueError(f"manifest unexpected source: {manifest['source']}")
    if not isinstance(manifest["availableYears"], list) or not manifest["availableYears"]:
        raise ValueError("manifest availableYears must be a non-empty array")
    if not isinstance(manifest["coverageNote"], str) or not manifest["coverageNote"].strip():
        raise ValueError("manifest coverageNote must be a non-empty string")


def validate_airports(airports: list[dict]) -> None:
    seen: set[str] = set()
    for index, airport in enumerate(airports):
        required = {"icao", "name", "state", "latitude", "longitude"}
        missing = required - airport.keys()
        if missing:
            raise ValueError(f"airport[{index}] missing {sorted(missing)}")
        if (
            not isinstance(airport["icao"], str)
            or len(airport["icao"]) != 4
            or not airport["icao"].isupper()
        ):
            raise ValueError(f"airport[{index}] invalid icao")
        if airport["icao"] in seen:
            raise ValueError(f"airport[{index}] duplicate icao {airport['icao']}")
        seen.add(airport["icao"])
        if not isinstance(airport["name"], str) or not airport["name"].strip():
            raise ValueError(f"airport[{index}] invalid name")
        if not isinstance(airport["state"], str) or len(airport["state"]) != 2:
            raise ValueError(f"airport[{index}] invalid state")
        for field in ("latitude", "longitude"):
            if isinstance(airport[field], bool) or not isinstance(airport[field], (int, float)):
                raise TypeError(f"airport[{index}] invalid {field}")
        if not -90 <= airport["latitude"] <= 90:
            raise ValueError(f"airport[{index}] latitude out of range")
        if not -180 <= airport["longitude"] <= 180:
            raise ValueError(f"airport[{index}] longitude out of range")


def validate_file(path: Path, year: int) -> None:
    records = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(records, list):
        raise TypeError("route export must be an array")
    validate_routes(records, year)
    print(f"Validated {len(records)} route records for {year}")


def main() -> None:
    import argparse

    parser = argparse.ArgumentParser(description="Validate browser-ready JSON exports")
    parser.add_argument("file", type=Path)
    parser.add_argument(
        "--kind",
        choices=("routes", "manifest", "airports"),
        default="routes",
        help="Which export kind the file contains (default: routes)",
    )
    parser.add_argument(
        "--year", type=int, help="Year of a routes export (required for --kind routes)"
    )
    args = parser.parse_args()
    payload = json.loads(args.file.read_text(encoding="utf-8"))
    if args.kind == "routes":
        if args.year is None:
            parser.error("--year is required when --kind routes")
        validate_file(args.file, args.year)
    elif args.kind == "manifest":
        validate_manifest(payload)
        print("Validated manifest")
    else:
        validate_airports(payload)
        print(f"Validated {len(payload)} airports")


if __name__ == "__main__":
    main()
