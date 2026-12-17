# 제나의 위치 기반 기상 · 지구관측 플랫폼

API 키가 필요 없는 공식 오픈 데이터를 백엔드(Python + SQLite)에서 수집·적재하고, 프론트엔드(HTML/CSS/JS)가 REST API로 통신해 시각화하는 위치 기반 웹 애플리케이션입니다.

## 아키텍처 구성

- **Backend (`backend/`)**: Python 3.12 표준 라이브러리(`http.server`, `sqlite3`, `urllib.request`) 기반 — 별도 외부 패키지 설치 불필요
  - `backend/db.py`: SQLite 스키마(`locations`, `weather_snapshots`, `earthquake_events`, `ingestion_logs`) 및 조회/적재 함수
  - `backend/ingest.py`: 무인증 공식 API 수집 파이프라인 및 정적 스냅샷(`data/snapshot.json`) 내보내기
  - `backend/server.py`: 정적 웹 서빙 + REST API 서버 (`/api/health`, `/api/weather`, `/api/locations`, `/api/earthquakes`, `/api/ingestion-logs`, `/api/search`, `/api/ingest/presets`)
- **Frontend**: `index.html`, `style.css`, `app.js`
  - 백엔드 연결 시 SQLite 캐시/신규 적재 데이터 및 누적 이력·수집 로그 표시
  - 정적 호스팅(GitHub Pages) 환경에서는 사전 적재된 `data/snapshot.json` + 오픈 API 폴백으로 동작

## 연동된 무인증 공식 데이터 소스

1. **Open-Meteo Weather API**: 현재 기온·체감온도·습도·풍속·기압·자외선(UV)·24시간/7일 예보
2. **Open-Meteo Air Quality API**: PM2.5, PM10, US AQI, 오존(O₃), 이산화질소(NO₂)
3. **Open-Meteo Elevation API**: 좌표 기반 지형 해발고도(m)
4. **USGS Earthquake API**: 미국 지질조사국 공식 실시간 M2.5+ 지진 관측 데이터 및 현재 위치 기준 거리 계산
5. **BigDataCloud / Open-Meteo Geocoding**: 한국어 역지오코딩 및 도시 검색

## 로컬 실행 방법

```bash
# 1) 초기 데이터 수집 및 SQLite 적재 (선택, 서버 기동 시에도 자동 수행)
python backend/server.py --seed-only

# 2) 백엔드 + 프론트엔드 서버 실행
python backend/server.py --port 8000
```

브라우저에서 `http://127.0.0.1:8000`으로 접속하면 위치 권한(Geolocation) 및 백엔드 API 연동을 바로 확인할 수 있습니다.
