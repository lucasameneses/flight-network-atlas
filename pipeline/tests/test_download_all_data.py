"""Offline integration tests for the robust download pipeline. No public network needed."""
from __future__ import annotations

import gzip
import http.server
import importlib.util
import json
import tempfile
import threading
import unittest
from pathlib import Path
from typing import ClassVar

SCRIPT = Path(__file__).resolve().parent.parent / "download_all_data.py"
spec = importlib.util.spec_from_file_location("download_all_data", SCRIPT)
module = importlib.util.module_from_spec(spec)
import sys

sys.modules[spec.name] = module
spec.loader.exec_module(module)


def vra_csv() -> bytes:
    return (
        "Sigla ICAO Empresa Aérea;Sigla ICAO Aeroporto Origem;Sigla ICAO Aeroporto Destino;"
        "Partida Prevista;Partida Real;Situação Voo\n"
        "TAM;SBFZ;SBGR;2025-01-01 14:00;2025-01-01 14:12;REALIZADO\n"
    ).encode()


def statistics_csv() -> bytes:
    header = "ANO;MÊS;AEROPORTO DE ORIGEM (SIGLA);AEROPORTO DE DESTINO (SIGLA);PASSAGEIROS PAGOS\n"
    return (header + "".join(f"{y};1;SBFZ;SBGR;100\n" for y in range(2000, 2027))).encode("utf-8")


def aerodromes_csv() -> bytes:
    return ("Código OACI;Nome;Latitude;Longitude;UF\nSBFZ;Pinto Martins;-3.77;-38.53;CE\n").encode()


def ibge_json() -> bytes:
    return json.dumps({"type": "Topology", "objects": {"BRUF": {"type": "GeometryCollection", "geometries": [{"type":"Polygon","arcs":[[0]]}] * 27}}, "arcs": [[[0,0],[1,1]]]}).encode("utf-8")


class LocalHandler(http.server.BaseHTTPRequestHandler):
    routes: ClassVar[dict] = {}
    requests: ClassVar[list] = []
    def do_GET(self):
        self.requests.append((self.path, dict(self.headers)))
        content = self.routes.get(self.path, vra_csv())
        etag = '"version-1"'
        if self.path == "/html":
            content = b"<html><body>Access blocked</body></html>"
        if self.path == "/notfound":
            self.send_error(404)
            return
        if self.path == "/changed":
            etag = '"version-2"'
        if self.path == "/partial":
            # Simulate a server that supports conditional Range requests.
            range_header = self.headers.get("Range")
            if_range = self.headers.get("If-Range")
            if range_header and if_range == etag:
                pos = int(range_header.partition("=")[2].rstrip("-"))
                if pos >= len(content):
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{len(content)}")
                    self.end_headers()
                    return
                body = content[pos:]
                self.send_response(206)
                self.send_header("Content-Range", f"bytes {pos}-{len(content)-1}/{len(content)}")
            else:
                body = content
                self.send_response(200)
        else:
            body = content
            self.send_response(200)
        self.send_header("Content-Type", "application/json" if self.path.startswith("/ibge-") else ("text/csv" if self.path != "/html" else "text/html"))
        if self.path == "/ibge-gzip-encoded":
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("ETag", etag)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


class DownloaderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        LocalHandler.routes = {"/vra": vra_csv(), "/stats": statistics_csv(), "/aero": aerodromes_csv(), "/partial": vra_csv(), "/changed": vra_csv(), "/ibge-gzip": gzip.compress(ibge_json()), "/ibge-gzip-encoded": gzip.compress(ibge_json()), "/ibge-gzip-truncated": gzip.compress(ibge_json())[:-8], "/ibge-gzip-invalid": gzip.compress(json.dumps({"type":"FeatureCollection", "features": [], "metadata": "not a topology at all; must still fail geographic validation"}).encode("utf-8"))}
        LocalHandler.requests = []
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), LocalHandler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def test_default_plan(self):
        datasets = module.files_to_download(module.arguments([]))
        self.assertEqual(len(datasets), 96)
        self.assertEqual(sum(d.kind == "vra" for d in datasets), 93)
        self.assertEqual(datasets[-1].path, "anac/vra/2026/VRA_2026_09.csv")

    def test_schema_validation(self):
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "test.csv"
            for kind, data in [("vra", vra_csv()), ("statistics", statistics_csv()), ("aerodromes", aerodromes_csv())]:
                p.write_bytes(data)
                self.assertTrue(module.valid_content(p, kind), kind)
            p.write_bytes(b"message;status\nError;Blocked\n")
            self.assertFalse(module.valid_content(p, "statistics"))
            self.assertFalse(module.valid_content(p, "vra"))


    def test_anac_csv_preamble_cp1252(self):
        """Official aerodromes CSV has a date preamble before the actual header."""
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "aero.csv"
            raw = ("Atualizado em: 2026-11-01\r"
                   "Código OACI;CIAD;Nome;Município;UF;LATGEOPOINT;LONGEOPOINT\r\n"
                   "SBFZ;123;Aeroporto Internacional Pinto Martins;Fortaleza;CE;-3.77;-38.53\r\n")
            p.write_bytes(raw.encode("cp1252"))
            info = module.validate_csv(p, "aerodromes")
            self.assertEqual(info["headerLine"], 2)
            self.assertEqual(info["encoding"], "cp1252")
            self.assertEqual(info["rows"], 1)

    def test_statistics_with_preamble(self):
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "stats.csv"
            p.write_bytes(b"Atualizado em: 2026-11-01\r\n" + statistics_csv())
            info = module.validate_csv(p, "statistics")
            self.assertEqual(info["headerLine"], 2)
            self.assertEqual(info["years"], [2000, 2026])

    def test_reject_unknown_preamble(self):
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "bad.csv"
            p.write_bytes(b"An error occurred\n" + statistics_csv())
            with self.assertRaisesRegex(module.ValidationError, "missing/too short header"):
                module.validate_csv(p, "statistics")

    def test_statistics_coverage(self):
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "statistics.csv"
            p.write_bytes(statistics_csv().replace(b"2026;1;SBFZ;SBGR;100\n", b""))
            with self.assertRaisesRegex(module.ValidationError, "missing years"):
                module.validate_csv(p, "statistics")

    def test_truncated_csv_rejected(self):
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "test.csv"
            p.write_bytes(vra_csv() + b"TAM;SBFZ;SBGR;2025")
            self.assertFalse(module.valid_content(p, "vra"))

    def test_topojson_validation(self):
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "geo.json"
            p.write_bytes(ibge_json())
            self.assertTrue(module.valid_content(p, "ibge"))
            p.write_text('{"type":"FeatureCollection","features":[]}', encoding="utf-8")
            with self.assertRaisesRegex(module.ValidationError, "expected TopoJSON"):
                module.validate_ibge(p)

    def test_ibge_gzip_download_without_content_encoding(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "brazil-states.topojson"
            dataset = module.Dataset("ibge", self.base + "/ibge-gzip", "ibge/brazil-states.topojson")
            result = module.get_url(dataset, path, 1, 3, False)
            self.assertEqual(result["status"], "downloaded", result.get("error"))
            self.assertEqual(path.read_bytes(), ibge_json())
            self.assertEqual(result["transportEncoding"], "gzip")
            self.assertEqual(result["validation"]["geometries"], 27)
            self.assertEqual(module.get_url(dataset, path, 1, 3, False)["status"], "existing")

    def test_ibge_gzip_with_content_encoding(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "brazil-states.topojson"
            dataset = module.Dataset("ibge", self.base + "/ibge-gzip-encoded", "ibge/brazil-states.topojson")
            result = module.get_url(dataset, path, 1, 3, False)
            self.assertEqual(result["status"], "downloaded", result.get("error"))
            self.assertEqual(path.read_bytes(), ibge_json())

    def test_ibge_rejects_truncated_gzip(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "brazil-states.topojson"
            dataset = module.Dataset("ibge", self.base + "/ibge-gzip-truncated", "ibge/brazil-states.topojson")
            result = module.get_url(dataset, path, 1, 3, False)
            self.assertEqual(result["status"], "failed")
            self.assertIn("gzip", result["error"].lower())
            self.assertFalse(path.exists())

    def test_ibge_rejects_gzip_with_invalid_geography(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "brazil-states.topojson"
            dataset = module.Dataset("ibge", self.base + "/ibge-gzip-invalid", "ibge/brazil-states.topojson")
            result = module.get_url(dataset, path, 1, 3, False)
            self.assertEqual(result["status"], "failed")
            self.assertIn("TopoJSON", result["error"])
            self.assertFalse(path.exists())

    def test_download_and_skip(self):
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "vra.csv"
            dataset = module.Dataset("vra", self.base + "/vra", "vra.csv")
            first = module.get_url(dataset, p, 2, 3, False)
            self.assertEqual(first["status"], "downloaded")
            self.assertEqual(first["bytes"], len(vra_csv()))
            second = module.get_url(dataset, p, 2, 3, False)
            self.assertEqual(second["status"], "existing")

    def test_progress_callback_reports_actual_network_bytes(self):
        """Progress callback counts downloaded bytes, but not reused files."""
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "test.csv"
            dataset = module.Dataset("vra", self.base + "/vra", "test.csv")
            chunks = []
            first = module.get_url(dataset, path, 1, 3, False, on_bytes=chunks.append)
            self.assertEqual(first["status"], "downloaded")
            self.assertEqual(sum(chunks), len(vra_csv()))
            chunks.clear()
            second = module.get_url(dataset, path, 1, 3, False, on_bytes=chunks.append)
            self.assertEqual(second["status"], "existing")
            self.assertEqual(chunks, [])

    def test_no_progress_cli_flag_and_download(self):
        """CLI remains usable for CI or noninteractive terminals."""
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as td:
            dataset = module.Dataset("vra", self.base + "/vra", "anac/vra/2025/sample.csv")
            with patch.object(module, "files_to_download", return_value=[dataset]):
                exit_code = module.run(["--raw-dir", str(Path(td) / "raw"),
                                        "--no-progress", "--workers", "1", "--retries", "1"])
            self.assertEqual(exit_code, 0)
            self.assertTrue((Path(td)/"raw"/dataset.path).is_file())
            self.assertTrue((Path(td)/"download-manifest.json").is_file())

    def test_tqdm_cli_shows_files_and_network_progress(self):
        """Exercise real tqdm UI without contacting public servers."""
        from contextlib import redirect_stderr, redirect_stdout
        from io import StringIO
        from unittest.mock import patch
        try:
            import tqdm  # noqa: F401
        except ImportError:
            self.skipTest("tqdm is not installed in the test environment")
        with tempfile.TemporaryDirectory() as td:
            dataset = module.Dataset("vra", self.base + "/vra", "anac/vra/2025/sample.csv")
            stderr = StringIO()
            stdout = StringIO()
            with (
                patch.object(module, "files_to_download", return_value=[dataset]),
                redirect_stderr(stderr),
                redirect_stdout(stdout),
            ):
                    exit_code = module.run([
                        "--raw-dir", str(Path(td) / "raw"),
                        "--workers", "1", "--retries", "1",
                    ])
            self.assertEqual(exit_code, 0)
            self.assertIn("Files", stderr.getvalue())
            self.assertIn("Network", stderr.getvalue())

    def test_remote_html_rejected(self):
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "html.csv"
            result = module.get_url(module.Dataset("vra", self.base + "/html", "html.csv"), p, 1, 3, False)
            self.assertEqual(result["status"], "failed")
            self.assertIn("HTML", result["error"])
            self.assertFalse(p.exists())

    def test_http_404_is_permanent(self):
        with tempfile.TemporaryDirectory() as td:
            result = module.get_url(module.Dataset("vra", self.base + "/notfound", "none.csv"), Path(td)/"none.csv", 1, 3, False)
            self.assertEqual(result["status"], "failed")
            self.assertIn("HTTP 404", result["error"])

    def test_safe_resume_with_etag(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "partial.csv"
            d = module.Dataset("vra", self.base + "/partial", "partial.csv", len(vra_csv()))
            part, meta_path = module.part_paths(path)
            part.write_bytes(vra_csv()[:50])
            module.atomic_json(meta_path, {"sourceUrl": d.url, "etag": '"version-1"'})
            result = module.get_url(d, path, 1, 3, False)
            self.assertEqual(result["status"], "downloaded")
            self.assertEqual(path.read_bytes(), vra_csv())
            self.assertFalse(meta_path.exists())
            self.assertTrue(any(path == "/partial" and headers.get("If-Range") == '"version-1"' for path, headers in LocalHandler.requests))

    def test_restarts_without_etag(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "untrusted.csv"
            d = module.Dataset("vra", self.base + "/vra", "untrusted.csv")
            part, _meta = module.part_paths(path)
            part.write_bytes(b"SOME OLD DATA")
            result = module.get_url(d, path, 1, 3, False)
            self.assertEqual(result["status"], "downloaded")
            self.assertEqual(path.read_bytes(), vra_csv())


    def test_remote_version_change_restarts_full_body(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "version.csv"
            d = module.Dataset("vra", self.base + "/changed", "version.csv")
            part, meta_path = module.part_paths(path)
            part.write_bytes(vra_csv()[:50])
            module.atomic_json(meta_path, {"sourceUrl": d.url, "etag": '"version-1"'})
            result = module.get_url(d, path, 1, 3, False)
            self.assertEqual(result["status"], "downloaded")
            self.assertEqual(path.read_bytes(), vra_csv())

    def test_416_recovers_by_restarting(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "range416.csv"
            d = module.Dataset("vra", self.base + "/partial", "range416.csv")
            part, meta_path = module.part_paths(path)
            part.write_bytes(vra_csv() + b"TOO MUCH EXTRA DATA")
            module.atomic_json(meta_path, {"sourceUrl": d.url, "etag": '"version-1"'})
            with patch.object(module.time, "sleep", return_value=None):
                result = module.get_url(d, path, 2, 3, False)
            self.assertEqual(result["status"], "downloaded")
            self.assertEqual(path.read_bytes(), vra_csv())

    def test_ibge_states_not_just_brazil_outline(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "brazil.topojson"
            content = {"type": "Topology", "objects": {"BR": {"type": "GeometryCollection", "geometries": [{"type": "Polygon", "arcs": [[0]]}]}}, "arcs": [[[0,0],[1,1]]]}
            path.write_text(json.dumps(content), encoding="utf-8")
            with self.assertRaisesRegex(module.ValidationError, "27 state geometries"):
                module.validate_ibge(path)

    def test_detects_size_mismatch(self):
        with tempfile.TemporaryDirectory() as td:
            d = module.Dataset("vra", self.base + "/vra", "vra.csv", len(vra_csv()) + 10)
            result = module.get_url(d, Path(td) / "vra.csv", 1, 3, False)
            self.assertEqual(result["status"], "failed")
            self.assertIn("size", result["error"].lower())


if __name__ == "__main__":
    unittest.main()
