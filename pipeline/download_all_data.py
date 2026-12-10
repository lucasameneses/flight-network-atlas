#!/usr/bin/env python3
"""Reliable, reproducible downloader for Flight Network Atlas source datasets.

Uses the Python standard library plus tqdm for progress reporting.
Run from the repository root. Install tqdm with `python3 -m pip install tqdm`.
Originals are written to data/raw/ and NEVER to public/data/.
Use --help for options, --dry-run to plan, and --verify to audit local files.
"""
from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import http.client
import json
import os
import random
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request
import zlib
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any

VRA_BASE = "https://siros.anac.gov.br/siros/registros/diversos/vra"
STATISTICS_URL = (
    "https://sistemas.anac.gov.br/dadosabertos/"
    "Voos%20e%20opera%C3%A7%C3%B5es%20a%C3%A9reas/"
    "Dados%20Estat%C3%ADsticos%20do%20Transporte%20A%C3%A9reo/Dados_Estatisticos.csv"
)
AERODROMES_URL = (
    "https://sistemas.anac.gov.br/dadosabertos/Aerodromos/"
    "Aer%C3%B3dromos%20P%C3%BAblicos/Lista%20de%20aer%C3%B3dromos%20p%C3%BAblicos/"
    "AerodromosPublicos.csv"
)
IBGE_URL = (
    "https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR"
    "?formato=application%2Fjson&intrarregiao=UF&qualidade=minima"
)
HEADERS = {
    "User-Agent": "FlightNetworkAtlas/2.3 (academic data collection; public sources)",
    "Accept": "text/csv,application/json,text/plain,application/octet-stream,*/*",
    "Accept-Encoding": "identity",  # Byte ranges refer to the downloaded representation.
}

# Recorded sizes of the VRA source files at the snapshot checked on 2026-11-01.
# The agency may revise them. Use --ignore-expected-sizes only after reviewing discrepancies.
VRA_SIZES = {2019: [27967420,
        24225151,
        25320405,
        23505432,
        23050966,
        22547814,
        26088621,
        24224712,
        24650412,
        25177451,
        24229737,
        26474851],
 2020: [27455960, 24326067, 19232759, 2113562, 2643533, 3578139, 5632871, 7057047, 8737728, 11539155, 12858480, 15386896],
 2021: [18281868,
        13667479,
        12444242,
        8455519,
        10464126,
        11928409,
        16716773,
        15837098,
        17466130,
        17231843,
        19513413,
        22010312],
 2022: [21825275,
        17710932,
        20558087,
        19715781,
        21517324,
        20426579,
        23534882,
        22571450,
        22000762,
        23151694,
        23125796,
        25048869],
 2023: [26047812,
        22123951,
        24672074,
        23225281,
        24589390,
        23873524,
        26194402,
        25677946,
        24303622,
        24920156,
        23702879,
        25191990],
 2024: [26363353,
        23447891,
        24822098,
        24576020,
        24042947,
        23799108,
        26920113,
        26160469,
        25039297,
        25832013,
        24588780,
        26444316],
 2025: [27714618,
        24489583,
        25553949,
        24987827,
        29629469,
        25194819,
        27385299,
        26424608,
        25640672,
        26306746,
        25357520,
        27595843],
 2026: [28732725, 24913352, 27258958, 25103646, 25684082, 25333963, 28032312, 27584631, 26852078]}


@dataclass(frozen=True)
class Dataset:
    kind: str
    url: str
    path: str
    size: int | None = None


class ValidationError(ValueError):
    """Downloaded content is not a valid dataset of the expected kind."""


class PermanentDownloadError(RuntimeError):
    """A retry is unlikely to fix this download failure."""


def utc_now() -> str:
    return datetime.now(UTC).isoformat()


def atomic_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".new")
    with tmp.open("w", encoding="utf-8") as fp:
        json.dump(payload, fp, ensure_ascii=False, indent=2)
        fp.write("\n")
    os.replace(tmp, path)


def read_json(path: Path) -> dict[str, Any] | None:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
        return payload if isinstance(payload, dict) else None
    except (OSError, UnicodeDecodeError, ValueError):
        return None


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fp:
        for block in iter(lambda: fp.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def normalized(column: str) -> str:
    text = unicodedata.normalize("NFKD", column)
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]", "", text.casefold())


def has_words(columns: set[str], *words: str) -> bool:
    return any(all(word in col for word in words) for col in columns)


def schema_check(fields: list[str], kind: str) -> None:
    names = {normalized(name) for name in fields}
    if len(names) != len(fields):
        raise ValidationError("CSV header contains duplicate column names")
    if kind == "vra":
        checks = {
            "origin airport": any(has_words(names, code, "origem") for code in ("aeroporto", "aerodromo")),
            "destination airport": any(has_words(names, code, "destino") for code in ("aeroporto", "aerodromo")),
            "scheduled departure": has_words(names, "partida", "prevista"),
            "flight status": has_words(names, "situacao", "voo"),
        }
    elif kind == "statistics":
        checks = {
            "year": "ano" in names,
            "month": "mes" in names or "ms" in names,
            "origin airport": has_words(names, "aeroporto", "origem"),
            "destination airport": has_words(names, "aeroporto", "destino"),
            "passengers": has_words(names, "passageiros", "pagos"),
        }
    elif kind == "aerodromes":
        checks = {
            "ICAO code": has_words(names, "codigo", "oaci") or "icao" in names,
            "airport name": "nome" in names,
            "latitude": has_words(names, "latitude") or "latgeopoint" in names,
            "longitude": has_words(names, "longitude") or "longeopoint" in names,
        }
    else:
        raise ValidationError(f"Unknown CSV dataset kind: {kind}")
    missing = [k for k, ok in checks.items() if not ok]
    if missing:
        raise ValidationError(f"CSV {kind}: missing expected fields: {', '.join(missing)}. Found: {fields[:14]}")


def validate_csv(path: Path, kind: str) -> dict[str, Any]:
    """Stream the full CSV; detect bad headers, malformed rows and truncated records."""
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            with path.open("r", encoding=encoding, newline="") as stream:
                reader = csv.reader(stream, delimiter=";", quotechar='"', strict=False)
                # ANAC may prefix some datasets with "Atualizado em: YYYY-MM-DD"
                # before the actual semicolon-separated header. Preserve the raw
                # file and ignore only this well-known, harmless metadata line.
                header_line = 0
                header = None
                for header_line in range(1, 6):
                    candidate = next(reader, None)
                    if candidate is None:
                        break
                    if not candidate or (len(candidate) == 1 and not candidate[0].strip()):
                        continue
                    if len(candidate) == 1 and re.match(r"^\s*Atualizado\s+em\s*:", candidate[0], re.IGNORECASE):
                        continue
                    header = candidate
                    break
                if not header or len(header) < 4:
                    raise ValidationError(f"CSV {kind}: missing/too short header")
                schema_check(header, kind)
                count = 0
                years: set[int] = set()
                year_index = next((i for i, name in enumerate(header) if normalized(name) == "ano"), None) if kind == "statistics" else None
                for line_num, row in enumerate(reader, header_line + 1):
                    if not row or (len(row) == 1 and not row[0].strip()):
                        continue
                    if len(row) != len(header):
                        raise ValidationError(
                            f"CSV {kind}: line {line_num} has {len(row)} fields, expected {len(header)}"
                        )
                    if year_index is not None:
                        try:
                            years.add(int(row[year_index]))
                        except ValueError as exc:
                            raise ValidationError(f"Statistics: invalid year on line {line_num}: {row[year_index]!r}") from exc
                    count += 1
                if count == 0:
                    raise ValidationError(f"CSV {kind}: no data records")
                if kind == "statistics":
                    missing_years = sorted(set(range(2000, 2027)) - years)
                    if missing_years:
                        raise ValidationError(f"Statistics: missing years in 2000–2026 coverage: {missing_years}")
                return {"encoding": encoding, "rows": count, "columns": len(header),
                        "headerLine": header_line,
                        **({"years": [min(years), max(years)]} if years else {})}
        except UnicodeDecodeError:
            if encoding == "cp1252":
                raise ValidationError(f"CSV {kind}: unsupported character encoding")
    raise ValidationError(f"CSV {kind}: no usable encoding")



def decode_ibge_gzip(path: Path, max_uncompressed_bytes: int = 256 * 1024 * 1024) -> bool:
    """Convert a gzip-encoded IBGE response into a plain TopoJSON file.

    IBGE or an intermediate server may send gzip bytes even if Accept-Encoding
    requested identity and Content-Encoding is missing. Detect the gzip magic
    bytes instead of trusting only the HTTP headers. Keep the compressed part
    unchanged until decompression fully succeeds. The output is size-bounded
    and will still undergo the normal TopoJSON structural validation.
    """
    with path.open("rb") as stream:
        if stream.read(2) != b"\x1f\x8b":
            return False

    unpacked = path.with_name(path.name + ".unpacked")
    total = 0
    try:
        with gzip.open(path, "rb") as source, unpacked.open("wb") as target:
            while chunk := source.read(1024 * 1024):
                total += len(chunk)
                if total > max_uncompressed_bytes:
                    raise ValidationError(
                        f"IBGE: gzip expands beyond the {max_uncompressed_bytes:,}-byte safety limit"
                    )
                target.write(chunk)
        # Replace only after a clean end-of-stream and CRC check.
        os.replace(unpacked, path)
        return True
    except (OSError, EOFError, zlib.error) as exc:
        raise ValidationError(f"IBGE: invalid or truncated gzip response: {exc}") from exc
    finally:
        unpacked.unlink(missing_ok=True)

def validate_ibge(path: Path) -> dict[str, Any]:
    try:
        with path.open("r", encoding="utf-8-sig") as fp:
            obj = json.load(fp)
    except (OSError, UnicodeDecodeError, ValueError) as exc:
        raise ValidationError(f"IBGE: invalid JSON: {exc}") from exc
    if not isinstance(obj, dict):
        raise ValidationError("IBGE: expected a JSON object")
    if obj.get("type") != "Topology":
        actual = obj.get("type", "(missing)")
        raise ValidationError(f"IBGE: expected TopoJSON type=Topology, received type={actual!r}; inspect the API URL")
    objects = obj.get("objects")
    if not isinstance(objects, dict) or not objects:
        raise ValidationError("IBGE: Topology has no geographical objects")
    if not isinstance(obj.get("arcs"), list) or not obj["arcs"]:
        raise ValidationError("IBGE: Topology has no geographic arcs")
    # This project needs the 27 federative units, not just the national outline.
    geometry_count = sum(
        len(item.get("geometries", [])) if item.get("type") == "GeometryCollection" else 1
        for item in objects.values() if isinstance(item, dict)
    )
    if geometry_count < 27:
        raise ValidationError(f"IBGE: expected at least 27 state geometries, found {geometry_count}")
    return {"topologyObjects": list(objects), "geometries": geometry_count}


def validate_file(path: Path, d: Dataset) -> dict[str, Any]:
    if not path.is_file():
        raise ValidationError("File does not exist")
    if d.size is not None and path.stat().st_size != d.size:
        raise ValidationError(
            f"Unexpected file size {path.stat().st_size:,}; expected {d.size:,}. "
            "The upstream file may have changed: review before using --ignore-expected-sizes"
        )
    with path.open("rb") as stream:
        prefix = stream.read(512).lstrip(b"\xef\xbb\xbf \t\r\n").lower()
    if prefix.startswith((b"<!doctype", b"<html", b"<head", b"<?xml")):
        raise ValidationError(f"Received an HTML/XML error page instead of {d.kind} data")
    if path.stat().st_size < 60:
        raise ValidationError("File is suspiciously small (<60 bytes)")
    return validate_ibge(path) if d.kind == "ibge" else validate_csv(path, d.kind)


def valid_content(path: Path, kind: str) -> bool:
    """Convenience wrapper for manual or test use."""
    try:
        validate_file(path, Dataset(kind, "", str(path)))
        return True
    except (ValidationError, OSError, ValueError):
        return False


def files_to_download(args: argparse.Namespace) -> list[Dataset]:
    kinds = set(args.only or ["statistics", "vra", "aerodromes", "ibge"])
    datasets: list[Dataset] = []
    if "statistics" in kinds:
        datasets.append(Dataset("statistics", args.statistics_url, "anac/statistics/Dados_Estatisticos.csv"))
    if "aerodromes" in kinds:
        datasets.append(Dataset("aerodromes", args.aerodromes_url, "anac/aerodromes/AerodromosPublicos.csv"))
    if "ibge" in kinds:
        datasets.append(Dataset("ibge", args.ibge_url, "ibge/brazil-states.topojson"))
    if "vra" in kinds:
        for year, sizes in VRA_SIZES.items():
            if year < args.vra_from or year > args.vra_to:
                continue
            for month, size in enumerate(sizes, 1):
                filename = f"VRA_{year}_{month:02d}.csv"
                datasets.append(Dataset("vra", f"{VRA_BASE}/{year}/{filename}", f"anac/vra/{year}/{filename}", size))
    return datasets


def retry_after(headers: Any) -> float | None:
    value = headers.get("Retry-After")
    if not value:
        return None
    if value.isdigit():
        return min(float(value), 120)
    try:
        dt = parsedate_to_datetime(value)
        return max(0.0, min((dt - datetime.now(UTC)).total_seconds(), 120))
    except (TypeError, ValueError, OverflowError):
        return None


def response_meta(response: Any) -> dict[str, Any]:
    return {
        "httpStatus": response.status,
        "effectiveUrl": response.geturl(),
        "contentType": response.headers.get("Content-Type"),
        "contentEncoding": response.headers.get("Content-Encoding"),
        "contentLength": response.headers.get("Content-Length"),
        "etag": response.headers.get("ETag"),
        "lastModified": response.headers.get("Last-Modified"),
        "downloadedAt": utc_now(),
    }


def resume_validator(meta: dict[str, Any] | None, url: str) -> str | None:
    if not meta or meta.get("sourceUrl") != url:
        return None
    etag = meta.get("etag")
    if etag and not etag.strip().startswith("W/"):
        return etag
    return meta.get("lastModified") or None


def part_paths(path: Path) -> tuple[Path, Path]:
    part = path.with_name(path.name + ".part")
    return part, part.with_name(part.name + ".json")


def describe_http_error(exc: urllib.error.HTTPError) -> str:
    try:
        preview = exc.read(180).decode("utf-8", errors="replace").replace("\n", " ")
    except Exception:  # noqa: BLE001 - the preview is optional detail of another error
        preview = ""
    return (
        f"HTTP {exc.code} {exc.reason}; Content-Type={exc.headers.get('Content-Type')!r}; "
        f"URL={exc.geturl()}; response={preview!r}"
    )


def download_once(
    d: Dataset,
    path: Path,
    timeout: int,
    force: bool = False,
    on_bytes: Callable[[int], None] | None = None,
) -> dict[str, Any]:
    part, part_meta_path = part_paths(path)
    if force:
        part.unlink(missing_ok=True)
        part_meta_path.unlink(missing_ok=True)
    existing_meta = read_json(part_meta_path)
    pos = part.stat().st_size if part.exists() else 0
    validator = resume_validator(existing_meta, d.url) if pos else None
    if pos and (validator is None or (d.size is not None and pos >= d.size)):
        # Never resume a fragment without an upstream identity validator.
        part.unlink(missing_ok=True)
        part_meta_path.unlink(missing_ok=True)
        pos = 0
        validator = None
    headers = dict(HEADERS)
    if pos:
        headers["Range"] = f"bytes={pos}-"
        headers["If-Range"] = validator
    req = urllib.request.Request(d.url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        meta = response_meta(resp)
        status = resp.status
        append = pos > 0 and status == 206
        if status not in (200, 206):
            raise PermanentDownloadError(f"Unexpected HTTP status {status}; URL={meta['effectiveUrl']}")
        if status == 206:
            if not pos:
                raise ValidationError("Server sent HTTP 206 without a Range request")
            match = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+|\*)", resp.headers.get("Content-Range", ""))
            if not match or int(match.group(1)) != pos or int(match.group(2)) < pos:
                raise ValidationError(f"Invalid Content-Range for resume: {resp.headers.get('Content-Range')!r}")
            if d.size is not None and match.group(3).isdigit() and int(match.group(3)) != d.size:
                raise ValidationError("Remote file size changed during resume")
            if existing_meta and meta.get("etag") and existing_meta.get("etag") and meta["etag"] != existing_meta["etag"]:
                raise ValidationError("Remote ETag changed during resume")
        # A 200 response to a ranged request means 'start again', not append.
        if append:
            meta_to_save = existing_meta or {}
        else:
            meta_to_save = {"sourceUrl": d.url, **meta}
        atomic_json(part_meta_path, meta_to_save)
        transferred = 0
        with part.open("ab" if append else "wb") as stream:
            while True:
                chunk = resp.read(1024 * 1024)
                if not chunk:
                    break
                stream.write(chunk)
                transferred += len(chunk)
                if on_bytes is not None:
                    # Actual transferred bytes, including failed attempts/retries.
                    # This does NOT count local files skipped by validation.
                    on_bytes(len(chunk))
        expected_response_length = resp.headers.get("Content-Length")
        if (
            expected_response_length
            and expected_response_length.isdigit()
            and transferred != int(expected_response_length)
        ):
            raise OSError(f"Truncated HTTP body: {transferred:,}/{int(expected_response_length):,} bytes")
        meta["bytesTransferred"] = transferred
    # The IBGE API may send a gzip-compressed TopoJSON body even when it
    # advertises application/json and the client asked for identity encoding.
    # Decompress only this dataset; VRA/ANAC CSV bytes remain untouched.
    if d.kind == "ibge":
        try:
            decompressed = decode_ibge_gzip(part)
        except ValidationError as exc:
            raise ValidationError(
                f"{exc}; HTTP {meta['httpStatus']} Content-Type={meta['contentType']!r} "
                f"Content-Encoding={meta['contentEncoding']!r} "
                f"effective URL={meta['effectiveUrl']}"
            ) from exc
        meta["transportEncoding"] = "gzip" if decompressed else "identity"
        meta["storedBytes"] = part.stat().st_size
    try:
        validation = validate_file(part, d)
    except ValidationError as exc:
        with part.open("rb") as content:
            diagnostic = content.read(4096)
        # Keep a small diagnostic sample but never publish the invalid response.
        diagnostic_path = part.with_name(path.name + ".rejected-preview.txt")
        diagnostic_path.write_text(diagnostic.decode("utf-8", errors="replace"), encoding="utf-8")
        preview = diagnostic[:120].decode("utf-8", errors="replace").replace("\n", " ")
        raise ValidationError(
            f"{exc}; HTTP {meta['httpStatus']} Content-Type={meta['contentType']!r} "
            f"effective URL={meta['effectiveUrl']}; preview={preview!r}"
        ) from exc
    os.replace(part, path)
    part_meta_path.unlink(missing_ok=True)
    return {
        "status": "downloaded", "path": str(path), "url": d.url, "bytes": path.stat().st_size,
        "sha256": sha256(path), "validation": validation, **meta,
    }


def get_url(
    d: Dataset,
    path: Path,
    retries: int,
    timeout: int,
    force: bool,
    on_bytes: Callable[[int], None] | None = None,
) -> dict[str, Any]:
    """Download or reuse a verified file. Compatible with the starter API."""
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists() and not force:
        try:
            info = validate_file(path, d)
            return {"status": "existing", "path": str(path), "url": d.url,
                    "bytes": path.stat().st_size, "sha256": sha256(path), "validation": info}
        except (ValidationError, OSError) as exc:
            print(f"WARNING invalid existing file {path}: {exc}", file=sys.stderr, flush=True)
            # Do not destroy invalid originals silently. Preserve a quarantine copy.
            quarantine = path.with_name(path.name + f".invalid-{int(time.time())}")
            os.replace(path, quarantine)
    last_error = "unknown"
    for attempt in range(1, retries + 1):
        try:
            return download_once(d, path, timeout=timeout, force=force and attempt == 1, on_bytes=on_bytes)
        except urllib.error.HTTPError as exc:
            last_error = describe_http_error(exc)
            if exc.code == 416:
                part, meta = part_paths(path)
                part.unlink(missing_ok=True)
                meta.unlink(missing_ok=True)
            elif exc.code not in (408, 425, 429, 500, 502, 503, 504):
                break
            delay = retry_after(exc.headers)
        except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError, ValidationError, ValueError) as exc:
            last_error = f"{type(exc).__name__}: {exc}"
            delay = None
            # An invalid complete body should not be retried as a continuation.
            if isinstance(exc, ValidationError):
                part, meta = part_paths(path)
                part.unlink(missing_ok=True)
                meta.unlink(missing_ok=True)
                if "Unexpected file size" in str(exc):
                    # A verified transfer that differs from the snapshot needs manual review.
                    break
        except PermanentDownloadError as exc:
            last_error = str(exc)
            break
        if attempt < retries:
            wait = delay if delay is not None else min(2 ** attempt, 16) + random.uniform(0, 0.5)
            time.sleep(wait)
    return {"status": "failed", "path": str(path), "url": d.url, "error": last_error}


def arguments(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Fetch ANAC 2000–2026 historical statistics, VRA 2019–2026, aerodromes and IBGE TopoJSON")
    parser.add_argument("--only", choices=["statistics", "vra", "aerodromes", "ibge"], action="append")
    parser.add_argument("--raw-dir", type=Path, default=Path("data/raw"))
    parser.add_argument("--statistics-url", default=STATISTICS_URL)
    parser.add_argument("--aerodromes-url", default=AERODROMES_URL)
    parser.add_argument("--ibge-url", default=IBGE_URL)
    parser.add_argument("--vra-from", type=int, default=2019)
    parser.add_argument("--vra-to", type=int, default=2026)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--verify", action="store_true")
    parser.add_argument("--force", action="store_true", help="Replace valid local files (backup not created)")
    parser.add_argument("--ignore-expected-sizes", action="store_true", help="Disable snapshot VRA sizes after verifying source revision")
    parser.add_argument("--workers", type=int, default=2)
    parser.add_argument("--retries", type=int, default=3)
    parser.add_argument("--timeout", type=int, default=120)
    parser.add_argument("--no-progress", action="store_true", help="Disable tqdm progress bars (useful for CI/log files)")
    return parser.parse_args(argv)


def run(argv: list[str] | None = None) -> int:
    args = arguments(argv)
    if not (1 <= args.workers <= 4 and 1 <= args.retries <= 10 and args.timeout >= 1):
        print("Use 1-4 workers, 1-10 retries, and positive timeout", file=sys.stderr)
        return 2
    if not (2019 <= args.vra_from <= args.vra_to <= 2026):
        print("VRA range must be within 2019–2026", file=sys.stderr)
        return 2
    datasets = files_to_download(args)
    if args.ignore_expected_sizes:
        datasets = [replace(d, size=None) for d in datasets]
    known = sum(d.size or 0 for d in datasets)
    print(f"Planned files: {len(datasets)}; VRA known size: {known / 1024**3:.2f} GiB", flush=True)
    if args.dry_run:
        for d in datasets:
            print(f"{d.url}\n  -> {args.raw_dir / d.path}")
        return 0
    if args.verify:
        failures = 0
        previous = read_json(args.raw_dir.parent / "download-manifest.json") or {}
        previous_hashes = {item["path"]: item.get("sha256") for item in previous.get("files", []) if isinstance(item, dict) and item.get("sha256")}
        for d in datasets:
            path = args.raw_dir / d.path
            try:
                info = validate_file(path, d)
                expected_hash = previous_hashes.get(str(path))
                if expected_hash and sha256(path) != expected_hash:
                    raise ValidationError("SHA-256 differs from the last recorded local snapshot")
                print(f"OK {path} — {info}")
            except (ValidationError, OSError) as exc:
                failures += 1
                print(f"MISSING/INVALID {path} — {exc}")
        print(f"Valid: {len(datasets)-failures}/{len(datasets)}")
        return 1 if failures else 0
    # Lazily import tqdm: --help, --verify and --dry-run remain dependency-free.
    # In normal mode, fail with an actionable instruction instead of silently
    # falling back to an interface with no progress indication.
    tqdm = None
    if not args.no_progress:
        try:
            from tqdm.auto import tqdm as tqdm_class
            tqdm = tqdm_class
        except ImportError:
            print("Missing dependency: tqdm. Install with: python3 -m pip install tqdm", file=sys.stderr)
            return 2

    results: list[dict[str, Any]] = []
    manifest = args.raw_dir.parent / "download-manifest.json"
    previous = read_json(manifest) or {}
    history = {item["path"]: item for item in previous.get("files", []) if isinstance(item, dict) and "path" in item}

    # Two compact indicators instead of one bar per worker: completed files
    # (with percentage and ETA) and actual network bytes (with download speed).
    # The latter has no fixed total because statistics/aerodrome sizes can vary.
    from contextlib import ExitStack
    with ExitStack() as stack:
        files_bar = None
        network_bar = None
        if tqdm is not None:
            files_bar = stack.enter_context(tqdm(
                total=len(datasets), desc="Files", unit="file", position=0,
                dynamic_ncols=True, mininterval=0.2,
            ))
            network_bar = stack.enter_context(tqdm(
                total=None, desc="Network", unit="B", unit_scale=True,
                unit_divisor=1024, position=1, dynamic_ncols=True,
                mininterval=0.2,
            ))

        def on_bytes(delta: int) -> None:
            if network_bar is not None:
                # tqdm manages its own display lock and supports multi-threaded
                # update() calls. Count bytes as they reach the local file.
                network_bar.update(delta)

        def log_result(message: str) -> None:
            if tqdm is not None:
                tqdm.write(message)
            else:
                print(message, flush=True)

        with ThreadPoolExecutor(max_workers=args.workers) as executor:
            futures = {
                executor.submit(
                    get_url, d, args.raw_dir / d.path,
                    args.retries, args.timeout, args.force, on_bytes,
                ): d for d in datasets
            }
            try:
                for i, future in enumerate(as_completed(futures), 1):
                    d = futures[future]
                    try:
                        result = future.result()
                    except Exception as exc:  # noqa: BLE001 - one download must not stop the rest
                        result = {
                            "status": "failed", "path": str(args.raw_dir / d.path),
                            "url": d.url, "error": f"Unhandled {type(exc).__name__}: {exc}",
                        }
                    results.append(result)
                    history[result["path"]] = result
                    if files_bar is not None:
                        files_bar.update(1)
                    log_result(
                        f"[{i:>3}/{len(datasets)}] {result['status'].upper():10} {d.path}"
                        f"{' — ' + result.get('error', '') if result['status']=='failed' else ''}"
                    )
                    # Manifest updated after EVERY completed file; safe if interrupted later.
                    summary = {
                        "createdAt": utc_now(),
                        "scope": {"statistics": "2000–2026 partial", "vra": "2019–2026 through September"},
                        "plannedThisRun": len(datasets), "completedThisRun": len(results),
                        "successThisRun": sum(r["status"] != "failed" for r in results),
                        "failedThisRun": sum(r["status"] == "failed" for r in results),
                        "trackedFiles": len(history),
                        "files": sorted(history.values(), key=lambda r: r["path"]),
                    }
                    atomic_json(manifest, summary)
            except KeyboardInterrupt:
                print("Interrupted. Partial files and the last manifest remain on disk.", file=sys.stderr)
                return 130
    print(f"Manifest: {manifest}")
    print(f"Results: {summary['successThisRun']} downloaded/existing; {summary['failedThisRun']} failed")
    return 1 if summary["failedThisRun"] else 0


if __name__ == "__main__":
    raise SystemExit(run())
