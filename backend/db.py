"""SQLite persistence layer for the weather & earth-observation backend."""

from __future__ import annotations

import json
import math
import os
import sqlite3
import tempfile
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

BASE_DIR = Path(__file__).resolve().parent
if os.environ.get("VERCEL"):
    DATA_DIR = Path(tempfile.gettempdir()) / "jenna-weather-data"
else:
    DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "weather.db"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def coord_key(lat: float, lon: float) -> str:
    return f"{round(float(lat), 2):.2f},{round(float(lon), 2):.2f}"


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 1)


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS locations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lat REAL NOT NULL,
                lon REAL NOT NULL,
                coord_key TEXT NOT NULL UNIQUE,
                display_name TEXT NOT NULL,
                elevation_m REAL,
                timezone TEXT,
                source TEXT NOT NULL DEFAULT 'api',
                created_at TEXT NOT NULL,
                last_synced_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS weather_snapshots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
                fetched_at TEXT NOT NULL,
                temperature_c REAL,
                apparent_temp_c REAL,
                humidity REAL,
                precipitation_mm REAL,
                weather_code INTEGER,
                is_day INTEGER,
                wind_speed_kmh REAL,
                wind_direction_deg REAL,
                pressure_hpa REAL,
                uv_index_max REAL,
                pm25 REAL,
                pm10 REAL,
                us_aqi REAL,
                ozone REAL,
                no2 REAL,
                raw_payload_json TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_snapshots_loc_time
                ON weather_snapshots(location_id, fetched_at DESC);

            CREATE TABLE IF NOT EXISTS earthquake_events (
                event_id TEXT PRIMARY KEY,
                place TEXT NOT NULL,
                magnitude REAL,
                depth_km REAL,
                lat REAL NOT NULL,
                lon REAL NOT NULL,
                event_time_ms INTEGER NOT NULL,
                url TEXT,
                tsunami INTEGER DEFAULT 0,
                fetched_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_quakes_time
                ON earthquake_events(event_time_ms DESC);

            CREATE TABLE IF NOT EXISTS ingestion_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                source_name TEXT NOT NULL,
                status TEXT NOT NULL,
                records_written INTEGER NOT NULL DEFAULT 0,
                duration_ms INTEGER NOT NULL DEFAULT 0,
                message TEXT,
                created_at TEXT NOT NULL
            );
            """
        )


def upsert_location(
    lat: float,
    lon: float,
    display_name: str,
    elevation_m: float | None = None,
    tz_name: str | None = None,
    source: str = "api",
) -> int:
    key = coord_key(lat, lon)
    now = utc_now_iso()
    with get_conn() as conn:
        existing = conn.execute(
            "SELECT id, elevation_m, timezone FROM locations WHERE coord_key = ?",
            (key,),
        ).fetchone()
        if existing:
            conn.execute(
                """
                UPDATE locations
                   SET lat = ?,
                       lon = ?,
                       display_name = ?,
                       elevation_m = COALESCE(?, elevation_m),
                       timezone = COALESCE(?, timezone),
                       source = ?,
                       last_synced_at = ?
                 WHERE id = ?
                """,
                (lat, lon, display_name, elevation_m, tz_name, source, now, existing["id"]),
            )
            return int(existing["id"])

        cur = conn.execute(
            """
            INSERT INTO locations (lat, lon, coord_key, display_name, elevation_m, timezone, source, created_at, last_synced_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (lat, lon, key, display_name, elevation_m, tz_name, source, now, now),
        )
        return int(cur.lastrowid)


def insert_weather_snapshot(
    location_id: int,
    weather_data: dict[str, Any],
    air_data: dict[str, Any] | None,
    elevation_m: float | None,
) -> int:
    now = utc_now_iso()
    current = weather_data.get("current") or {}
    daily = weather_data.get("daily") or {}
    aq_curr = (air_data or {}).get("current") or {}
    uv_list = daily.get("uv_index_max") or []

    payload = {
        "weather": weather_data,
        "air_quality": air_data,
        "elevation_m": elevation_m,
        "fetched_at": now,
    }

    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO weather_snapshots (
                location_id, fetched_at, temperature_c, apparent_temp_c, humidity,
                precipitation_mm, weather_code, is_day, wind_speed_kmh, wind_direction_deg,
                pressure_hpa, uv_index_max, pm25, pm10, us_aqi, ozone, no2, raw_payload_json
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                location_id,
                now,
                current.get("temperature_2m"),
                current.get("apparent_temperature"),
                current.get("relative_humidity_2m"),
                current.get("precipitation"),
                current.get("weather_code"),
                current.get("is_day"),
                current.get("wind_speed_10m"),
                current.get("wind_direction_10m"),
                current.get("surface_pressure"),
                uv_list[0] if uv_list else None,
                aq_curr.get("pm2_5"),
                aq_curr.get("pm10"),
                aq_curr.get("us_aqi"),
                aq_curr.get("ozone"),
                aq_curr.get("nitrogen_dioxide"),
                json.dumps(payload, ensure_ascii=False),
            ),
        )
        return int(cur.lastrowid)


def get_latest_snapshot(lat: float, lon: float) -> dict[str, Any] | None:
    key = coord_key(lat, lon)
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT l.id AS location_id, l.lat, l.lon, l.display_name, l.elevation_m,
                   l.timezone, l.source, l.last_synced_at,
                   s.id AS snapshot_id, s.fetched_at, s.raw_payload_json
              FROM locations l
              JOIN weather_snapshots s ON s.location_id = l.id
             WHERE l.coord_key = ?
             ORDER BY s.fetched_at DESC, s.id DESC
             LIMIT 1
            """,
            (key,),
        ).fetchone()
        if not row:
            return None
        payload = json.loads(row["raw_payload_json"])
        return {
            "location": {
                "id": row["location_id"],
                "lat": row["lat"],
                "lon": row["lon"],
                "display_name": row["display_name"],
                "elevation_m": row["elevation_m"],
                "timezone": row["timezone"],
                "source": row["source"],
                "last_synced_at": row["last_synced_at"],
            },
            "snapshot_id": row["snapshot_id"],
            "fetched_at": row["fetched_at"],
            **payload,
        }


def get_location_history(location_id: int, limit: int = 12) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT id, fetched_at, temperature_c, apparent_temp_c, humidity,
                   weather_code, wind_speed_kmh, pressure_hpa, pm25, pm10, us_aqi
              FROM weather_snapshots
             WHERE location_id = ?
             ORDER BY fetched_at DESC, id DESC
             LIMIT ?
            """,
            (location_id, limit),
        ).fetchall()
        return [dict(r) for r in rows]


def get_all_locations_with_latest() -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT l.id, l.lat, l.lon, l.display_name, l.elevation_m, l.timezone,
                   l.source, l.last_synced_at,
                   s.temperature_c, s.humidity, s.weather_code, s.is_day, s.pm25, s.us_aqi,
                   (SELECT COUNT(*) FROM weather_snapshots ws WHERE ws.location_id = l.id) AS snapshot_count
              FROM locations l
              LEFT JOIN weather_snapshots s
                ON s.id = (
                    SELECT id FROM weather_snapshots
                     WHERE location_id = l.id
                     ORDER BY fetched_at DESC, id DESC
                     LIMIT 1
                )
             ORDER BY l.last_synced_at DESC
            """
        ).fetchall()
        return [dict(r) for r in rows]


def upsert_earthquakes(events: list[dict[str, Any]]) -> int:
    now = utc_now_iso()
    count = 0
    with get_conn() as conn:
        for ev in events:
            conn.execute(
                """
                INSERT INTO earthquake_events (
                    event_id, place, magnitude, depth_km, lat, lon, event_time_ms, url, tsunami, fetched_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(event_id) DO UPDATE SET
                    place = excluded.place,
                    magnitude = excluded.magnitude,
                    depth_km = excluded.depth_km,
                    lat = excluded.lat,
                    lon = excluded.lon,
                    event_time_ms = excluded.event_time_ms,
                    url = excluded.url,
                    tsunami = excluded.tsunami,
                    fetched_at = excluded.fetched_at
                """,
                (
                    ev["event_id"],
                    ev["place"],
                    ev["magnitude"],
                    ev["depth_km"],
                    ev["lat"],
                    ev["lon"],
                    ev["event_time_ms"],
                    ev["url"],
                    ev["tsunami"],
                    now,
                ),
            )
            count += 1
    return count


def get_earthquakes(ref_lat: float | None = None, ref_lon: float | None = None, limit: int = 12) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT event_id, place, magnitude, depth_km, lat, lon, event_time_ms, url, tsunami, fetched_at
              FROM earthquake_events
             ORDER BY event_time_ms DESC
             LIMIT 100
            """
        ).fetchall()
        items = [dict(r) for r in rows]
        if ref_lat is not None and ref_lon is not None:
            for item in items:
                item["distance_km"] = haversine_km(ref_lat, ref_lon, item["lat"], item["lon"])
        return items[:limit]


def add_ingestion_log(
    source_name: str,
    status: str,
    records_written: int,
    duration_ms: int,
    message: str = "",
) -> None:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO ingestion_logs (source_name, status, records_written, duration_ms, message, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (source_name, status, records_written, duration_ms, message, utc_now_iso()),
        )


def get_ingestion_logs(limit: int = 15) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT id, source_name, status, records_written, duration_ms, message, created_at
              FROM ingestion_logs
             ORDER BY id DESC
             LIMIT ?
            """,
            (limit,),
        ).fetchall()
        return [dict(r) for r in rows]


def get_db_stats() -> dict[str, Any]:
    with get_conn() as conn:
        loc_count = conn.execute("SELECT COUNT(*) FROM locations").fetchone()[0]
        snap_count = conn.execute("SELECT COUNT(*) FROM weather_snapshots").fetchone()[0]
        quake_count = conn.execute("SELECT COUNT(*) FROM earthquake_events").fetchone()[0]
        log_count = conn.execute("SELECT COUNT(*) FROM ingestion_logs").fetchone()[0]
        last_sync = conn.execute("SELECT MAX(created_at) FROM ingestion_logs WHERE status = 'ok'").fetchone()[0]
        return {
            "db_path": str(DB_PATH),
            "locations_count": loc_count,
            "snapshots_count": snap_count,
            "earthquakes_count": quake_count,
            "ingestion_logs_count": log_count,
            "last_successful_sync": last_sync,
        }
