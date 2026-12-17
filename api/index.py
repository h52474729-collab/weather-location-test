"""Vercel Python Serverless Function adapter for Jenna's Weather Backend."""

from __future__ import annotations

import json
import os
import shutil
import sys
import urllib.parse
from http import HTTPStatus
from pathlib import Path
from typing import Any

os.environ.setdefault("VERCEL", "1")

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import db  # noqa: E402
import ingest  # noqa: E402
import server  # noqa: E402

SNAPSHOT_PATH = ROOT_DIR / "data" / "snapshot.json"
BUNDLED_DB_PATH = BACKEND_DIR / "data" / "weather.db"
_bootstrapped = False


def bootstrap_tmp_db() -> None:
    """Seed ephemeral /tmp SQLite on cold start from bundled DB or snapshot.json."""
    global _bootstrapped
    if _bootstrapped:
        return
    if not db.DB_PATH.exists() and BUNDLED_DB_PATH.exists():
        db.DATA_DIR.mkdir(parents=True, exist_ok=True)
        shutil.copy2(BUNDLED_DB_PATH, db.DB_PATH)
    db.init_db()
    stats = db.get_db_stats()
    if stats["locations_count"] == 0 and SNAPSHOT_PATH.exists():
        try:
            snap = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
            for loc in snap.get("locations") or []:
                db.upsert_location(
                    lat=float(loc["lat"]),
                    lon=float(loc["lon"]),
                    display_name=str(loc["display_name"]),
                    elevation_m=loc.get("elevation_m"),
                    tz_name=loc.get("timezone"),
                    source=str(loc.get("source") or "preset"),
                )
            default_w = snap.get("default_weather")
            if default_w and default_w.get("weather"):
                loc_info = default_w["location"]
                loc_id = db.upsert_location(
                    lat=float(loc_info["lat"]),
                    lon=float(loc_info["lon"]),
                    display_name=str(loc_info["display_name"]),
                    elevation_m=loc_info.get("elevation_m"),
                    tz_name=loc_info.get("timezone"),
                    source=str(loc_info.get("source") or "preset"),
                )
                db.insert_weather_snapshot(
                    location_id=loc_id,
                    weather_data=default_w["weather"],
                    air_data=default_w.get("air_quality"),
                    elevation_m=default_w.get("elevation_m"),
                )
            quakes = snap.get("earthquakes") or []
            if quakes:
                db.upsert_earthquakes(quakes)
            db.add_ingestion_log(
                source_name="vercel-coldstart-seed",
                status="ok",
                records_written=len(snap.get("locations") or []) + len(quakes),
                duration_ms=1,
                message="Seeded /tmp SQLite from snapshot.json",
            )
        except Exception:
            pass
    _bootstrapped = True


class handler(server.WeatherRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        pass

    def _resolve_route(self) -> tuple[str, dict[str, list[str]]]:
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        override = qs.pop("__path", None)
        path = override[0] if override and override[0] else parsed.path
        if not path.startswith("/"):
            path = "/" + path
        return path, qs

    def do_GET(self) -> None:
        bootstrap_tmp_db()
        path, qs = self._resolve_route()
        if path.startswith("/api/"):
            self.handle_api_get(path, qs)
            return
        self.handle_static(path)

    def do_POST(self) -> None:
        bootstrap_tmp_db()
        path, _ = self._resolve_route()
        if path == "/api/ingest/presets":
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
        self.send_json({"error": "Not found", "path": path}, status=HTTPStatus.NOT_FOUND)
