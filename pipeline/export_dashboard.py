#!/usr/bin/env python3
"""Export the aggregates behind the dashboard views (data contract v1, dashboard section).

Reads the raw ANAC statistics CSV in data/raw/ and the public aerodrome register, and
writes one JSON array per dataset to public/data/dashboard/ with an index.json. It also
zips the unaggregated source rows (domestic scheduled, original columns) into
public/data/download/ for the site's download section.

Every dataset uses the same stage filter as pipeline/export_routes.py (domestic scheduled
stages, four-letter ICAO endpoints, origin different from destination), so national
passenger totals must equal the sum of public/data/routes/{year}.json. The exporter checks
that when the route exports exist and refuses to write otherwise.

Partial-year comparisons use a "window": the months covered by the latest source year
(for example January to September). Window metrics are computed over those months for
every year, so the partial year compares like with like.
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import sys
import tempfile
import zipfile
from datetime import date
from pathlib import Path
from typing import Any

import duckdb

sys.path.insert(0, str(Path(__file__).resolve().parent))

from export_routes import read_aerodromes

HUB_AIRPORTS = ("SBFZ", "SBRF", "SBSV")
MAP_ROUTES_PER_YEAR = 160
WEEKLY_DEPARTURES_PER_YEAR = 52
DOWNLOAD_YEARS = "2000-2026"
ANAC_STATISTICS_PAGE = (
    "https://www.anac.gov.br/acesso-a-informacao/dados-abertos/areas-de-atuacao/"
    "voos-e-operacoes-aereas/dados-estatisticos-do-transporte-aereo"
)


def _num(column: str) -> str:
    """SQL for a numeric source column that may use a decimal comma or be empty."""
    return f"coalesce(try_cast(replace({column}, ',', '.') as double), 0)"


def load_stages(stats_path: Path, con: duckdb.DuckDBPyConnection) -> None:
    """Create the `stages` view: filtered domestic scheduled stages with typed measures."""
    con.execute(
        f"""
        create or replace view stats_raw as
        select * from read_csv('{stats_path}', skip=1, delim=';', quote='"', all_varchar=true)
        """
    )
    con.execute(
        f"""
        create or replace view stages as
        select cast(ANO as int) as year,
               cast(MES as int) as month,
               upper(EMPRESA_SIGLA) as airline,
               upper(AEROPORTO_DE_ORIGEM_SIGLA) as origin,
               upper(AEROPORTO_DE_DESTINO_SIGLA) as destination,
               upper(AEROPORTO_DE_ORIGEM_REGIAO) as origin_region,
               upper(AEROPORTO_DE_DESTINO_REGIAO) as destination_region,
               {_num("PASSAGEIROS_PAGOS")} + {_num("PASSAGEIROS_GRATIS")} as passengers,
               {_num("DECOLAGENS")} as departures,
               {_num("ASSENTOS")} as seats,
               {_num("ASK")} as ask,
               {_num("RPK")} as rpk,
               {_num("DISTANCIA_VOADA_KM")} as distance_km
        from stats_raw
        where NATUREZA = 'DOMÉSTICA' and GRUPO_DE_VOO = 'REGULAR'
              and upper(AEROPORTO_DE_ORIGEM_SIGLA) <> upper(AEROPORTO_DE_DESTINO_SIGLA)
              and length(AEROPORTO_DE_ORIGEM_SIGLA) = 4 and length(AEROPORTO_DE_DESTINO_SIGLA) = 4
        """
    )


def comparison_window(con: duckdb.DuckDBPyConnection) -> tuple[int, list[int]]:
    """Latest year and the months it covers; those months form the comparison window."""
    latest = con.execute("select max(year) from stages").fetchone()[0]
    months = [
        m
        for (m,) in con.execute(
            f"select distinct month from stages where year = {latest} order by 1"
        ).fetchall()
    ]
    return int(latest), [int(m) for m in months]


def _rows(con: duckdb.DuckDBPyConnection, sql: str) -> list[dict[str, Any]]:
    cursor = con.execute(sql)
    names = [column[0] for column in cursor.description]
    out = []
    for values in cursor.fetchall():
        record = {}
        for name, value in zip(names, values):
            if isinstance(value, float) and value.is_integer() and name not in _FLOAT_FIELDS:
                value = int(value)
            record[name] = value
        out.append(record)
    return out


_FLOAT_FIELDS = {"loadFactor", "seatsPerDeparture", "stageKm", "top3Share", "hhi"}


def national(con: duckdb.DuckDBPyConnection, window: str, weekly_min: int) -> list[dict[str, Any]]:
    return _rows(
        con,
        f"""
        with pairs as (
            select year, least(origin, destination) as a, greatest(origin, destination) as b,
                   sum(departures) filter (where month in ({window})) as window_departures
            from stages group by all
        ),
        weekly as (
            select year, count(*) filter (where window_departures >= {weekly_min}) as weekly_routes
            from pairs group by year
        )
        select s.year as year,
               cast(sum(passengers) as bigint) as passengers,
               cast(coalesce(sum(passengers) filter (where month in ({window})), 0) as bigint) as windowPassengers,
               cast(coalesce(sum(departures) filter (where month in ({window})), 0) as bigint) as windowDepartures,
               round(sum(seats) / nullif(sum(departures), 0), 1) as seatsPerDeparture,
               round(100 * sum(rpk) / nullif(sum(ask), 0), 1) as loadFactor,
               round(sum(distance_km) / nullif(sum(departures), 0), 1) as stageKm,
               any_value(w.weekly_routes) as windowWeeklyRoutes
        from stages s join weekly w using (year)
        group by s.year order by s.year
        """,
    )


def ne_destinations(con: duckdb.DuckDBPyConnection) -> list[dict[str, Any]]:
    return _rows(
        con,
        """
        select year, destination_region as destinationRegion, cast(sum(passengers) as bigint) as passengers
        from stages where origin_region = 'NORDESTE'
        group by all order by year, destinationRegion
        """,
    )


def ne_airport_years(con: duckdb.DuckDBPyConnection, window: str) -> list[dict[str, Any]]:
    return _rows(
        con,
        f"""
        select year, origin as airport,
               cast(sum(passengers) as bigint) as passengers,
               cast(coalesce(sum(passengers) filter (where month in ({window})), 0) as bigint) as windowPassengers
        from stages where origin_region = 'NORDESTE'
        group by all order by year, airport
        """,
    )


def hub_destinations(
    con: duckdb.DuckDBPyConnection, window: str, weekly_min: int
) -> list[dict[str, Any]]:
    hubs = ", ".join(f"'{icao}'" for icao in HUB_AIRPORTS)
    return _rows(
        con,
        f"""
        with legs as (
            select year, origin, destination,
                   sum(departures) filter (where month in ({window})) as window_departures
            from stages where origin in ({hubs}) group by all
        )
        select year, origin as airport,
               count(*) filter (where window_departures >= {weekly_min}) as windowWeeklyDestinations
        from legs group by all order by year, airport
        """,
    )


def ne_monthly(con: duckdb.DuckDBPyConnection) -> list[dict[str, Any]]:
    return _rows(
        con,
        """
        select year, month, cast(sum(passengers) as bigint) as passengers
        from stages where origin_region = 'NORDESTE' or destination_region = 'NORDESTE'
        group by all order by year, month
        """,
    )


def airline_concentration(con: duckdb.DuckDBPyConnection) -> list[dict[str, Any]]:
    return _rows(
        con,
        """
        with s as (select year, airline, sum(passengers) as p from stages group by all having sum(passengers) > 0),
        r as (select *, row_number() over (partition by year order by p desc) as rk,
                     sum(p) over (partition by year) as total from s)
        select year,
               count(*) as airlines,
               round(sum(p) filter (where rk <= 3) / max(total), 4) as top3Share,
               list(struct_pack(airline := airline, share := round(p / total, 4)) order by rk)
                   filter (where rk <= 3) as top,
               round(sum(power(100 * p / total, 2)), 1) as hhi
        from r group by year order by year
        """,
    )


def map_routes(con: duckdb.DuckDBPyConnection, registered: set[str]) -> list[dict[str, Any]]:
    """Largest undirected routes per year whose two endpoints are in the public register."""
    con.execute("create or replace temp table registered(icao varchar)")
    con.executemany("insert into registered values (?)", [(icao,) for icao in sorted(registered)])
    return _rows(
        con,
        f"""
        with pairs as (
            select year, least(origin, destination) as a, greatest(origin, destination) as b,
                   sum(passengers) as passengers, sum(departures) as departures,
                   sum(rpk) as rpk, sum(ask) as ask, sum(distance_km) as distance_km
            from stages group by all
        )
        select year, a, b,
               cast(passengers as bigint) as passengers,
               cast(departures as bigint) as departures,
               case when rpk <= ask then round(100 * rpk / ask, 1) end as loadFactor,
               round(100 * rpk / ask, 1) as sourceLoadFactor,
               round(distance_km / nullif(departures, 0), 1) as stageKm
        from pairs
        where a in (select icao from registered) and b in (select icao from registered)
              and ask > 0 and departures > 0
        qualify row_number() over (partition by year order by passengers desc, a, b) <= {MAP_ROUTES_PER_YEAR}
        order by year, passengers desc, a, b
        """,
    )


def check_against_routes(
    national_rows: list[dict[str, Any]], routes_dir: Path
) -> list[dict[str, Any]]:
    """National passengers must equal the per-year route exports when those exist."""
    report = []
    for row in national_rows:
        path = routes_dir / f"{row['year']}.json"
        if not path.exists():
            continue
        route_total = sum(
            record["passengers"] for record in json.loads(path.read_text(encoding="utf-8"))
        )
        match = route_total == row["passengers"]
        report.append(
            {
                "year": row["year"],
                "national": row["passengers"],
                "routes": route_total,
                "match": match,
            }
        )
    mismatches = [line for line in report if not line["match"]]
    if mismatches:
        raise SystemExit(
            f"Dashboard totals diverge from routes/*.json; refusing to write: {mismatches}"
        )
    return report


def write_dataset(out_dir: Path, name: str, rows: list[dict[str, Any]]) -> dict[str, Any]:
    if not rows:
        raise SystemExit(f"Dataset {name} is empty; refusing to write.")
    json_path = out_dir / f"{name}.json"
    json_path.write_text(
        json.dumps(rows, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    years = sorted({row["year"] for row in rows if "year" in row})
    return {
        "id": name,
        "json": f"dashboard/{name}.json",
        "rows": len(rows),
        "columns": list(rows[0].keys()),
        "years": [years[0], years[-1]] if years else None,
        "jsonBytes": json_path.stat().st_size,
    }


def export_source_base(
    con: duckdb.DuckDBPyConnection, stats_path: Path, out_dir: Path
) -> dict[str, Any]:
    """Zip the unaggregated source rows behind every view (domestic scheduled, all columns).

    Values and column names stay exactly as ANAC publishes them (semicolon separator,
    decimal comma). Rows are sorted and the zip entry has a fixed timestamp, so the same
    source always produces the same bytes.
    """
    updated_line = stats_path.open(encoding="utf-8-sig").readline().strip()
    download_dir = out_dir / "download"
    download_dir.mkdir(parents=True, exist_ok=True)
    csv_name = f"anac-domestico-regular-{DOWNLOAD_YEARS}.csv"
    zip_path = download_dir / f"anac-domestico-regular-{DOWNLOAD_YEARS}.zip"
    with tempfile.TemporaryDirectory() as tmp:
        tmp_csv = Path(tmp) / csv_name
        con.execute(
            f"""
            copy (
                select * from stats_raw
                where NATUREZA = 'DOMÉSTICA' and GRUPO_DE_VOO = 'REGULAR'
                order by all
            ) to '{tmp_csv}' (header, delimiter ';')
            """
        )
        rows = con.execute(
            "select count(*) from stats_raw where NATUREZA = 'DOMÉSTICA' and GRUPO_DE_VOO = 'REGULAR'"
        ).fetchone()[0]
        columns = [
            column[0] for column in con.execute("select * from stats_raw limit 0").description
        ]
        info = zipfile.ZipInfo(csv_name, date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        with (
            zipfile.ZipFile(zip_path, "w") as archive,
            archive.open(info, "w") as target,
            tmp_csv.open("rb") as source,
        ):
            target.write("\ufeff".encode())  # BOM so spreadsheets read accents as UTF-8
            shutil.copyfileobj(source, target)
        csv_bytes = tmp_csv.stat().st_size
    return {
        "path": f"download/{zip_path.name}",
        "file": csv_name,
        "rows": int(rows),
        "columns": columns,
        "csvBytes": csv_bytes,
        "zipBytes": zip_path.stat().st_size,
        "filters": {"NATUREZA": "DOMÉSTICA", "GRUPO_DE_VOO": "REGULAR"},
        "format": "CSV, semicolon separator, decimal comma, UTF-8, original ANAC column names",
        "sourceUpdated": updated_line,
        "sourcePage": ANAC_STATISTICS_PAGE,
    }


def copy_geography(data_dir: Path, out_dir: Path) -> dict[str, Any] | None:
    """Copy the IBGE state boundaries (TopoJSON) next to the dashboard after a shape check."""
    source = data_dir / "ibge" / "brazil-states.topojson"
    if not source.exists():
        return None
    topology = json.loads(source.read_text(encoding="utf-8"))
    objects = topology.get("objects", {}) if topology.get("type") == "Topology" else {}
    if len(objects) != 1:
        raise SystemExit(f"Unexpected IBGE TopoJSON in {source}: expected one object.")
    ((name, layer),) = objects.items()
    features = len(layer.get("geometries", []))
    if features != 27:
        raise SystemExit(f"IBGE TopoJSON has {features} states; expected 27.")
    target_dir = out_dir / "geography"
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / "brazil-states.topojson"
    target.write_text(json.dumps(topology, separators=(",", ":")), encoding="utf-8")
    return {"path": "geography/brazil-states.topojson", "object": name, "features": features}


def build_dashboard(
    data_dir: Path,
    out_dir: Path,
    stats_name: str = "Dados_Estatisticos.csv",
    aerodromes_name: str = "AerodromosPublicos.csv",
) -> dict[str, Any]:
    stats_path = data_dir / stats_name
    aerodromes_path = data_dir / aerodromes_name
    for path in (stats_path, aerodromes_path):
        if not path.exists():
            raise SystemExit(
                f"Missing source file: {path}. Run pipeline/download_all_data.py first."
            )
    con = duckdb.connect()
    load_stages(stats_path, con)
    latest, months = comparison_window(con)
    window = ", ".join(str(month) for month in months)
    weekly_min = math.ceil(WEEKLY_DEPARTURES_PER_YEAR * len(months) / 12)
    airports, _ = read_aerodromes(aerodromes_path)

    datasets = {
        "national": national(con, window, weekly_min),
        "ne-destinations": ne_destinations(con),
        "ne-airport-years": ne_airport_years(con, window),
        "hub-destinations": hub_destinations(con, window, weekly_min),
        "ne-monthly": ne_monthly(con),
        "airline-concentration": airline_concentration(con),
        "map-routes": map_routes(con, set(airports)),
    }
    routes_check = check_against_routes(datasets["national"], out_dir / "routes")
    # RPK above ASK is a source inconsistency: keep the route, drop the impossible ratio.
    load_factor_issues = [
        {
            key: row[key]
            for key in ("year", "a", "b", "passengers", "departures", "sourceLoadFactor")
        }
        for row in datasets["map-routes"]
        if row["loadFactor"] is None
    ]
    for row in datasets["map-routes"]:
        del row["sourceLoadFactor"]

    dashboard_dir = out_dir / "dashboard"
    dashboard_dir.mkdir(parents=True, exist_ok=True)
    entries = [write_dataset(dashboard_dir, name, rows) for name, rows in datasets.items()]
    geography = copy_geography(data_dir, out_dir)
    source_base = export_source_base(con, stats_path, out_dir)

    index = {
        "schemaVersion": 1,
        "generatedBy": "pipeline/export_dashboard.py",
        "generatedAt": date.today().isoformat(),
        "source": "ANAC Dados Estatisticos do Transporte Aereo; ANAC Aerodromos Publicos",
        "filters": {"NATUREZA": "DOMÉSTICA", "GRUPO_DE_VOO": "REGULAR"},
        "window": {"latestYear": latest, "months": months, "weeklyMinDepartures": weekly_min},
        "definitions": {
            "passengers": "Paying + free passengers summed per stage (flight leg), not itineraries",
            "window": "Months covered by the latest source year, applied to every year",
            "weeklyRoutes": "Undirected airport pairs with at least weeklyMinDepartures in the window",
            "weeklyDestinations": "Directional destinations with at least weeklyMinDepartures in the window",
            "loadFactor": "100 * RPK / ASK; null when the source reports RPK above ASK",
            "stageKm": "Flown distance / departures",
            "top3Share": "Passenger share of the three largest airlines of each year",
            "top": "The three largest airlines of each year (ANAC code and passenger share)",
            "hhi": "Herfindahl-Hirschman index over airline passenger shares (0-10000)",
            "mapRoutes": f"Top {MAP_ROUTES_PER_YEAR} undirected routes per year with both endpoints in the public register",
        },
        "routesCheck": routes_check,
        "sourceIssues": {"loadFactorAboveCapacity": load_factor_issues},
        "datasets": entries,
        "geography": geography,
        "download": source_base,
    }
    (dashboard_dir / "index.json").write_text(
        json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return {
        "window": index["window"],
        "datasets": {entry["id"]: entry["rows"] for entry in entries},
        "routesChecked": len(routes_check),
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Export dashboard aggregates per the data contract"
    )
    parser.add_argument("--data-dir", type=Path, default=Path("data/raw"))
    parser.add_argument("--out-dir", type=Path, default=Path("public/data"))
    args = parser.parse_args()
    print(json.dumps(build_dashboard(args.data_dir, args.out_dir), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
