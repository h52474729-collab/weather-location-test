"""Threaded HTTP backend + static file server for Jenna's Weather App."""

from __future__ import annotations

import argparse
import json
import mimetypes
import sys
import threading
import urllib.parse
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parent
ROOT_DIR = BACKEND_DIR.parent

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import db  # noqa: E402
import ingest  # noqa: E402

CACHE_TTL_SECONDS = 600  # 10 minutes
QUAKE_TTL_SECONDS = 900  # 15 minutes
_ingest_lock = threading.Lock()


def parse_iso_age_seconds(iso_str: str | None) -> float:
    if not iso_str:
        return 1e9
    try:
        dt = datetime.fromisoformat(iso_str)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return (datetime.now(timezone.utc) - dt).total_seconds()
    except Exception:
        return 1e9


def ensure_earthquakes_fresh(force: bool = False) -> None:
    quakes = db.get_earthquakes(limit=1)
    should_fetch = force or not quakes or parse_iso_age_seconds(quakes[0].get("fetched_at")) > QUAKE_TTL_SECONDS
    if should_fetch:
        ingest.ingest_usgs_earthquakes()


class WeatherRequestHandler(BaseHTTPRequestHandler):
    server_version = "JennaWeatherServer/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        # Clean concise console log
        sys.stdout.write(f"[{self.log_date_time_string()}] {format % args}\n")

    def send_json(self, payload: Any, status: int = HTTPStatus.OK) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if path.startswith("/api/"):
            self.handle_api_get(path, qs)
            return
        self.handle_static(path)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if path == "/api/ingest/presets":
            with _ingest_lock:
                result = ingest.run_full_preset_ingestion()
            self.send_json(
                {
                    "ok": True,
                    **result,
                    "locations": db.get_all_locations_with_latest(),
                    "earthquakes": db.get_earthquakes(37.5665, 126.9780, limit=10),
                    "logs": db.get_ingestion_logs(limit=12),
                }
            )
            return
        self.send_json({"error": "Not found"}, status=HTTPStatus.NOT_FOUND)

    def handle_api_get(self, path: str, qs: dict[str, list[str]]) -> None:
        try:
            if path == "/api/health":
                self.send_json({"status": "ok", "stats": db.get_db_stats()})
                return

            if path == "/api/weather":
                lat_raw = qs.get("lat", [None])[0]
                lon_raw = qs.get("lon", [None])[0]
                if lat_raw is None or lon_raw is None:
                    self.send_json({"error": "lat and lon query params are required"}, status=HTTPStatus.BAD_REQUEST)
                    return
                lat = float(lat_raw)
                lon = float(lon_raw)
                name = qs.get("name", [None])[0]
                source = qs.get("source", ["api"])[0]
                force_refresh = qs.get("refresh", ["0"])[0] == "1"

                cached = db.get_latest_snapshot(lat, lon)
                age = parse_iso_age_seconds(cached.get("fetched_at")) if cached else 1e9
                cache_status = "sqlite_cached"

                if force_refresh or not cached or age > CACHE_TTL_SECONDS:
                    with _ingest_lock:
                        cached = ingest.ingest_location_weather(lat, lon, name=name, source=source)
                        ensure_earthquakes_fresh(force=force_refresh)
                    cache_status = "fresh_ingested"
                else:
                    ensure_earthquakes_fresh(force=False)

                loc_id = cached["location"]["id"]
                self.send_json(
                    {
                        **cached,
                        "cache_status": cache_status,
                        "history": db.get_location_history(loc_id, limit=8),
                        "earthquakes": db.get_earthquakes(lat, lon, limit=8),
                        "stats": db.get_db_stats(),
                    }
                )
                return

            if path == "/api/locations":
                self.send_json({"locations": db.get_all_locations_with_latest(), "stats": db.get_db_stats()})
                return

            if path == "/api/earthquakes":
                lat = float(qs["lat"][0]) if "lat" in qs else None
                lon = float(qs["lon"][0]) if "lon" in qs else None
                ensure_earthquakes_fresh(force=False)
                self.send_json({"earthquakes": db.get_earthquakes(lat, lon, limit=15)})
                return

            if path == "/api/ingestion-logs":
                self.send_json({"logs": db.get_ingestion_logs(limit=20), "stats": db.get_db_stats()})
                return

            if path == "/api/search":
                q = (qs.get("q", [""])[0] or "").strip()
                if not q:
                    self.send_json({"results": []})
                    return
                results = ingest.search_cities_upstream(q)
                self.send_json({"results": results})
                return

            self.send_json({"error": "Unknown endpoint"}, status=HTTPStatus.NOT_FOUND)
        except Exception as exc:
            self.send_json({"error": str(exc)}, status=HTTPStatus.INTERNAL_SERVER_ERROR)

    def handle_static(self, req_path: str) -> None:
        clean = req_path.lstrip("/") or "index.html"
        target = (ROOT_DIR / clean).resolve()

        # Restrict static serving strictly to ROOT_DIR and disallow backend/git internals
        if not str(target).startswith(str(ROOT_DIR)):
            self.send_error(HTTPStatus.FORBIDDEN)
            return
        rel = target.relative_to(ROOT_DIR)
        if rel.parts and (rel.parts[0] in {"backend", ".git", ".github"} or rel.parts[0].startswith(".")):
            self.send_error(HTTPStatus.FORBIDDEN)
            return
        if not target.exists() or not target.is_file():
            self.send_error(HTTPStatus.NOT_FOUND)
            return

        mime, _ = mimetypes.guess_type(str(target))
        content = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", f"{mime or 'application/octet-stream'}; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)


def main() -> None:
    parser = argparse.ArgumentParser(description="Jenna Weather Backend Server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--seed-only", action="store_true", help="Ingest preset data into SQLite and exit")
    args = parser.parse_args()

    db.init_db()
    if args.seed_only:
        summary = ingest.run_full_preset_ingestion()
        print(json.dumps(summary, ensure_ascii=False, indent=2))
        return

    stats = db.get_db_stats()
    if stats["locations_count"] == 0 or stats["earthquakes_count"] == 0:
        threading.Thread(target=ingest.run_full_preset_ingestion, daemon=True).start()

    server = ThreadingHTTPServer((args.host, args.port), WeatherRequestHandler)
    print(f"Jenna Weather Backend running at http://{args.host}:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.shutdown()


if __name__ == "__main__":
    main()
