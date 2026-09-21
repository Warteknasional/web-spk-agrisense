/**
 * weather.js — Open-Meteo API Integration
 * 
 * Fetches current weather data (temperature, humidity, rain) based on
 * plot coordinates. Results are cached per coordinate pair to minimize API calls.
 * Open-Meteo is free, no API key required.
 */

// Cache weather results by coordinate key
const weatherCache = new Map();
const CACHE_TTL = 30 * 60 * 1000; // 30 minutes

/**
 * Fetch weather data from Open-Meteo for given coordinates.
 * Returns current conditions + 7-day forecast aggregates.
 * 
 * @param {number} lat - Latitude
 * @param {number} lon - Longitude
 * @returns {Promise<Object>} Weather data
 */
export async function fetchWeather(lat, lon) {
  const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  
  // Check cache
  if (weatherCache.has(cacheKey)) {
    const cached = weatherCache.get(cacheKey);
    if (Date.now() - cached.fetchedAt < CACHE_TTL) {
      return cached.data;
    }
  }

  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    hourly: 'temperature_2m,relative_humidity_2m,rain,precipitation',
    current: 'temperature_2m,relative_humidity_2m,rain,weather_code,wind_speed_10m',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum',
    timezone: 'Asia/Jakarta',
    forecast_days: '7'
  });

  const url = `https://api.open-meteo.com/v1/forecast?${params}`;

  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Open-Meteo API error: HTTP ${response.status}`);
    }

    const raw = await response.json();
    const data = transformWeatherData(raw);

    // Cache the result
    weatherCache.set(cacheKey, { data, fetchedAt: Date.now() });
    
    return data;
  } catch (error) {
    console.error('Weather fetch failed:', error);
    // Return fallback data on error (don't crash the dashboard)
    return getFallbackWeather();
  }
}

/**
 * Transform raw Open-Meteo response into a clean structure.
 */
function transformWeatherData(raw) {
  const current = raw.current || {};
  const daily = raw.daily || {};
  const hourly = raw.hourly || {};

  // Current conditions
  const currentWeather = {
    temperature: current.temperature_2m ?? '--',
    humidity: current.relative_humidity_2m ?? '--',
    rain: current.rain ?? 0,
    windSpeed: current.wind_speed_10m ?? '--',
    weatherCode: current.weather_code ?? 0,
    description: getWeatherDescription(current.weather_code),
    icon: getWeatherIcon(current.weather_code)
  };

  // 7-day forecast summary
  const forecast = [];
  if (daily.time) {
    daily.time.forEach((date, i) => {
      forecast.push({
        date,
        tempMax: daily.temperature_2m_max?.[i] ?? '--',
        tempMin: daily.temperature_2m_min?.[i] ?? '--',
        precipitation: daily.precipitation_sum?.[i] ?? 0
      });
    });
  }

  // Compute average hourly humidity for SPK input
  let avgHumidity = '--';
  if (hourly.relative_humidity_2m && hourly.relative_humidity_2m.length > 0) {
    const validValues = hourly.relative_humidity_2m.filter(v => v !== null);
    if (validValues.length > 0) {
      avgHumidity = +(validValues.reduce((a, b) => a + b, 0) / validValues.length).toFixed(1);
    }
  }

  // Compute average temperature for disease risk assessment
  let avgTemp = '--';
  if (hourly.temperature_2m && hourly.temperature_2m.length > 0) {
    const validValues = hourly.temperature_2m.filter(v => v !== null);
    if (validValues.length > 0) {
      avgTemp = +(validValues.reduce((a, b) => a + b, 0) / validValues.length).toFixed(1);
    }
  }

  // Total precipitation over forecast period
  let totalPrecip = 0;
  if (daily.precipitation_sum) {
    totalPrecip = daily.precipitation_sum.reduce((a, b) => a + (b || 0), 0);
  }

  // Disease risk: high humidity + warm temp → fungal risk
  const fungalRisk = evaluateFungalRisk(avgHumidity, avgTemp);

  return {
    current: currentWeather,
    forecast,
    avgHumidity,
    avgTemperature: avgTemp,
    totalPrecipitation: +totalPrecip.toFixed(1),
    fungalRisk,
    // Raw hourly data for charts
    hourly: {
      time: hourly.time || [],
      temperature: hourly.temperature_2m || [],
      humidity: hourly.relative_humidity_2m || []
    }
  };
}

/**
 * Evaluate fungal disease risk based on humidity and temperature.
 * High humidity (>85%) + warm temperature (20-30°C) = elevated risk.
 * 
 * @returns {{level: string, label: string, badgeClass: string}}
 */
function evaluateFungalRisk(humidity, temperature) {
  if (humidity === '--' || temperature === '--') {
    return { level: 'unknown', label: 'Data Cuaca Tidak Tersedia', badgeClass: '' };
  }

  if (humidity > 85 && temperature >= 20 && temperature <= 30) {
    return { level: 'high', label: 'Risiko Jamur Tinggi', badgeClass: 'badge--danger' };
  }
  if (humidity > 75 && temperature >= 18 && temperature <= 32) {
    return { level: 'medium', label: 'Risiko Jamur Sedang', badgeClass: 'badge--warning' };
  }
  return { level: 'low', label: 'Risiko Jamur Rendah', badgeClass: 'badge--good' };
}

/**
 * Map WMO weather codes to descriptions (Indonesian).
 */
function getWeatherDescription(code) {
  const codes = {
    0: 'Cerah',
    1: 'Sebagian Cerah', 2: 'Berawan Sebagian', 3: 'Berawan',
    45: 'Berkabut', 48: 'Berkabut Tebal',
    51: 'Gerimis Ringan', 53: 'Gerimis', 55: 'Gerimis Lebat',
    61: 'Hujan Ringan', 63: 'Hujan Sedang', 65: 'Hujan Lebat',
    71: 'Salju Ringan', 73: 'Salju', 75: 'Salju Lebat',
    80: 'Hujan Singkat', 81: 'Hujan Sedang', 82: 'Hujan Deras',
    95: 'Badai Petir', 96: 'Badai + Hujan Es', 99: 'Badai + Hujan Es Lebat'
  };
  return codes[code] || 'Tidak Diketahui';
}

/**
 * Map WMO weather codes to emoji icons.
 */
function getWeatherIcon(code) {
  if (code === 0) return '☀️';
  if (code <= 3) return '⛅';
  if (code <= 48) return '🌫️';
  if (code <= 55) return '🌦️';
  if (code <= 65) return '🌧️';
  if (code <= 75) return '🌨️';
  if (code <= 82) return '🌧️';
  if (code >= 95) return '⛈️';
  return '🌤️';
}

/**
 * Fallback weather data if API call fails.
 */
function getFallbackWeather() {
  return {
    current: {
      temperature: '--',
      humidity: '--',
      rain: 0,
      windSpeed: '--',
      weatherCode: 0,
      description: 'Data tidak tersedia',
      icon: '❓'
    },
    forecast: [],
    avgHumidity: '--',
    avgTemperature: '--',
    totalPrecipitation: 0,
    fungalRisk: { level: 'unknown', label: 'Data Cuaca Tidak Tersedia', badgeClass: '' },
    hourly: { time: [], temperature: [], humidity: [] }
  };
}

/**
 * Render weather card HTML into a container.
 * @param {Object} weather - Weather data from fetchWeather()
 * @param {HTMLElement} container - DOM element to render into
 */
export function renderWeatherCard(weather, container) {
  if (!container) return;

  const { current, avgHumidity, totalPrecipitation, fungalRisk } = weather;

  container.innerHTML = `
    <div class="weather-card">
      <div class="weather-card__header">
        <div class="weather-card__title">🌦️ Kondisi Cuaca Saat Ini</div>
        ${fungalRisk.level !== 'unknown' 
          ? `<span class="summary-card__badge ${fungalRisk.badgeClass}">${fungalRisk.label}</span>`
          : ''}
      </div>
      <div class="weather-grid">
        <div class="weather-item">
          <div class="weather-item__icon">${current.icon}</div>
          <div class="weather-item__value">${current.temperature}°C</div>
          <div class="weather-item__label">Suhu Udara</div>
        </div>
        <div class="weather-item">
          <div class="weather-item__icon">💧</div>
          <div class="weather-item__value">${current.humidity}%</div>
          <div class="weather-item__label">Kelembapan Udara</div>
        </div>
        <div class="weather-item">
          <div class="weather-item__icon">🌧️</div>
          <div class="weather-item__value">${totalPrecipitation} mm</div>
          <div class="weather-item__label">Curah Hujan (7 hari)</div>
        </div>
        <div class="weather-item">
          <div class="weather-item__icon">💨</div>
          <div class="weather-item__value">${current.windSpeed} km/h</div>
          <div class="weather-item__label">Kecepatan Angin</div>
        </div>
        <div class="weather-item">
          <div class="weather-item__icon">📊</div>
          <div class="weather-item__value">${avgHumidity}%</div>
          <div class="weather-item__label">Rata-rata Kelembapan</div>
        </div>
        <div class="weather-item">
          <div class="weather-item__icon">${current.icon}</div>
          <div class="weather-item__value" style="font-size: 0.9rem;">${current.description}</div>
          <div class="weather-item__label">Kondisi</div>
        </div>
      </div>
    </div>
  `;
}
