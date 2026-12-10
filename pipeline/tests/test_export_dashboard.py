"""Tests for pipeline/export_dashboard.py using tiny synthetic sources."""

from __future__ import annotations

import json
import sys
import zipfile
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from export_dashboard import build_dashboard

STATS_HEADER = (
    "EMPRESA_SIGLA;ANO;MES;AEROPORTO_DE_ORIGEM_SIGLA;AEROPORTO_DE_ORIGEM_REGIAO;"
    "AEROPORTO_DE_DESTINO_SIGLA;AEROPORTO_DE_DESTINO_REGIAO;NATUREZA;GRUPO_DE_VOO;"
    "PASSAGEIROS_PAGOS;PASSAGEIROS_GRATIS;DECOLAGENS;ASSENTOS;ASK;RPK;DISTANCIA_VOADA_KM"
)
AERODROMES_HEADER = "Código OACI;CIAD;Nome;Município;UF;LATGEOPOINT;LONGEOPOINT;Situação"
TITLE = "Atualizado em: 2026-11-21"


def stage(
    airline, year, month, origin, o_reg, dest, d_reg, pax, dep, nature="DOMÉSTICA", group="REGULAR"
):
    # seats = 100 per departure, ASK = 100 * dep * 1000 km, RPK = pax * 1000 km
    return (
        f"{airline};{year};{month};{origin};{o_reg};{dest};{d_reg};{nature};{group};"
        f"{pax};0;{dep};{100 * dep};{100 * dep * 1000};{pax * 1000};{1000 * dep}"
    )


def write_sources(tmp_path: Path) -> Path:
    rows = []
    # 2025: complete year. SBFZ -> SBGR gets 4 departures per month (48 per year, 12 in Jan-Mar).
    for month in range(1, 13):
        rows.append(stage("AAA", 2025, month, "SBFZ", "NORDESTE", "SBGR", "SUDESTE", 50, 4))
    rows.append(stage("BBB", 2025, 1, "SBRF", "NORDESTE", "SBFZ", "NORDESTE", 30, 1))
    rows.append(stage("CCC", 2025, 2, "SBGR", "SUDESTE", "SBRF", "NORDESTE", 20, 1))
    # Flies only outside the Jan-Mar window: window fields must be 0, never null.
    rows.append(stage("DDD", 2025, 11, "SBSV", "NORDESTE", "SBGR", "SUDESTE", 40, 1))
    # 2026: partial (Jan-Mar) -> comparison window is months 1-3, weekly minimum ceil(52*3/12)=13.
    for month in (1, 2, 3):
        rows.append(stage("AAA", 2026, month, "SBFZ", "NORDESTE", "SBGR", "SUDESTE", 60, 5))
    rows.append(stage("AAA", 2026, 1, "SBGR", "SUDESTE", "SBFZ", "NORDESTE", 10, 1))
    # Noise that every dataset must ignore.
    rows.append(
        stage("ZZZ", 2026, 1, "SBFZ", "NORDESTE", "KMIA", "", 99, 9, nature="INTERNACIONAL")
    )
    rows.append(
        stage("ZZZ", 2026, 1, "SBFZ", "NORDESTE", "SBGR", "SUDESTE", 99, 9, group="NÃO REGULAR")
    )
    rows.append(stage("ZZZ", 2026, 1, "SBFZ", "NORDESTE", "SBFZ", "NORDESTE", 99, 9))
    (tmp_path / "Dados_Estatisticos.csv").write_text(
        "\n".join([TITLE, STATS_HEADER, *rows]) + "\n", encoding="utf-8"
    )
    aerodromes = [
        "SBFZ;CE0001;Pinto Martins;;Ceará;-3.776;-38.532;Cadastrado",
        "SBGR;SP0001;Guarulhos;;São Paulo;-23.435;-46.473;Cadastrado",
        # SBRF deliberately missing: its routes stay in totals but not in map-routes.
    ]
    (tmp_path / "AerodromosPublicos.csv").write_text(
        "\n".join([TITLE, AERODROMES_HEADER, *aerodromes]) + "\n", encoding="latin-1"
    )
    return tmp_path


def load(out_dir: Path, name: str) -> list[dict]:
    return json.loads((out_dir / "dashboard" / f"{name}.json").read_text(encoding="utf-8"))


@pytest.fixture()
def exported(tmp_path: Path) -> Path:
    data_dir = write_sources(tmp_path)
    out_dir = tmp_path / "public" / "data"
    build_dashboard(data_dir, out_dir)
    return out_dir


def test_window_follows_latest_year(exported: Path) -> None:
    index = json.loads((exported / "dashboard" / "index.json").read_text(encoding="utf-8"))
    assert index["window"] == {"latestYear": 2026, "months": [1, 2, 3], "weeklyMinDepartures": 13}


def test_national_totals_and_window(exported: Path) -> None:
    by_year = {row["year"]: row for row in load(exported, "national")}
    assert by_year[2025]["passengers"] == 12 * 50 + 30 + 20 + 40
    assert by_year[2025]["windowPassengers"] == 3 * 50 + 30 + 20  # Jan-Mar only
    assert by_year[2026]["passengers"] == 3 * 60 + 10  # noise rows excluded
    assert by_year[2025]["seatsPerDeparture"] == 100.0
    assert by_year[2025]["stageKm"] == 1000.0
    # FZ-GR pair: 2025 has 12 window departures (< 13), 2026 has 15 + 1 = 16 (>= 13).
    assert by_year[2025]["windowWeeklyRoutes"] == 0
    assert by_year[2026]["windowWeeklyRoutes"] == 1


def test_northeast_destinations_and_airports(exported: Path) -> None:
    dest = {
        (r["year"], r["destinationRegion"]): r["passengers"]
        for r in load(exported, "ne-destinations")
    }
    assert dest[(2025, "SUDESTE")] == 600 + 40
    assert dest[(2025, "NORDESTE")] == 30
    airports = {(r["year"], r["airport"]): r for r in load(exported, "ne-airport-years")}
    assert airports[(2025, "SBFZ")]["passengers"] == 600
    assert airports[(2025, "SBFZ")]["windowPassengers"] == 150
    assert (2025, "SBGR") not in airports  # origin outside the Northeast
    assert airports[(2025, "SBSV")]["windowPassengers"] == 0


def test_hub_destinations_use_weekly_threshold(exported: Path) -> None:
    hubs = {
        (r["year"], r["airport"]): r["windowWeeklyDestinations"]
        for r in load(exported, "hub-destinations")
    }
    assert hubs[(2025, "SBFZ")] == 0
    assert hubs[(2026, "SBFZ")] == 1


def test_monthly_includes_both_directions(exported: Path) -> None:
    monthly = {(r["year"], r["month"]): r["passengers"] for r in load(exported, "ne-monthly")}
    assert monthly[(2026, 1)] == 60 + 10
    assert monthly[(2025, 2)] == 50 + 20


def test_airline_concentration(exported: Path) -> None:
    by_year = {row["year"]: row for row in load(exported, "airline-concentration")}
    assert by_year[2025]["airlines"] == 4
    assert by_year[2025]["top3Share"] == round((600 + 40 + 30) / 690, 4)
    assert by_year[2026]["airlines"] == 1
    assert [row["share"] for row in by_year[2025]["top"]] == [
        round(share / 690, 4) for share in (600, 40, 30)
    ]
    assert by_year[2026]["hhi"] == 10000.0


def test_map_routes_need_registered_endpoints(exported: Path) -> None:
    routes = load(exported, "map-routes")
    assert {(r["a"], r["b"]) for r in routes} == {("SBFZ", "SBGR")}
    route_2026 = next(r for r in routes if r["year"] == 2026)
    assert route_2026["passengers"] == 190
    assert route_2026["departures"] == 16
    assert route_2026["stageKm"] == 1000.0


def test_index_lists_json_datasets_only(exported: Path) -> None:
    index = json.loads((exported / "dashboard" / "index.json").read_text(encoding="utf-8"))
    assert [entry["id"] for entry in index["datasets"]] == [
        "national",
        "ne-destinations",
        "ne-airport-years",
        "hub-destinations",
        "ne-monthly",
        "airline-concentration",
        "map-routes",
    ]
    assert not list((exported / "dashboard").glob("*.csv"))


def test_source_base_zip_keeps_raw_rows(exported: Path) -> None:
    index = json.loads((exported / "dashboard" / "index.json").read_text(encoding="utf-8"))
    download = index["download"]
    assert download["path"] == "download/anac-domestico-regular-2000-2026.zip"
    assert download["sourceUpdated"] == TITLE
    with zipfile.ZipFile(exported / download["path"]) as archive:
        (entry,) = archive.infolist()
        assert entry.date_time == (2026, 1, 1, 0, 0, 0)
        text = archive.read(entry).decode("utf-8-sig")
    lines = text.strip().splitlines()
    assert lines[0].split(";") == STATS_HEADER.split(";")
    body = lines[1:]
    assert len(body) == download["rows"] == 12 + 2 + 1 + 3 + 1 + 1  # domestic scheduled only
    assert not any("INTERNACIONAL" in line or "NÃO REGULAR" in line for line in body)


def test_source_base_zip_is_reproducible(tmp_path: Path) -> None:
    data_dir = write_sources(tmp_path)
    out_dir = tmp_path / "public" / "data"
    build_dashboard(data_dir, out_dir)
    first = (out_dir / "download" / "anac-domestico-regular-2000-2026.zip").read_bytes()
    build_dashboard(data_dir, out_dir)
    assert (out_dir / "download" / "anac-domestico-regular-2000-2026.zip").read_bytes() == first


def test_refuses_when_routes_disagree(tmp_path: Path) -> None:
    data_dir = write_sources(tmp_path)
    out_dir = tmp_path / "public" / "data"
    routes_dir = out_dir / "routes"
    routes_dir.mkdir(parents=True)
    (routes_dir / "2025.json").write_text(
        json.dumps(
            [
                {
                    "year": 2025,
                    "origin": "SBFZ",
                    "destination": "SBGR",
                    "passengers": 1,
                    "departures": 1,
                }
            ]
        ),
        encoding="utf-8",
    )
    with pytest.raises(SystemExit, match="diverge"):
        build_dashboard(data_dir, out_dir)
    assert not (out_dir / "dashboard").exists()


def test_missing_source(tmp_path: Path) -> None:
    with pytest.raises(SystemExit, match="Missing source file"):
        build_dashboard(tmp_path, tmp_path / "out")


def test_load_factor_above_capacity_is_nulled_and_reported(tmp_path: Path) -> None:
    write_sources(tmp_path)
    impossible = (
        "EEE;2025;5;SBFZ;NORDESTE;SBGR;SUDESTE;DOMÉSTICA;REGULAR;10;0;1;100;1000;99999999;1000"
    )
    stats = tmp_path / "Dados_Estatisticos.csv"
    stats.write_text(stats.read_text(encoding="utf-8") + impossible + "\n", encoding="utf-8")
    out_dir = tmp_path / "public" / "data"
    build_dashboard(tmp_path, out_dir)
    route_2025 = next(r for r in load(out_dir, "map-routes") if r["year"] == 2025)
    assert route_2025["loadFactor"] is None
    assert "sourceLoadFactor" not in route_2025
    index = json.loads((out_dir / "dashboard" / "index.json").read_text(encoding="utf-8"))
    issues = index["sourceIssues"]["loadFactorAboveCapacity"]
    assert [(i["year"], i["a"], i["b"]) for i in issues] == [(2025, "SBFZ", "SBGR")]


def test_geography_is_copied_and_checked(tmp_path: Path) -> None:
    write_sources(tmp_path)
    ibge = tmp_path / "ibge"
    ibge.mkdir()
    states = [
        {"type": "Polygon", "arcs": [[0]], "properties": {"codarea": str(i)}} for i in range(27)
    ]
    topology = {
        "type": "Topology",
        "objects": {"BRUF": {"type": "GeometryCollection", "geometries": states}},
        "arcs": [[[0, 0], [1, 1]]],
    }
    (ibge / "brazil-states.topojson").write_text(json.dumps(topology), encoding="utf-8")
    out_dir = tmp_path / "public" / "data"
    build_dashboard(tmp_path, out_dir)
    index = json.loads((out_dir / "dashboard" / "index.json").read_text(encoding="utf-8"))
    assert index["geography"] == {
        "path": "geography/brazil-states.topojson",
        "object": "BRUF",
        "features": 27,
    }
    assert (out_dir / "geography" / "brazil-states.topojson").exists()

    topology["objects"]["BRUF"]["geometries"] = states[:5]
    (ibge / "brazil-states.topojson").write_text(json.dumps(topology), encoding="utf-8")
    with pytest.raises(SystemExit, match="27"):
        build_dashboard(tmp_path, out_dir)
