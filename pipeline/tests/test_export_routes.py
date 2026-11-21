"""Tests for pipeline/export_routes.py using tiny synthetic sources."""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

import duckdb
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from export_routes import build_exports

STATS_HEADER = (
    "EMPRESA_SIGLA;ANO;MES;AEROPORTO_DE_ORIGEM_SIGLA;AEROPORTO_DE_ORIGEM_UF;"
    "AEROPORTO_DE_DESTINO_SIGLA;NATUREZA;GRUPO_DE_VOO;PASSAGEIROS_PAGOS;"
    "PASSAGEIROS_GRATIS;DECOLAGENS"
)

AERODROMES_HEADER = "Código OACI;CIAD;Nome;Município;UF;LATGEOPOINT;LONGEOPOINT;Situação"


def write_sources(tmp_path: Path) -> tuple[Path, Path, Path]:
    """Create a synthetic statistics CSV, aerodrome register and reconciliation parquet."""
    title = "Atualizado em: 2026-11-21"
    stats_rows = [
        # Domestic regular: 2025 complete (12 months), 2026 partial (months 1-2),
        # plus noise rows that must stay out.
        *(f"AAA;2025;{month};SBFZ;CE;SBGR;DOMÉSTICA;REGULAR;{month};0;2" for month in range(1, 13)),
        ("AAA;2026;1;SBFZ;CE;SBGR;DOMÉSTICA;REGULAR;10;2;4"),
        ("AAA;2026;2;SBFZ;CE;SBGR;DOMÉSTICA;REGULAR;5;0;1"),
        ("BBB;2026;1;SBGR;SP;SBFZ;DOMÉSTICA;REGULAR;7;1;2"),
        ("BBB;2026;1;SBFZ;CE;SBGR;DOMÉSTICA;REGULAR;;0;1"),  # empty paying column
        # Noise: international, non-regular, self-referential, endpoint outside register.
        ("CCC;2026;1;SBGR;SP;KMIA;INTERNACIONAL;REGULAR;99;0;9"),
        ("CCC;2026;1;SBFZ;CE;SBGR;DOMÉSTICA;NÃO REGULAR;99;0;9"),
        ("CCC;2026;1;SBFZ;CE;SBFZ;DOMÉSTICA;REGULAR;50;0;5"),
        ("CCC;2026;1;SBFZ;CE;SBA1;DOMÉSTICA;REGULAR;30;0;3"),
    ]
    stats_path = tmp_path / "Dados_Estatisticos.csv"
    stats_path.write_text("\n".join([title, STATS_HEADER, *stats_rows]) + "\n", encoding="utf-8")

    aero_rows = [
        ("SBRB;AC0001;Plácido de Castro;RIO BRANCO;Acre;-9.8683333;-67.898056;Cadastrado"),
        ("SBFZ;CE0001;Pinto Martins;;Ceará;-3.776;-38.532;Cadastrado"),
        ("SBGR;SP0001;Guarulhos;;São Paulo;-23.435;-46.473;Interditado"),
        ("SBXX;ZZ0001;Sem estado;-;-;-40.0;-50.0;Cadastrado"),  # no UF -> must be skipped
        ("BAD;ZZ0002;Código inválido;;Acre;0.0;0.0;Cadastrado"),  # bad ICAO -> skipped
    ]
    aerodromes_path = tmp_path / "AerodromosPublicos.csv"
    aerodromes_path.write_text(
        "\n".join([title, AERODROMES_HEADER, *aero_rows]) + "\n", encoding="latin-1"
    )

    parquet_path = tmp_path / "estatisticos.parquet"
    con = duckdb.connect()
    con.execute(
        f"""
        copy (
            select * from read_csv('{stats_path}', skip=1, delim=';', all_varchar=true)
        ) to '{parquet_path}' (format parquet)
        """
    )
    con.close()
    return stats_path, aerodromes_path, parquet_path


def test_build_exports_full_pipeline(tmp_path: Path) -> None:
    _, _, parquet_path = write_sources(tmp_path)
    out_dir = tmp_path / "public" / "data"
    summary = build_exports(tmp_path, out_dir, parquet_path)

    assert summary["completeYears"] == [2025]  # 2025 covers all months; 2026 has 1-2 only
    assert summary["partialYears"] == {2026: [1, 2]}
    assert summary["airports"] == 3  # SBFZ, SBGR and SBRB from the register
    assert summary["unregisteredEndpoints"] == 1  # SBA1

    routes_2025 = json.loads((out_dir / "routes" / "2025.json").read_text(encoding="utf-8"))
    assert routes_2025 == [
        {"year": 2025, "origin": "SBFZ", "destination": "SBGR", "passengers": 78, "departures": 24},
    ]

    routes = json.loads((out_dir / "routes" / "2026.json").read_text(encoding="utf-8"))
    # International, non-regular and self-referential rows are excluded; the empty
    # paying cell counts as zero; SBA1 (absent from the register) keeps its record.
    routes_2026 = [
        {"year": 2026, "origin": "SBFZ", "destination": "SBA1", "passengers": 30, "departures": 3},
        {"year": 2026, "origin": "SBFZ", "destination": "SBGR", "passengers": 17, "departures": 6},
        {"year": 2026, "origin": "SBGR", "destination": "SBFZ", "passengers": 8, "departures": 2},
    ]
    assert routes == routes_2026

    airports = json.loads((out_dir / "airports.json").read_text(encoding="utf-8"))
    assert airports == [
        {
            "icao": "SBFZ",
            "name": "Pinto Martins",
            "state": "CE",
            "latitude": -3.776,
            "longitude": -38.532,
        },
        {
            "icao": "SBGR",
            "name": "Guarulhos",
            "state": "SP",
            "latitude": -23.435,
            "longitude": -46.473,
        },
        {
            "icao": "SBRB",
            "name": "Plácido de Castro",
            "state": "AC",
            "latitude": -9.8683333,
            "longitude": -67.898056,
        },
    ]

    manifest = json.loads((out_dir / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["schemaVersion"] == 1
    assert manifest["status"] == "verified"
    assert manifest["availableYears"] == [2025]

    audit = json.loads((out_dir / "metrics-audit.json").read_text(encoding="utf-8"))
    assert all(item["match"] for item in audit["reconciliation"])
    assert audit["unregisteredEndpoints"]["count"] == 1
    assert audit["unregisteredEndpoints"]["endpoints"][0]["icao"] == "SBA1"
    assert audit["registerAudit"]["skippedNoState"] == 1
    assert audit["registerAudit"]["skippedBadIcao"] == 1

    from validate_exports import validate_airports, validate_manifest, validate_routes

    validate_manifest(manifest)
    validate_airports(airports)
    validate_routes(routes, 2026)


def test_build_exports_refuses_without_parquet(tmp_path: Path) -> None:
    write_sources(tmp_path)
    out_dir = tmp_path / "public" / "data"
    with pytest.raises(SystemExit, match="Missing reconciliation parquet"):
        build_exports(tmp_path, out_dir, tmp_path / "missing.parquet")


def test_build_exports_refuses_on_reconciliation_mismatch(tmp_path: Path) -> None:
    stats_path, _, _ = write_sources(tmp_path)
    out_dir = tmp_path / "public" / "data"

    divergent = tmp_path / "divergent.parquet"
    con = duckdb.connect()
    con.execute(
        f"""
        copy (
            select * replace (try_cast(PASSAGEIROS_PAGOS as bigint) + 10 as PASSAGEIROS_PAGOS)
            from read_csv('{stats_path}', skip=1, delim=';', all_varchar=true)
        ) to '{divergent}' (format parquet)
        """
    )
    con.close()
    with pytest.raises(SystemExit, match="Reconciliation failed"):
        build_exports(tmp_path, out_dir, divergent)
    assert not (out_dir / "manifest.json").exists()


def test_synthetic_csv_matches_contract_shape(tmp_path: Path) -> None:
    """Guard: the synthetic sources keep the real files' shape (title line, latin-1 register)."""
    stats_path, aerodromes_path, _ = write_sources(tmp_path)
    stats_lines = stats_path.read_text(encoding="utf-8").splitlines()
    assert "Atualizado em" in stats_lines[0]
    assert STATS_HEADER in stats_lines[1]
    aerodromes_lines = aerodromes_path.read_text(encoding="latin-1").splitlines()
    assert csv.reader(aerodromes_lines[1:2], delimiter=";").__next__()[0] == "Código OACI"
