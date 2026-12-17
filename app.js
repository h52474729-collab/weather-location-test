(() => {
  'use strict';

  const DEFAULT_LOCATION = {
    lat: 37.5665,
    lon: 126.9780,
    name: '서울특별시',
    source: 'fallback',
  };

  const state = {
    unit: 'C',
    coords: null,
    locationName: '',
    source: 'gps',
    backendMode: 'checking', // 'backend' | 'static-fallback'
    cacheStatus: '',
    weather: null,
    airQuality: null,
    elevationM: null,
    locationMeta: null,
    history: [],
    earthquakes: [],
    savedLocations: [],
    ingestionLogs: [],
    stats: null,
    searchTimer: null,
  };

  const els = {
    body: document.body,
    particles: document.getElementById('weatherParticles'),
    searchInput: document.getElementById('citySearchInput'),
    searchResults: document.getElementById('searchResults'),
    locateBtn: document.getElementById('locateBtn'),
    syncBtn: document.getElementById('syncBtn'),
    unitToggleBtn: document.getElementById('unitToggleBtn'),
    dataModeBadge: document.getElementById('dataModeBadge'),
    cacheStatusBadge: document.getElementById('cacheStatusBadge'),
    statLocations: document.getElementById('statLocations'),
    statSnapshots: document.getElementById('statSnapshots'),
    statQuakes: document.getElementById('statQuakes'),
    statusBanner: document.getElementById('statusBanner'),
    statusMessage: document.getElementById('statusMessage'),
    quickCities: document.getElementById('quickCities'),
    loadingState: document.getElementById('loadingState'),
    loadingText: document.getElementById('loadingText'),
    weatherContent: document.getElementById('weatherContent'),
    locationSourceBadge: document.getElementById('locationSourceBadge'),
    coordsText: document.getElementById('coordsText'),
    elevationText: document.getElementById('elevationText'),
    locationName: document.getElementById('locationName'),
    updatedAt: document.getElementById('updatedAt'),
    currentTemp: document.getElementById('currentTemp'),
    conditionLabel: document.getElementById('conditionLabel'),
    highLowTemp: document.getElementById('highLowTemp'),
    heroIcon: document.getElementById('heroIcon'),
    jennaTip: document.getElementById('jennaTip'),
    feelsLike: document.getElementById('feelsLike'),
    feelsLikeSub: document.getElementById('feelsLikeSub'),
    humidity: document.getElementById('humidity'),
    humiditySub: document.getElementById('humiditySub'),
    windSpeed: document.getElementById('windSpeed'),
    windSub: document.getElementById('windSub'),
    airQuality: document.getElementById('airQuality'),
    airQualitySub: document.getElementById('airQualitySub'),
    uvIndex: document.getElementById('uvIndex'),
    uvSub: document.getElementById('uvSub'),
    sunTimes: document.getElementById('sunTimes'),
    pressureSub: document.getElementById('pressureSub'),
    hourlyStrip: document.getElementById('hourlyStrip'),
    dailyList: document.getElementById('dailyList'),
    savedLocations: document.getElementById('savedLocations'),
    quakeList: document.getElementById('quakeList'),
    historyList: document.getElementById('historyList'),
    ingestionLogs: document.getElementById('ingestionLogs'),
  };

  function getWeatherMeta(code, isDay = 1) {
    const day = Boolean(isDay);
    if (code === 0) return { label: '맑음', icon: day ? 'sun' : 'moon', theme: day ? 'day-clear' : 'night-clear', effect: 'none' };
    if (code === 1) return { label: '대체로 맑음', icon: day ? 'sun' : 'moon', theme: day ? 'day-clear' : 'night-clear', effect: 'none' };
    if (code === 2) return { label: '구름 조금', icon: day ? 'partly-day' : 'partly-night', theme: day ? 'day-cloudy' : 'night-cloudy', effect: 'none' };
    if (code === 3) return { label: '흐림', icon: 'cloud', theme: day ? 'day-cloudy' : 'night-cloudy', effect: 'none' };
    if (code === 45 || code === 48) return { label: '안개', icon: 'fog', theme: day ? 'day-cloudy' : 'night-cloudy', effect: 'none' };
    if ([51, 53, 55, 56, 57].includes(code)) return { label: '이슬비', icon: 'rain', theme: 'rain', effect: 'rain' };
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { label: '비', icon: 'rain', theme: 'rain', effect: 'rain' };
    if ([71, 73, 75, 77, 85, 86].includes(code)) return { label: '눈', icon: 'snow', theme: 'snow', effect: 'snow' };
    if ([95, 96, 99].includes(code)) return { label: '천둥번개', icon: 'thunder', theme: 'rain', effect: 'rain' };
    return { label: '변화무쌍', icon: 'cloud', theme: day ? 'day-cloudy' : 'night-cloudy', effect: 'none' };
  }

  function getSvgIcon(type) {
    const icons = {
      sun: `
        <svg viewBox="0 0 64 64" fill="none">
          <circle cx="32" cy="32" r="13" fill="#FDE047"/>
          <g stroke="#FDE047" stroke-width="3.2" stroke-linecap="round">
            <line x1="32" y1="6" x2="32" y2="13"/>
            <line x1="32" y1="51" x2="32" y2="58"/>
            <line x1="6" y1="32" x2="13" y2="32"/>
            <line x1="51" y1="32" x2="58" y2="32"/>
            <line x1="13.6" y1="13.6" x2="18.6" y2="18.6"/>
            <line x1="45.4" y1="45.4" x2="50.4" y2="50.4"/>
            <line x1="50.4" y1="13.6" x2="45.4" y2="18.6"/>
            <line x1="18.6" y1="45.4" x2="13.6" y2="50.4"/>
          </g>
        </svg>`,
      moon: `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M41.5 46.5C29.6 46.5 20 36.9 20 25C20 18.7 22.7 13.1 27 9.2C16.7 11.4 9 20.6 9 31.5C9 44.2 19.3 54.5 32 54.5C41.8 54.5 50.2 48.3 53.5 39.6C49.9 44 45.9 46.5 41.5 46.5Z" fill="#E0E7FF"/>
          <circle cx="46" cy="18" r="2.2" fill="#FDE68A"/>
          <circle cx="52" cy="27" r="1.5" fill="#FDE68A"/>
        </svg>`,
      'partly-day': `
        <svg viewBox="0 0 64 64" fill="none">
          <circle cx="24" cy="24" r="10" fill="#FDE047"/>
          <g stroke="#FDE047" stroke-width="2.6" stroke-linecap="round">
            <line x1="24" y1="6" x2="24" y2="10"/>
            <line x1="6" y1="24" x2="10" y2="24"/>
            <line x1="11.3" y1="11.3" x2="14.2" y2="14.2"/>
            <line x1="36.7" y1="11.3" x2="33.8" y2="14.2"/>
          </g>
          <path d="M22 48H47C52 48 56 44 56 39C56 34.4 52.5 30.6 48 30.1C46.5 23.7 40.8 19 34 19C26.3 19 20 25.3 20 33C20 33.4 20 33.8 20.1 34.2C16.1 34.9 13 38.4 13 42.6C13 45.6 15.4 48 22 48Z" fill="#F1F5F9"/>
        </svg>`,
      'partly-night': `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M29 14C23.5 15.2 19.5 20 19.5 25.8C19.5 32.5 25 38 31.7 38C36.6 38 40.8 35.1 42.7 30.9C38.6 31.5 34.3 29.7 31.7 26.1C28.8 22.1 28 17.5 29 14Z" fill="#C7D2FE"/>
          <path d="M22 50H47C52 50 56 46 56 41C56 36.4 52.5 32.6 48 32.1C46.5 25.7 40.8 21 34 21C26.3 21 20 27.3 20 35C20 35.4 20 35.8 20.1 36.2C16.1 36.9 13 40.4 13 44.6C13 47.6 15.4 50 22 50Z" fill="#CBD5E1"/>
        </svg>`,
      cloud: `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M18 46H47C52.5 46 57 41.5 57 36C57 30.9 53.1 26.7 48.1 26.1C46.4 18.6 39.7 13 31.8 13C22.6 13 15 20.5 15 29.8C15 30.3 15 30.8 15.1 31.3C10.5 32.2 7 36.2 7 41C7 43.8 9.2 46 18 46Z" fill="#E2E8F0"/>
        </svg>`,
      fog: `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M18 35H47C51.4 35 55 31.4 55 27C55 22.9 51.9 19.5 47.9 19.1C46.4 13.3 41.1 9 34.8 9C27.4 9 21.4 15 21.4 22.4C21.4 22.7 21.4 23 21.5 23.3C17.2 24 14 27.7 14 32C14 33.7 15.3 35 18 35Z" fill="#CBD5E1"/>
          <g stroke="#E2E8F0" stroke-width="3" stroke-linecap="round" opacity="0.85">
            <line x1="12" y1="42" x2="52" y2="42"/>
            <line x1="16" y1="49" x2="48" y2="49"/>
          </g>
        </svg>`,
      rain: `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M18 39H47C52 39 56 35 56 30C56 25.4 52.5 21.6 48 21.1C46.5 14.7 40.8 10 34 10C26.3 10 20 16.3 20 24C20 24.4 20 24.8 20.1 25.2C16.1 25.9 13 29.4 13 33.6C13 36.6 15.4 39 18 39Z" fill="#CBD5E1"/>
          <g stroke="#7DD3FC" stroke-width="3" stroke-linecap="round">
            <line x1="22" y1="45" x2="19" y2="54"/>
            <line x1="33" y1="45" x2="30" y2="54"/>
            <line x1="44" y1="45" x2="41" y2="54"/>
          </g>
        </svg>`,
      snow: `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M18 39H47C52 39 56 35 56 30C56 25.4 52.5 21.6 48 21.1C46.5 14.7 40.8 10 34 10C26.3 10 20 16.3 20 24C20 24.4 20 24.8 20.1 25.2C16.1 25.9 13 29.4 13 33.6C13 36.6 15.4 39 18 39Z" fill="#E2E8F0"/>
          <g fill="#FFFFFF">
            <circle cx="22" cy="48" r="2.6"/>
            <circle cx="33" cy="52" r="2.6"/>
            <circle cx="44" cy="48" r="2.6"/>
          </g>
        </svg>`,
      thunder: `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M18 37H47C52 37 56 33 56 28C56 23.4 52.5 19.6 48 19.1C46.5 12.7 40.8 8 34 8C26.3 8 20 14.3 20 22C20 22.4 20 22.8 20.1 23.2C16.1 23.9 13 27.4 13 31.6C13 34.6 15.4 37 18 37Z" fill="#94A3B8"/>
          <polygon points="34,37 25,49 32,49 28,59 41,45 34,45" fill="#FDE047"/>
        </svg>`,
    };
    return icons[type] || icons.cloud;
  }

  function formatTemp(celsius) {
    if (celsius === null || celsius === undefined || Number.isNaN(celsius)) return '--';
    const val = state.unit === 'F' ? (celsius * 9) / 5 + 32 : celsius;
    return Math.round(val);
  }

  function formatCoords(lat, lon) {
    const latDir = lat >= 0 ? 'N' : 'S';
    const lonDir = lon >= 0 ? 'E' : 'W';
    return `${Math.abs(lat).toFixed(2)}°${latDir}, ${Math.abs(lon).toFixed(2)}°${lonDir}`;
  }

  function formatLocalTime(isoOrMs) {
    if (!isoOrMs) return '--';
    const d = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(isoOrMs);
    if (Number.isNaN(d.getTime())) return '--';
    return d.toLocaleString('ko-KR', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function windDirectionLabel(deg) {
    const dirs = ['북풍', '북동풍', '동풍', '남동풍', '남풍', '남서풍', '서풍', '북서풍'];
    return dirs[Math.round(deg / 45) % 8];
  }

  function getAirQualitySummary(aqCurrent) {
    const pm25 = aqCurrent?.pm2_5;
    const pm10 = aqCurrent?.pm10;
    const usAqi = aqCurrent?.us_aqi;
    const ozone = aqCurrent?.ozone;

    if (pm25 === null || pm25 === undefined) {
      return { main: '정보 없음', sub: '대기질 관측 대기중' };
    }
    let grade = '좋음';
    if (pm25 > 75) grade = '매우 나쁨';
    else if (pm25 > 35) grade = '나쁨';
    else if (pm25 > 15) grade = '보통';

    const pm10Text = pm10 !== null && pm10 !== undefined ? Math.round(pm10) : '--';
    const aqiText = usAqi !== null && usAqi !== undefined ? `AQI ${Math.round(usAqi)}` : '';
    const o3Text = ozone !== null && ozone !== undefined ? `O₃ ${Math.round(ozone)}` : '';
    const extra = [aqiText, o3Text].filter(Boolean).join(' · ');

    return {
      main: `${Math.round(pm25)} / ${pm10Text} µg/m³`,
      sub: `${grade}${extra ? ` · ${extra}` : ''}`,
    };
  }

  function getUvStatus(uv) {
    if (uv === null || uv === undefined) return '정보 없음';
    if (uv < 3) return '낮음 · 안심';
    if (uv < 6) return '보통 · 선크림 권장';
    if (uv < 8) return '높음 · 모자·선글라스';
    if (uv < 11) return '매우 높음 · 그늘 추천';
    return '위험 · 야외활동 주의';
  }

  function buildJennaTip(current, meta, pm25) {
    if (meta.effect === 'rain') return '제나의 한마디: 비 소식이 있어요. 외출할 때 우산 꼭 챙기세요!';
    if (meta.effect === 'snow') return '제나의 한마디: 눈이 내리고 있어요. 미끄러운 길 조심하세요!';
    if (pm25 !== null && pm25 !== undefined && pm25 > 35) {
      return '제나의 한마디: 미세먼지가 다소 높아요. 마스크를 착용하는 게 좋겠어요.';
    }
    if (current.temperature_2m <= 5) return '제나의 한마디: 공기가 꽤 쌀쌀해요. 두툼한 겉옷으로 따뜻하게 입으세요.';
    if (current.temperature_2m >= 28) return '제나의 한마디: 날씨가 꽤 덥네요! 시원한 물 자주 마시세요.';
    if (current.is_day === 0) return '제나의 한마디: 고요한 밤이에요. 일교차에 감기 조심하세요!';
    return '제나의 한마디: 활동하기 좋은 날씨네요. 오늘도 기분 좋은 하루 보내세요!';
  }

  function applyAtmosphere(meta) {
    els.body.className = `theme-${meta.theme}`;
    els.particles.innerHTML = '';

    if (meta.effect === 'rain') {
      const frag = document.createDocumentFragment();
      for (let i = 0; i < 36; i++) {
        const drop = document.createElement('span');
        drop.className = 'raindrop';
        drop.style.left = `${Math.random() * 100}%`;
        drop.style.animationDuration = `${0.6 + Math.random() * 0.55}s`;
        drop.style.animationDelay = `${Math.random() * 1.2}s`;
        drop.style.opacity = `${0.35 + Math.random() * 0.5}`;
        frag.appendChild(drop);
      }
      els.particles.appendChild(frag);
    } else if (meta.effect === 'snow') {
      const frag = document.createDocumentFragment();
      for (let i = 0; i < 28; i++) {
        const flake = document.createElement('span');
        flake.className = 'snowflake';
        const size = 3 + Math.random() * 5;
        flake.style.width = `${size}px`;
        flake.style.height = `${size}px`;
        flake.style.left = `${Math.random() * 100}%`;
        flake.style.animationDuration = `${3.5 + Math.random() * 4}s`;
        flake.style.animationDelay = `${Math.random() * 3}s`;
        flake.style.opacity = `${0.4 + Math.random() * 0.5}`;
        frag.appendChild(flake);
      }
      els.particles.appendChild(frag);
    }
  }

  function showStatus(message, isError = false) {
    els.statusMessage.textContent = message;
    els.statusBanner.classList.toggle('is-error', isError);
    els.statusBanner.classList.remove('hidden');
  }

  function hideStatus() {
    els.statusBanner.classList.add('hidden');
  }

  function setLoading(isLoading, message = '백엔드에서 데이터를 조회하는 중입니다...') {
    if (isLoading) {
      els.loadingText.textContent = message;
      els.loadingState.classList.remove('hidden');
      els.weatherContent.classList.add('hidden');
    } else {
      els.loadingState.classList.add('hidden');
      els.weatherContent.classList.remove('hidden');
    }
  }

  async function fetchBackendOverview() {
    const [locRes, logRes] = await Promise.all([
      fetch('/api/locations').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/ingestion-logs').then((r) => (r.ok ? r.json() : null)),
    ]);
    if (locRes) {
      state.savedLocations = locRes.locations || [];
      if (locRes.stats) state.stats = locRes.stats;
    }
    if (logRes) {
      state.ingestionLogs = logRes.logs || [];
      if (logRes.stats) state.stats = logRes.stats;
    }
  }

  async function loadFromStaticFallback(lat, lon, name, source, bannerMsg) {
    state.backendMode = 'static-fallback';
    state.cacheStatus = '정적 스냅샷 + 오픈API';

    // Load pre-ingested snapshot if available
    let snapshot = null;
    try {
      const snapRes = await fetch('data/snapshot.json');
      if (snapRes.ok) snapshot = await snapRes.json();
    } catch {
      // ignore
    }

    const weatherUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m,surface_pressure` +
      `&hourly=temperature_2m,weather_code,precipitation_probability,is_day` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,uv_index_max&timezone=auto`;
    const aqUrl =
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}` +
      `&current=pm10,pm2_5,us_aqi,ozone,nitrogen_dioxide&timezone=auto`;
    const elevUrl =
      `https://api.open-meteo.com/v1/elevation?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}`;

    const [wRes, aqRes, elevRes] = await Promise.all([
      fetch(weatherUrl),
      fetch(aqUrl).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(elevUrl).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);

    if (!wRes.ok) throw new Error('기상 데이터 조회 실패');
    state.weather = await wRes.json();
    state.airQuality = aqRes;
    state.elevationM = elevRes?.elevation?.[0] ?? null;
    state.locationName = name || `위도 ${lat.toFixed(2)}, 경도 ${lon.toFixed(2)}`;
    state.source = source;
    state.savedLocations = snapshot?.locations || [];
    state.earthquakes = snapshot?.earthquakes || [];
    state.ingestionLogs = snapshot?.ingestion_logs || [];
    state.history = [];
    state.stats = snapshot?.stats || null;

    if (bannerMsg) showStatus(bannerMsg, false);
    renderAll();
    setLoading(false);
  }

  async function loadWeatherForCoords(lat, lon, options = {}) {
    const {
      name = null,
      source = 'gps',
      refresh = false,
      showFallbackBanner = false,
      bannerMsg = '',
    } = options;

    state.coords = { lat, lon };
    state.source = source;
    setLoading(true, refresh ? '공식 API에서 새 데이터를 수집해 DB에 적재하는 중...' : '백엔드 DB 및 공식 기상 데이터를 조회하는 중...');

    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      source,
      refresh: refresh ? '1' : '0',
    });
    if (name) params.set('name', name);

    try {
      const res = await fetch(`/api/weather?${params.toString()}`);
      if (!res.ok) throw new Error(`Backend HTTP ${res.status}`);
      const payload = await res.json();

      state.backendMode = 'backend';
      state.weather = payload.weather;
      state.airQuality = payload.air_quality;
      state.elevationM = payload.elevation_m ?? payload.location?.elevation_m ?? null;
      state.locationMeta = payload.location;
      state.locationName = payload.location?.display_name || name || `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
      state.cacheStatus = payload.cache_status === 'fresh_ingested' ? '신규 수집 → DB 적재' : 'SQLite DB 캐시 적중';
      state.history = payload.history || [];
      state.earthquakes = payload.earthquakes || [];
      state.stats = payload.stats || null;

      await fetchBackendOverview();

      if (showFallbackBanner && bannerMsg) showStatus(bannerMsg, false);
      else if (source === 'gps') hideStatus();

      renderAll();
      setLoading(false);
    } catch (backendErr) {
      // Static GitHub Pages or file:// fallback
      try {
        await loadFromStaticFallback(
          lat,
          lon,
          name,
          source,
          bannerMsg || '백엔드 서버 미연결 상태라 정적 적재 스냅샷 + 오픈API 모드로 동작 중입니다.'
        );
      } catch (fallbackErr) {
        setLoading(false);
        els.weatherContent.classList.add('hidden');
        showStatus(`데이터를 불러오지 못했어요: ${fallbackErr.message || backendErr.message}`, true);
      }
    }
  }

  function renderAll() {
    renderBackendBar();
    renderWeather();
    renderSavedLocations();
    renderEarthquakes();
    renderHistory();
    renderIngestionLogs();
  }

  function renderBackendBar() {
    const isBackend = state.backendMode === 'backend';
    els.dataModeBadge.textContent = isBackend ? 'Python + SQLite 백엔드 연결됨' : '정적 스냅샷 + 오픈API 폴백';
    els.dataModeBadge.classList.toggle('is-fallback', !isBackend);
    els.cacheStatusBadge.textContent = state.cacheStatus || '--';

    els.statLocations.textContent = state.stats ? `${state.stats.locations_count}곳` : '-';
    els.statSnapshots.textContent = state.stats ? `${state.stats.snapshots_count}건` : '-';
    els.statQuakes.textContent = state.stats ? `${state.stats.earthquakes_count}건` : '-';
  }

  function renderWeather() {
    const data = state.weather;
    if (!data) return;

    const current = data.current;
    const daily = data.daily;
    const hourly = data.hourly;
    const meta = getWeatherMeta(current.weather_code, current.is_day);
    const pm25 = state.airQuality?.current?.pm2_5 ?? null;

    applyAtmosphere(meta);

    const badgeLabels = {
      gps: '내 GPS 위치',
      search: '검색된 위치',
      quick: '선택된 도시',
      preset: 'DB 적재 도시',
      fallback: '기본 위치 (서울)',
    };
    els.locationSourceBadge.textContent = badgeLabels[state.source] || '위치';
    els.coordsText.textContent = formatCoords(state.coords.lat, state.coords.lon);
    els.elevationText.textContent =
      state.elevationM !== null && state.elevationM !== undefined
        ? `해발 ${Math.round(state.elevationM)} m`
        : '해발 -- m';
    els.locationName.textContent = state.locationName;

    const syncTime = state.locationMeta?.last_synced_at
      ? formatLocalTime(state.locationMeta.last_synced_at)
      : new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    els.updatedAt.textContent = `최근 DB 적재: ${syncTime} (${data.timezone_abbreviation || ''})`;

    els.currentTemp.textContent = `${formatTemp(current.temperature_2m)}°`;
    els.conditionLabel.textContent = meta.label;
    els.highLowTemp.textContent = `최고 ${formatTemp(daily.temperature_2m_max[0])}° / 최저 ${formatTemp(daily.temperature_2m_min[0])}°`;
    els.heroIcon.innerHTML = getSvgIcon(meta.icon);
    els.jennaTip.textContent = buildJennaTip(current, meta, pm25);

    els.feelsLike.textContent = `${formatTemp(current.apparent_temperature)}°`;
    const tempDiff = Math.round(current.apparent_temperature - current.temperature_2m);
    els.feelsLikeSub.textContent = tempDiff === 0 ? '실제 기온과 비슷함' : tempDiff > 0 ? `실제보다 ${tempDiff}° 높게 느껴짐` : `실제보다 ${Math.abs(tempDiff)}° 낮게 느껴짐`;

    els.humidity.textContent = `${Math.round(current.relative_humidity_2m)}%`;
    els.humiditySub.textContent = current.relative_humidity_2m >= 75 ? '다소 습한 편' : current.relative_humidity_2m <= 35 ? '건조한 편' : '쾌적한 습도';

    els.windSpeed.textContent = `${current.wind_speed_10m.toFixed(1)} km/h`;
    els.windSub.textContent = `${windDirectionLabel(current.wind_direction_10m)} · 강수 ${current.precipitation} mm`;

    const aqSummary = getAirQualitySummary(state.airQuality?.current);
    els.airQuality.textContent = aqSummary.main;
    els.airQualitySub.textContent = aqSummary.sub;

    const todayUv = daily.uv_index_max?.[0] ?? null;
    els.uvIndex.textContent = todayUv !== null ? todayUv.toFixed(1) : '--';
    els.uvSub.textContent = getUvStatus(todayUv);

    const sunriseTime = daily.sunrise?.[0]?.split('T')[1] || '--:--';
    const sunsetTime = daily.sunset?.[0]?.split('T')[1] || '--:--';
    els.sunTimes.textContent = `${sunriseTime} / ${sunsetTime}`;
    els.pressureSub.textContent = `기압 ${Math.round(current.surface_pressure)} hPa`;

    renderHourly(hourly, current.time);
    renderDaily(daily);
  }

  function renderHourly(hourly, currentTimeStr) {
    els.hourlyStrip.innerHTML = '';
    const times = hourly.time || [];
    let startIdx = times.findIndex((t) => t >= currentTimeStr);
    if (startIdx < 0) startIdx = 0;

    const frag = document.createDocumentFragment();
    const limit = Math.min(startIdx + 24, times.length);

    for (let i = startIdx; i < limit; i++) {
      const item = document.createElement('div');
      item.className = 'hour-item' + (i === startIdx ? ' is-now' : '');

      const timeEl = document.createElement('span');
      timeEl.className = 'hour-time';
      const hourNum = times[i].split('T')[1]?.slice(0, 2) || '--';
      timeEl.textContent = i === startIdx ? '지금' : `${Number(hourNum)}시`;

      const iconEl = document.createElement('div');
      iconEl.className = 'hour-icon';
      const hMeta = getWeatherMeta(hourly.weather_code[i], hourly.is_day[i]);
      iconEl.innerHTML = getSvgIcon(hMeta.icon);

      const popEl = document.createElement('span');
      popEl.className = 'hour-pop';
      const pop = hourly.precipitation_probability?.[i] ?? 0;
      popEl.textContent = pop >= 10 ? `${pop}%` : '';

      const tempEl = document.createElement('span');
      tempEl.className = 'hour-temp';
      tempEl.textContent = `${formatTemp(hourly.temperature_2m[i])}°`;

      item.append(timeEl, iconEl, popEl, tempEl);
      frag.appendChild(item);
    }
    els.hourlyStrip.appendChild(frag);
  }

  function renderDaily(daily) {
    els.dailyList.innerHTML = '';
    const dates = daily.time || [];
    const mins = daily.temperature_2m_min || [];
    const maxs = daily.temperature_2m_max || [];
    const weekMin = Math.min(...mins);
    const weekMax = Math.max(...maxs);
    const span = Math.max(weekMax - weekMin, 1);
    const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
    const frag = document.createDocumentFragment();

    dates.forEach((dateStr, idx) => {
      const row = document.createElement('div');
      row.className = 'day-row';

      const dateObj = new Date(`${dateStr}T00:00:00`);
      const nameEl = document.createElement('span');
      nameEl.className = 'day-name';
      nameEl.textContent = idx === 0 ? '오늘' : idx === 1 ? '내일' : `${weekdays[dateObj.getDay()]}요일`;

      const meta = getWeatherMeta(daily.weather_code[idx], 1);
      const iconEl = document.createElement('div');
      iconEl.className = 'day-icon';
      iconEl.innerHTML = getSvgIcon(meta.icon);

      const condEl = document.createElement('span');
      condEl.className = 'day-cond';
      condEl.textContent = meta.label;

      const popEl = document.createElement('span');
      popEl.className = 'day-pop';
      const pop = daily.precipitation_probability_max?.[idx] ?? 0;
      popEl.textContent = pop >= 10 ? `💧${pop}%` : '';

      const rangeWrap = document.createElement('div');
      rangeWrap.className = 'temp-range-wrap';

      const minEl = document.createElement('span');
      minEl.className = 'day-min';
      minEl.textContent = `${formatTemp(mins[idx])}°`;

      const track = document.createElement('div');
      track.className = 'range-track';

      const fill = document.createElement('div');
      fill.className = 'range-fill';
      fill.style.left = `${((mins[idx] - weekMin) / span) * 100}%`;
      fill.style.width = `${Math.max(((maxs[idx] - mins[idx]) / span) * 100, 8)}%`;
      track.appendChild(fill);

      const maxEl = document.createElement('span');
      maxEl.className = 'day-max';
      maxEl.textContent = `${formatTemp(maxs[idx])}°`;

      rangeWrap.append(minEl, track, maxEl);
      row.append(nameEl, iconEl, condEl, popEl, rangeWrap);
      frag.appendChild(row);
    });

    els.dailyList.appendChild(frag);
  }

  function renderSavedLocations() {
    els.savedLocations.innerHTML = '';
    if (!state.savedLocations.length) {
      const p = document.createElement('p');
      p.className = 'empty-note';
      p.textContent = '아직 적재된 지역이 없습니다.';
      els.savedLocations.appendChild(p);
      return;
    }

    const frag = document.createDocumentFragment();
    state.savedLocations.forEach((loc) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isActive = state.locationMeta && state.locationMeta.id === loc.id;
      btn.className = 'loc-chip-card' + (isActive ? ' is-active' : '');

      const top = document.createElement('div');
      top.className = 'loc-chip-top';

      const nameEl = document.createElement('span');
      nameEl.className = 'loc-chip-name';
      nameEl.textContent = loc.display_name;

      const tempEl = document.createElement('span');
      tempEl.className = 'loc-chip-temp';
      tempEl.textContent = loc.temperature_c !== null && loc.temperature_c !== undefined ? `${formatTemp(loc.temperature_c)}°` : '--°';

      top.append(nameEl, tempEl);

      const metaEl = document.createElement('span');
      metaEl.className = 'loc-chip-meta';
      const wMeta = getWeatherMeta(loc.weather_code, loc.is_day ?? 1);
      const elevStr = loc.elevation_m !== null && loc.elevation_m !== undefined ? `${Math.round(loc.elevation_m)}m` : '-';
      metaEl.textContent = `${wMeta.label} · 고도 ${elevStr} · 스냅샷 ${loc.snapshot_count || 1}회`;

      btn.append(top, metaEl);
      btn.addEventListener('click', () => {
        hideStatus();
        loadWeatherForCoords(loc.lat, loc.lon, { name: loc.display_name, source: 'preset' });
      });

      frag.appendChild(btn);
    });
    els.savedLocations.appendChild(frag);
  }

  function renderEarthquakes() {
    els.quakeList.innerHTML = '';
    if (!state.earthquakes.length) {
      const p = document.createElement('p');
      p.className = 'empty-note';
      p.textContent = '적재된 USGS 지진 데이터가 없습니다.';
      els.quakeList.appendChild(p);
      return;
    }

    const frag = document.createDocumentFragment();
    state.earthquakes.forEach((q) => {
      const row = document.createElement('div');
      row.className = 'quake-item';

      const left = document.createElement('div');
      left.className = 'quake-left';

      const mag = Number(q.magnitude || 0);
      const badge = document.createElement('span');
      badge.className = 'mag-badge' + (mag >= 5.5 ? ' is-high' : mag >= 4.0 ? ' is-mod' : '');
      badge.textContent = `M ${mag.toFixed(1)}`;

      const place = document.createElement('span');
      place.className = 'quake-place';
      place.title = q.place;
      place.textContent = q.place;

      left.append(badge, place);

      const meta = document.createElement('span');
      meta.className = 'quake-meta';
      const dist = q.distance_km !== undefined ? `${Math.round(q.distance_km).toLocaleString()}km · ` : '';
      meta.textContent = `${dist}${formatLocalTime(q.event_time_ms)}`;

      row.append(left, meta);
      frag.appendChild(row);
    });
    els.quakeList.appendChild(frag);
  }

  function renderHistory() {
    els.historyList.innerHTML = '';
    if (!state.history.length) {
      const p = document.createElement('p');
      p.className = 'empty-note';
      p.textContent = '백엔드 연결 시 이 지역의 누적 관측 이력이 표시됩니다.';
      els.historyList.appendChild(p);
      return;
    }

    const frag = document.createDocumentFragment();
    state.history.forEach((h) => {
      const row = document.createElement('div');
      row.className = 'history-item';

      const left = document.createElement('span');
      const wMeta = getWeatherMeta(h.weather_code, 1);
      left.textContent = `${formatLocalTime(h.fetched_at)} · ${wMeta.label} ${formatTemp(h.temperature_c)}°`;

      const right = document.createElement('span');
      right.className = 'history-meta';
      const pm = h.pm25 !== null && h.pm25 !== undefined ? `PM2.5 ${Math.round(h.pm25)}` : 'PM2.5 -';
      right.textContent = `습도 ${Math.round(h.humidity || 0)}% · ${pm}`;

      row.append(left, right);
      frag.appendChild(row);
    });
    els.historyList.appendChild(frag);
  }

  function renderIngestionLogs() {
    els.ingestionLogs.innerHTML = '';
    if (!state.ingestionLogs.length) {
      const p = document.createElement('p');
      p.className = 'empty-note';
      p.textContent = '수집 이력이 없습니다.';
      els.ingestionLogs.appendChild(p);
      return;
    }

    const frag = document.createDocumentFragment();
    state.ingestionLogs.forEach((log) => {
      const row = document.createElement('div');
      row.className = 'log-item';

      const left = document.createElement('div');
      left.className = 'quake-left';

      const status = document.createElement('span');
      status.className = 'log-status' + (log.status !== 'ok' ? ' is-error' : '');
      status.textContent = log.status;

      const msg = document.createElement('span');
      msg.className = 'quake-place';
      msg.textContent = `${log.source_name}: ${log.message || ''}`;

      left.append(status, msg);

      const meta = document.createElement('span');
      meta.className = 'log-meta';
      meta.textContent = `${log.records_written}건 · ${log.duration_ms}ms`;

      row.append(left, meta);
      frag.appendChild(row);
    });
    els.ingestionLogs.appendChild(frag);
  }

  function requestBrowserLocation() {
    if (!('geolocation' in navigator)) {
      loadWeatherForCoords(DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lon, {
        name: DEFAULT_LOCATION.name,
        source: 'fallback',
        showFallbackBanner: true,
        bannerMsg: '이 브라우저는 위치 서비스를 지원하지 않아 서울 데이터를 표시하고 있어요.',
      });
      return;
    }

    els.locateBtn.classList.add('locating');
    setLoading(true, '브라우저의 현재 위치를 확인하는 중입니다...');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        els.locateBtn.classList.remove('locating');
        loadWeatherForCoords(pos.coords.latitude, pos.coords.longitude, { source: 'gps' });
      },
      (err) => {
        els.locateBtn.classList.remove('locating');
        let reason = '위치 정보를 가져오지 못해 서울 데이터를 먼저 보여드려요.';
        if (err.code === err.PERMISSION_DENIED) {
          reason = '위치 권한이 거부되어 서울 데이터를 표시 중입니다. 아래 도시를 선택하거나 검색해 보세요.';
        } else if (err.code === err.TIMEOUT) {
          reason = '위치 확인 시간이 초과되어 서울 데이터를 먼저 보여드려요.';
        }
        loadWeatherForCoords(DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lon, {
          name: DEFAULT_LOCATION.name,
          source: 'fallback',
          showFallbackBanner: true,
          bannerMsg: reason,
        });
      },
      { enableHighAccuracy: false, timeout: 9000, maximumAge: 300000 }
    );
  }

  async function searchCities(query) {
    if (!query || query.trim().length < 1) {
      els.searchResults.classList.add('hidden');
      els.searchResults.innerHTML = '';
      return;
    }

    try {
      let results = [];
      if (state.backendMode === 'backend') {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
        if (res.ok) {
          const data = await res.json();
          results = data.results || [];
        }
      } else {
        const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query.trim())}&count=6&language=ko&format=json`;
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          results = data.results || [];
        }
      }

      els.searchResults.innerHTML = '';
      if (results.length === 0) {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.disabled = true;
        btn.textContent = '검색 결과가 없습니다';
        li.appendChild(btn);
        els.searchResults.appendChild(li);
        els.searchResults.classList.remove('hidden');
        return;
      }

      const frag = document.createDocumentFragment();
      results.forEach((place) => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'option');

        const titleSpan = document.createElement('span');
        titleSpan.textContent = place.name;

        const subSpan = document.createElement('span');
        subSpan.className = 'search-sub';
        subSpan.textContent = [place.admin1, place.country].filter(Boolean).join(', ');

        btn.append(titleSpan, subSpan);
        btn.addEventListener('click', () => {
          els.searchResults.classList.add('hidden');
          els.searchInput.value = '';
          const fullName = [place.admin1, place.name].filter(Boolean);
          const displayName = [...new Set(fullName)].join(' ') || place.name;
          hideStatus();
          loadWeatherForCoords(place.latitude, place.longitude, {
            name: displayName,
            source: 'search',
          });
        });

        li.appendChild(btn);
        frag.appendChild(li);
      });

      els.searchResults.appendChild(frag);
      els.searchResults.classList.remove('hidden');
    } catch {
      // Ignore search error
    }
  }

  // Event Listeners
  els.locateBtn.addEventListener('click', requestBrowserLocation);

  els.syncBtn.addEventListener('click', async () => {
    if (!state.coords) return;
    if (state.backendMode !== 'backend') {
      await loadWeatherForCoords(state.coords.lat, state.coords.lon, {
        name: state.locationName,
        source: state.source,
        refresh: true,
      });
      return;
    }

    els.syncBtn.disabled = true;
    els.syncBtn.textContent = '수집 중...';
    try {
      await fetch('/api/ingest/presets', { method: 'POST' });
      await loadWeatherForCoords(state.coords.lat, state.coords.lon, {
        name: state.locationName,
        source: state.source,
        refresh: true,
      });
    } finally {
      els.syncBtn.disabled = false;
      els.syncBtn.textContent = '재수집';
    }
  });

  els.unitToggleBtn.addEventListener('click', () => {
    state.unit = state.unit === 'C' ? 'F' : 'C';
    els.unitToggleBtn.textContent = `°${state.unit}`;
    renderWeather();
    renderSavedLocations();
    renderHistory();
  });

  els.quickCities.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    hideStatus();
    loadWeatherForCoords(Number(chip.dataset.lat), Number(chip.dataset.lon), {
      name: chip.dataset.name,
      source: 'quick',
    });
  });

  els.searchInput.addEventListener('input', (e) => {
    clearTimeout(state.searchTimer);
    const val = e.target.value;
    state.searchTimer = setTimeout(() => searchCities(val), 280);
  });

  els.searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      els.searchResults.classList.add('hidden');
    }
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-box')) {
      els.searchResults.classList.add('hidden');
    }
  });

  // Boot
  requestBrowserLocation();
})();
