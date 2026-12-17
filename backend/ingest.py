"""Official key-free external data ingestion pipeline -> SQLite + static snapshot."""

from __future__ import annotations

import json
import os
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import db

ROOT_DIR = Path(__file__).resolve().parent.parent
STATIC_SNAPSHOT_PATH = ROOT_DIR / "data" / "snapshot.json"

USER_AGENT = "JennaWeatherBackend/1.0 (+https://github.com/h52474729-collab/weather-location-test)"

PRESET_CITIES = [
    {"lat": 37.5665, "lon": 126.9780, "name": "서울특별시"},
    {"lat": 35.1796, "lon": 129.0756, "name": "부산광역시"},
    {"lat": 33.4996, "lon": 126.5312, "name": "제주시"},
    {"lat": 36.3504, "lon": 127.3845, "name": "대전광역시"},
    {"lat": 35.6762, "lon": 139.6503, "name": "도쿄"},
    {"lat": 40.7128, "lon": -74.0060, "name": "뉴욕"},
]


def fetch_json(url: str, timeout: int = 12) -> Any:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw)


def fetch_reverse_geocode(lat: float, lon: float) -> str:
    try:
        url = (
            "https://api.bigdatacloud.net/data/reverse-geocode-client?"
            + urllib.parse.urlencode({"latitude": lat, "longitude": lon, "localityLanguage": "ko"})
        )
        data = fetch_json(url, timeout=8)
        parts = [data.get("principalSubdivision"), data.get("city"), data.get("locality")]
        unique = list(dict.fromkeys([p for p in parts if p]))
        if unique:
            return " ".join(unique)
        if data.get("countryName"):
            return str(data["countryName"])
    except Exception:
        pass
    return f"위도 {lat:.2f}, 경도 {lon:.2f}"


def fetch_elevation(lat: float, lon: float) -> float | None:
    try:
        url = "https://api.open-meteo.com/v1/elevation?" + urllib.parse.urlencode(
            {"latitude": lat, "longitude": lon}
        )
        data = fetch_json(url, timeout=8)
        elevs = data.get("elevation") or []
        if elevs:
            return float(elevs[0])
    except Exception:
        pass
    return None


def fetch_air_quality(lat: float, lon: float) -> dict[str, Any] | None:
    try:
        url = "https://air-quality-api.open-meteo.com/v1/air-quality?" + urllib.parse.urlencode(
            {
                "latitude": lat,
                "longitude": lon,
                "current": "pm10,pm2_5,us_aqi,ozone,nitrogen_dioxide",
                "timezone": "auto",
            }
        )
        return fetch_json(url, timeout=10)
    except Exception:
        return None


def fetch_weather(lat: float, lon: float) -> dict[str, Any]:
    url = "https://api.open-meteo.com/v1/forecast?" + urllib.parse.urlencode(
        {
            "latitude": lat,
            "longitude": lon,
            "current": (
                "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,"
                "precipitation,weather_code,wind_speed_10m,wind_direction_10m,surface_pressure"
            ),
            "hourly": "temperature_2m,weather_code,precipitation_probability,is_day",
            "daily": (
                "weather_code,temperature_2m_max,temperature_2m_min,"
                "sunrise,sunset,precipitation_probability_max,uv_index_max"
            ),
            "timezone": "auto",
        }
    )
    return fetch_json(url, timeout=12)


def ingest_location_weather(
    lat: float,
    lon: float,
    name: str | None = None,
    source: str = "api",
) -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        with ThreadPoolExecutor(max_workers=4) as pool:
            f_weather = pool.submit(fetch_weather, lat, lon)
            f_aq = pool.submit(fetch_air_quality, lat, lon)
            f_elev = pool.submit(fetch_elevation, lat, lon)
            f_geo = pool.submit(fetch_reverse_geocode, lat, lon) if not name else None

            weather_data = f_weather.result()
            air_data = f_aq.result()
            elevation_m = f_elev.result()
            display_name = name or (f_geo.result() if f_geo else f"{lat:.2f}, {lon:.2f}")

        location_id = db.upsert_location(
            lat=lat,
            lon=lon,
            display_name=display_name,
            elevation_m=elevation_m,
            tz_name=weather_data.get("timezone"),
            source=source,
        )
        snapshot_id = db.insert_weather_snapshot(
            location_id=location_id,
            weather_data=weather_data,
            air_data=air_data,
            elevation_m=elevation_m,
        )
        dur = int((time.perf_counter() - t0) * 1000)
        db.add_ingestion_log(
            source_name="open-meteo(weather+aq+elevation)",
            status="ok",
            records_written=1,
            duration_ms=dur,
            message=f"{display_name} (snapshot #{snapshot_id})",
        )
        latest = db.get_latest_snapshot(lat, lon)
        return latest or {}
    except Exception as exc:
        dur = int((time.perf_counter() - t0) * 1000)
        db.add_ingestion_log(
            source_name="open-meteo(weather+aq+elevation)",
            status="error",
            records_written=0,
            duration_ms=dur,
            message=str(exc),
        )
        raise


def ingest_usgs_earthquakes(limit: int = 20, min_magnitude: float = 2.5) -> int:
    t0 = time.perf_counter()
    url = "https://earthquake.usgs.gov/fdsnws/event/1/query?" + urllib.parse.urlencode(
        {
            "format": "geojson",
            "minmagnitude": min_magnitude,
            "limit": limit,
            "orderby": "time",
        }
    )
    try:
        data = fetch_json(url, timeout=12)
        features = data.get("features") or []
        events: list[dict[str, Any]] = []
        for feat in features:
            props = feat.get("properties") or {}
            coords = (feat.get("geometry") or {}).get("coordinates") or []
            if len(coords) < 2:
                continue
            events.append(
                {
                    "event_id": str(feat.get("id")),
                    "place": str(props.get("place") or "Unknown location"),
                    "magnitude": props.get("mag"),
                    "depth_km": float(coords[2]) if len(coords) >= 3 and coords[2] is not None else None,
                    "lon": float(coords[0]),
                    "lat": float(coords[1]),
                    "event_time_ms": int(props.get("time") or 0),
                    "url": str(props.get("url") or ""),
                    "tsunami": int(props.get("tsunami") or 0),
                }
            )
        written = db.upsert_earthquakes(events)
        dur = int((time.perf_counter() - t0) * 1000)
        db.add_ingestion_log(
            source_name="usgs-earthquake-geojson",
            status="ok",
            records_written=written,
            duration_ms=dur,
            message=f"M{min_magnitude}+ 최근 지진 {written}건 적재",
        )
        return written
    except Exception as exc:
        dur = int((time.perf_counter() - t0) * 1000)
        db.add_ingestion_log(
            source_name="usgs-earthquake-geojson",
            status="error",
            records_written=0,
            duration_ms=dur,
            message=str(exc),
        )
        return 0


def search_cities_upstream(query: str) -> list[dict[str, Any]]:
    url = "https://geocoding-api.open-meteo.com/v1/search?" + urllib.parse.urlencode(
        {"name": query, "count": 6, "language": "ko", "format": "json"}
    )
    data = fetch_json(url, timeout=8)
    return data.get("results") or []


def export_static_snapshot() -> None:
    """Export current SQLite records into data/snapshot.json for static hosting fallback."""
    if os.environ.get("VERCEL"):
        return
    STATIC_SNAPSHOT_PATH.parent.mkdir(parents=True, exist_ok=True)
    default_city = db.get_latest_snapshot(37.5665, 126.9780)
    snapshot = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "stats": db.get_db_stats(),
        "default_weather": default_city,
        "locations": db.get_all_locations_with_latest(),
        "earthquakes": db.get_earthquakes(37.5665, 126.9780, limit=12),
        "ingestion_logs": db.get_ingestion_logs(limit=12),
    }
    STATIC_SNAPSHOT_PATH.write_text(
        json.dumps(snapshot, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def run_full_preset_ingestion() -> dict[str, Any]:
    db.init_db()
    ingested_cities = 0
    for city in PRESET_CITIES:
        try:
            ingest_location_weather(city["lat"], city["lon"], name=city["name"], source="preset")
            ingested_cities += 1
        except Exception:
            pass
    quakes = ingest_usgs_earthquakes()
    export_static_snapshot()
    return {
        "ingested_cities": ingested_cities,
        "earthquakes_written": quakes,
        "stats": db.get_db_stats(),
    }


if __name__ == "__main__":
    summary = run_full_preset_ingestion()
    print(json.dumps(summary, ensure_ascii=False, indent=2))
