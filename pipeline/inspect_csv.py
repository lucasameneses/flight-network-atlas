"""Inspect an original CSV without editing or publishing it.

Usage:
    python -m pipeline.inspect_csv data/raw/example.csv
"""
from __future__ import annotations

import argparse
from pathlib import Path


def inspect_csv(file_path: Path) -> None:
    try:
        import duckdb
    except ImportError as exc:
        raise SystemExit("Install dependencies: pip install -e '.[dev]'") from exc

    if not file_path.is_file() or file_path.suffix.lower() != ".csv":
        raise SystemExit(f"Not a CSV file: {file_path}")

    con = duckdb.connect(":memory:")
    try:
        # Parameter binding protects file paths from being interpreted as SQL code.
        schema = con.execute("DESCRIBE SELECT * FROM read_csv(?)", [str(file_path)]).fetchall()
        for name, dtype, *_ in schema:
            print(f"{name}: {dtype}")
        count = con.execute("SELECT count(*) FROM read_csv(?)", [str(file_path)]).fetchone()
        print(f"Rows: {count[0] if count else 0}")
    finally:
        con.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Inspect a raw ANAC CSV using DuckDB")
    parser.add_argument("file", type=Path)
    args = parser.parse_args()
    inspect_csv(args.file)


if __name__ == "__main__":
    main()
