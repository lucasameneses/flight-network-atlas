#!/usr/bin/env python3
"""Export browser-ready datasets per docs/data-contract.md (v1).

Reads the raw ANAC tables in data/raw/ (obtained via pipeline/download_all_data.py),
aggregates paying + free passengers and departures per directional route and year
(domestic scheduled flights only), and writes public/data/*.json.

Before granting manifest status "verified", the exporter reconciles the raw-CSV
aggregation against an independently processed parquet copy with --parquet
(exact per-year passengers and route counts). Without that check it refuses to
write the manifest, because the browser schema only trusts verified data.

Routes referencing aerodromes absent from the official public register keep their
records (no data loss); the audit file lists them so the team can decide how to
geolocate them later. Coordinates are never fabricated.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import re
import unicodedata
from datetime import date
from pathlib import Path
from typing import Any

import duckdb

ICAO_PATTERN = re.compile(r"^[A-Z0-9]{4}$")

STATE_SIGLAS = {
    "ACRE": "AC",
    "ALAGOAS": "AL",
    "AMAPA": "AP",
    "AMAZONAS": "AM",
    "BAHIA": "BA",
    "CEARA": "CE",
    "DISTRITO FEDERAL": "DF",
    "ESPIRITO SANTO": "ES",
    "GOIAS": "GO",
    "MARANHAO": "MA",
    "MATO GROSSO": "MT",
    "MATO GROSSO DO SUL": "MS",
    "MINAS GERAIS": "MG",
    "PARA": "PA",
    "PARAIBA": "PB",
    "PARANA": "PR",
    "PERNAMBUCO": "PE",
    "PIAUI": "PI",
    "RIO DE JANEIRO": "RJ",
    "RIO GRANDE DO NORTE": "RN",
    "RIO GRANDE DO SUL": "RS",
    "RONDONIA": "RO",
    "RORAIMA": "RR",
    "SANTA CATARINA": "SC",
    "SAO PAULO": "SP",
    "SERGIPE": "SE",
    "TOCANTINS": "TO",
}


def _normalise(text: str) -> str:
    stripped = unicodedata.normalize("NFKD", text.strip().upper())
    return "".join(char for char in stripped if not unicodedata.combining(char))


def read_aerodromes(
    path: Path,
) -> tuple[dict[str, dict[str, Any]], dict[str, int]]:
    """Parse the public aerodrome register (latin-1 encoding, title line first)."""
    text = path.read_text(encoding="latin-1")
    reader = csv.DictReader(io.StringIO(text.split("\n", 1)[1]), delimiter=";")
    airports: dict[str, dict[str, Any]] = {}
    audit = {"rows": 0, "skippedBadIcao": 0, "skippedBadCoords": 0, "skippedNoState": 0}
    for row in reader:
        audit["rows"] += 1
        icao = (row.get("Código OACI") or "").strip().upper()
        state = STATE_SIGLAS.get(_normalise(row.get("UF") or ""), "")
        try:
            latitude = float(row["LATGEOPOINT"])
            longitude = float(row["LONGEOPOINT"])
        except (KeyError, TypeError, ValueError):
            audit["skippedBadCoords"] += 1
            continue
        if not ICAO_PATTERN.match(icao):
            audit["skippedBadIcao"] += 1
            continue
        if len(state) != 2:
            audit["skippedNoState"] += 1
            continue
        if icao not in airports:  # first occurrence wins; register has no duplicates in practice
            airports[icao] = {
                "icao": icao,
                "name": (row.get("Nome") or "").strip(),
                "state": state,
                "latitude": latitude,
                "longitude": longitude,
            }
    return airports, audit


def _route_aggregate_query(table: str) -> str:
    return f"""
        with stages as (
            select cast(ANO as int) as year,
                   upper(AEROPORTO_DE_ORIGEM_SIGLA) as origin,
                   upper(AEROPORTO_DE_DESTINO_SIGLA) as destination,
                   coalesce(try_cast(PASSAGEIROS_PAGOS as bigint), 0)
                     + coalesce(try_cast(PASSAGEIROS_GRATIS as bigint), 0) as passengers
            from {table}
            where NATUREZA = 'DOMÉSTICA' and GRUPO_DE_VOO = 'REGULAR'
        )
        select year, origin, destination,
               sum(passengers) as passengers,
               count(*) as route_count
        from stages
        where origin <> destination
              and length(origin) = 4 and length(destination) = 4
        group by year, origin, destination
    """


def aggregate_routes(
    stats_path: Path,
    con: duckdb.DuckDBPyConnection,
) -> tuple[dict[int, list[dict[str, Any]]], dict[int, list[int]]]:
    """Aggregate domestic scheduled stages per directional route and year.

    Returns the route records per year and the months covered per year (for
    coverage notes). All rows become records even with zero passengers or
    departures, matching the team's earlier route-counting metric.
    """
    con.execute(
        f"""
        create view stats_raw as
        select * from read_csv('{stats_path}', skip=1, delim=';', quote='"',
                               all_varchar=true)
        """
    )
    con.execute(
        """
        create view stats as
        select cast(ANO as int) as year,
               upper(AEROPORTO_DE_ORIGEM_SIGLA) as origin,
               upper(AEROPORTO_DE_DESTINO_SIGLA) as destination,
               coalesce(try_cast(PASSAGEIROS_PAGOS as bigint), 0)
                 + coalesce(try_cast(PASSAGEIROS_GRATIS as bigint), 0) as passengers,
               coalesce(try_cast(DECOLAGENS as bigint), 0) as departures
        from stats_raw
        where NATUREZA = 'DOMÉSTICA' and GRUPO_DE_VOO = 'REGULAR'
        """
    )
    rows = con.execute(
        """
        select year, origin, destination,
               sum(passengers) as passengers,
               sum(departures) as departures,
               count(*) as records
        from stats
        where origin <> destination
              and length(origin) = 4 and length(destination) = 4
        group by year, origin, destination
        order by year, origin, destination
        """
    ).fetchall()
    routes: dict[int, list[dict[str, Any]]] = {}
    for year, origin, destination, passengers, departures, records in rows:
        routes.setdefault(int(year), []).append(
            {
                "year": int(year),
                "origin": origin,
                "destination": destination,
                "passengers": int(passengers),
                "departures": int(departures),
                "records": int(records),
            }
        )
    months_per_year = {
        year: [
            int(month)
            for (month,) in con.execute(
                f"select distinct cast(MES as int) from stats_raw where cast(ANO as int) = {year} order by 1"
            ).fetchall()
        ]
        for year in sorted(routes)
    }
    return routes, months_per_year


def reconcile(
    parquet: Path,
    con: duckdb.DuckDBPyConnection,
) -> list[dict[str, Any]]:
    """Compare per-year route counts and passengers between raw CSV and processed parquet."""
    con.execute(f"create or replace view parquet_raw as select * from read_parquet('{parquet}')")
    csv_totals = con.execute(
        f"select year, sum(passengers), sum(route_count) from ({_route_aggregate_query('stats_raw')}) "
        "group by year order by year"
    ).fetchall()
    parquet_totals = con.execute(
        f"select year, sum(passengers), sum(route_count) from ({_route_aggregate_query('parquet_raw')}) "
        "group by year order by year"
    ).fetchall()
    csv_by_year = {int(year): (int(pax), int(routes)) for year, pax, routes in csv_totals}
    parquet_by_year = {int(year): (int(pax), int(routes)) for year, pax, routes in parquet_totals}
    report = []
    failed = False
    for year in sorted(set(csv_by_year) | set(parquet_by_year)):
        csv_pax, csv_routes = csv_by_year.get(year, (0, 0))
        parquet_pax, parquet_routes = parquet_by_year.get(year, (0, 0))
        match = csv_pax == parquet_pax and csv_routes == parquet_routes
        failed = failed or not match
        report.append(
            {
                "year": year,
                "csvPassengers": csv_pax,
                "parquetPassengers": parquet_pax,
                "csvRoutes": csv_routes,
                "parquetRoutes": parquet_routes,
                "match": match,
            }
        )
    if failed:
        mismatches = [line for line in report if not line["match"]]
        raise SystemExit(
            f"Reconciliation failed; refusing to write a verified manifest. Diverging years: {mismatches}"
        )
    return report


def audit_unregistered_endpoints(
    routes: dict[int, list[dict[str, Any]]],
    airports: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    """Summarise route endpoints that the public aerodrome register does not cover."""
    usage: dict[str, dict[str, int]] = {}
    for year_routes in routes.values():
        for record in year_routes:
            for field in ("origin", "destination"):
                icao = record[field]
                if icao not in airports:
                    entry = usage.setdefault(icao, {"records": 0, "passengers": 0, "departures": 0})
                    entry["records"] += record["records"]
                    entry["passengers"] += record["passengers"]
                    entry["departures"] += record["departures"]
    return [
        {"icao": icao, **values}
        for icao, values in sorted(usage.items(), key=lambda item: -item[1]["passengers"])
    ]


def write_export(
    out_dir: Path,
    routes: dict[int, list[dict[str, Any]]],
    airports: dict[str, dict[str, Any]],
    complete_years: list[int],
    coverage_note: str,
    audit: dict[str, Any],
) -> None:
    routes_dir = out_dir / "routes"
    routes_dir.mkdir(parents=True, exist_ok=True)
    for year in sorted(routes):
        payload = [
            {
                "year": record["year"],
                "origin": record["origin"],
                "destination": record["destination"],
                "passengers": record["passengers"],
                "departures": record["departures"],
            }
            for record in routes[year]
        ]
        path = routes_dir / f"{year}.json"
        path.write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
        )
    airports_path = out_dir / "airports.json"
    airports_path.write_text(
        json.dumps(
            [airports[icao] for icao in sorted(airports)], ensure_ascii=False, separators=(",", ":")
        ),
        encoding="utf-8",
    )
    manifest = {
        "schemaVersion": 1,
        "status": "verified",
        "source": "ANAC",
        "updatedAt": date.today().isoformat(),
        "availableYears": complete_years,
        "coverageNote": coverage_note,
    }
    (out_dir / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (out_dir / "metrics-audit.json").write_text(
        json.dumps(audit, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def build_exports(
    data_dir: Path,
    out_dir: Path,
    parquet: Path,
    stats_name: str = "Dados_Estatisticos.csv",
    aerodromes_name: str = "AerodromosPublicos.csv",
) -> dict[str, Any]:
    """Run the full export; raises SystemExit when sources are missing or reconciliation fails."""
    con = duckdb.connect()
    stats_path = data_dir / stats_name
    if not stats_path.exists():
        raise SystemExit(
            f"Missing source file: {stats_path}. Run pipeline/download_all_data.py first."
        )
    aerodromes_path = data_dir / aerodromes_name
    if not aerodromes_path.exists():
        raise SystemExit(
            f"Missing source file: {aerodromes_path}. Run pipeline/download_all_data.py first."
        )
    if not parquet.exists():
        raise SystemExit(f"Missing reconciliation parquet: {parquet}.")
    airports, register_audit = read_aerodromes(aerodromes_path)
    routes, months_per_year = aggregate_routes(stats_path, con)
    reconciliation = reconcile(parquet, con)
    unregistered = audit_unregistered_endpoints(routes, airports)
    unregistered_pax = sum(item["passengers"] for item in unregistered)
    total_pax = sum(record["passengers"] for items in routes.values() for record in items)
    unregistered_share = round(unregistered_pax / total_pax, 4) if total_pax else 0.0
    complete_years = [
        year for year in sorted(months_per_year) if months_per_year[year] == list(range(1, 13))
    ]
    partial_years = {
        year: months_per_year[year]
        for year in sorted(months_per_year)
        if year not in complete_years
    }
    audit = {
        "generatedBy": "pipeline/export_routes.py",
        "generatedAt": date.today().isoformat(),
        "sourceFiles": {"statistics": stats_name, "aerodromes": aerodromes_name},
        "definitions": {
            "scope": "Domestic scheduled (regular) passenger stages, ANAC Dados Estatisticos",
            "passengers": "Paying + free passengers summed per directional stage-route and year",
            "departures": "Take-offs summed per directional stage-route and year",
            "routeRecord": "Directional origin-destination pair present in the filtered source year",
        },
        "filters": {"NATUREZA": "DOMÉSTICA", "GRUPO_DE_VOO": "REGULAR"},
        "reconciliation": reconciliation,
        "registerAudit": register_audit,
        "unregisteredEndpoints": {
            "count": len(unregistered),
            "shareOfPassengers": unregistered_share,
            "note": (
                "Routes keep their records; only endpoints located in the public register render "
                "on the map. Decide with the team how to geolocate the remainder."
            ),
            "endpoints": unregistered,
        },
        "monthsPerYear": months_per_year,
    }
    if complete_years:
        complete_note = f"Complete years: {complete_years[0]}-{complete_years[-1]}."
    else:
        complete_note = "No complete year in the source."
    coverage_note = (
        f"Domestic scheduled flights per ANAC Dados Estatisticos. {complete_note} "
        f"{len(partial_years)} partial year(s) exported with their months in metrics-audit.json: "
        f"{partial_years}. "
        f"{unregistered_share:.1%} of passengers use stage-routes whose aerodromes are not in the "
        "official public register (listed in metrics-audit.json); those pairs appear in charts and "
        "summaries but not on the map until geolocated."
    )
    write_export(out_dir, routes, airports, complete_years, coverage_note, audit)
    return {
        "completeYears": complete_years,
        "partialYears": partial_years,
        "years": sorted(routes),
        "routeFiles": len(routes),
        "routeRecords": sum(len(items) for items in routes.values()),
        "airports": len(airports),
        "unregisteredEndpoints": len(unregistered),
        "unregisteredPassengerShare": unregistered_share,
        "auditPath": str(out_dir / "metrics-audit.json"),
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Export validated ANAC route aggregates per data-contract v1"
    )
    parser.add_argument(
        "--data-dir", type=Path, default=Path("data/raw"), help="Directory with raw ANAC CSVs"
    )
    parser.add_argument(
        "--out-dir", type=Path, default=Path("public/data"), help="Export destination"
    )
    parser.add_argument(
        "--parquet",
        type=Path,
        required=True,
        help="Independently processed parquet with the same columns, for reconciliation",
    )
    args = parser.parse_args()
    summary = build_exports(args.data_dir, args.out_dir, args.parquet)
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
