/**
 * charts.js — Chart.js Trend Graphs
 * 
 * Renders time-series line charts for each sensor parameter
 * using Chart.js 4 with date-fns adapter for time axis.
 */

// Store Chart instances so we can destroy before re-rendering
const chartInstances = {};

// Chart color palette
const CHART_COLORS = {
  soil_moisture:   { border: '#2ecc71', bg: 'rgba(46, 204, 113, 0.15)' },
  ph:              { border: '#3498db', bg: 'rgba(52, 152, 219, 0.15)' },
  light_intensity: { border: '#f39c12', bg: 'rgba(243, 156, 18, 0.15)' },
  temperature:     { border: '#e74c3c', bg: 'rgba(231, 76, 60, 0.15)' },
  humidity:        { border: '#9b59b6', bg: 'rgba(155, 89, 182, 0.15)' }
};

// Chart.js default styling for dark theme
const CHART_DEFAULTS = {
  responsive: true,
  maintainAspectRatio: false,
  interaction: {
    mode: 'index',
    intersect: false
  },
  plugins: {
    legend: {
      display: true,
      position: 'top',
      labels: {
        color: '#8fa89a',
        font: { family: 'Inter', size: 12 },
        usePointStyle: true,
        padding: 16
      }
    },
    tooltip: {
      backgroundColor: 'rgba(15, 30, 20, 0.9)',
      titleColor: '#e8f0eb',
      bodyColor: '#8fa89a',
      borderColor: 'rgba(46, 204, 113, 0.2)',
      borderWidth: 1,
      cornerRadius: 8,
      padding: 12,
      titleFont: { family: 'Inter', weight: '600' },
      bodyFont: { family: 'Inter' },
      displayColors: true
    }
  },
  scales: {
    x: {
      type: 'time',
      time: {
        tooltipFormat: 'dd MMM yyyy HH:mm',
        displayFormats: {
          hour: 'HH:mm',
          day: 'dd MMM',
          week: 'dd MMM'
        }
      },
      grid: {
        color: 'rgba(46, 204, 113, 0.05)',
        drawBorder: false
      },
      ticks: {
        color: '#5a7466',
        font: { family: 'Inter', size: 11 },
        maxRotation: 45
      }
    },
    y: {
      grid: {
        color: 'rgba(46, 204, 113, 0.05)',
        drawBorder: false
      },
      ticks: {
        color: '#5a7466',
        font: { family: 'Inter', size: 11 }
      }
    }
  },
  elements: {
    line: {
      tension: 0.3,
      borderWidth: 2
    },
    point: {
      radius: 3,
      hoverRadius: 6,
      hitRadius: 10
    }
  },
  animation: {
    duration: 800,
    easing: 'easeOutQuart'
  }
};

/**
 * Render all trend charts for sensor data.
 * @param {Object[]} data - Parsed sensor data (filtered or full)
 * @param {string} containerId - DOM element ID for chart grid
 * @param {Object|null} weatherData - Weather data from Open-Meteo (for temp/humidity charts)
 */
export function renderCharts(data, containerId, weatherData = null) {
  const container = document.getElementById(containerId);
  if (!container) return;

  // Destroy existing charts
  Object.values(chartInstances).forEach(chart => chart.destroy());
  Object.keys(chartInstances).forEach(key => delete chartInstances[key]);

  if (!data || data.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">📈</div>
        <div class="empty-state__text">Belum ada data untuk grafik</div>
        <div class="empty-state__hint">Upload file CSV terlebih dahulu.</div>
      </div>
    `;
    return;
  }

  // Group data by plot for multi-series
  const plots = groupByPlot(data);
  const plotIds = Object.keys(plots);

  container.innerHTML = `
    <div class="charts-grid">
      <div class="chart-card">
        <div class="chart-card__title">🌡️ Kelembapan Tanah (%)</div>
        <div style="height: 280px;"><canvas id="chartMoisture"></canvas></div>
      </div>
      <div class="chart-card">
        <div class="chart-card__title">⚗️ pH Tanah</div>
        <div style="height: 280px;"><canvas id="chartPH"></canvas></div>
      </div>
      <div class="chart-card">
        <div class="chart-card__title">☀️ Intensitas Cahaya (lux)</div>
        <div style="height: 280px;"><canvas id="chartLight"></canvas></div>
      </div>
      <div class="chart-card">
        <div class="chart-card__title">🌦️ Cuaca (Suhu & Kelembapan Udara)</div>
        <div style="height: 280px;"><canvas id="chartWeather"></canvas></div>
      </div>
    </div>
  `;

  // Render each chart
  renderSensorChart('chartMoisture', plots, 'soil_moisture', 'Kelembapan (%)', plotIds);
  renderSensorChart('chartPH', plots, 'ph', 'pH', plotIds);
  renderSensorChart('chartLight', plots, 'light_intensity', 'Intensitas (lux)', plotIds);
  renderWeatherChart('chartWeather', weatherData);
}

/**
 * Render a single sensor parameter chart with per-plot series.
 */
function renderSensorChart(canvasId, plotGroups, field, yLabel, plotIds) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;

  // Generate unique colors for each plot
  const plotColors = generatePlotColors(plotIds.length);

  const datasets = plotIds.map((plotId, idx) => {
    const rows = plotGroups[plotId];
    const dataPoints = rows.map(row => ({
      x: new Date(row.timestamp),
      y: row[field]
    }));

    return {
      label: plotId,
      data: dataPoints,
      borderColor: plotColors[idx].border,
      backgroundColor: plotColors[idx].bg,
      fill: plotIds.length === 1, // Fill only if single plot
      pointBackgroundColor: plotColors[idx].border
    };
  });

  // Add reference lines for optimal range hints
  const annotations = getAnnotations(field);

  const config = {
    type: 'line',
    data: { datasets },
    options: {
      ...CHART_DEFAULTS,
      scales: {
        ...CHART_DEFAULTS.scales,
        y: {
          ...CHART_DEFAULTS.scales.y,
          title: {
            display: true,
            text: yLabel,
            color: '#8fa89a',
            font: { family: 'Inter', size: 12 }
          }
        }
      }
    }
  };

  chartInstances[canvasId] = new Chart(canvas, config);
}

/**
 * Render weather chart with temperature and humidity from Open-Meteo.
 */
function renderWeatherChart(canvasId, weatherData) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;

  if (!weatherData || !weatherData.hourly || weatherData.hourly.time.length === 0) {
    // Show placeholder
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#5a7466';
    ctx.font = '14px Inter';
    ctx.textAlign = 'center';
    ctx.fillText('Data cuaca akan ditampilkan setelah upload CSV', canvas.width / 2, canvas.height / 2);
    return;
  }

  const { time, temperature, humidity } = weatherData.hourly;

  // Sample every 3 hours to avoid overcrowding
  const step = 3;
  const sampledTime = time.filter((_, i) => i % step === 0);
  const sampledTemp = temperature.filter((_, i) => i % step === 0);
  const sampledHumidity = humidity.filter((_, i) => i % step === 0);

  const datasets = [
    {
      label: 'Suhu (°C)',
      data: sampledTime.map((t, i) => ({ x: new Date(t), y: sampledTemp[i] })),
      borderColor: CHART_COLORS.temperature.border,
      backgroundColor: CHART_COLORS.temperature.bg,
      yAxisID: 'y',
      pointRadius: 2,
      fill: false
    },
    {
      label: 'Kelembapan Udara (%)',
      data: sampledTime.map((t, i) => ({ x: new Date(t), y: sampledHumidity[i] })),
      borderColor: CHART_COLORS.humidity.border,
      backgroundColor: CHART_COLORS.humidity.bg,
      yAxisID: 'y1',
      pointRadius: 2,
      fill: false
    }
  ];

  const config = {
    type: 'line',
    data: { datasets },
    options: {
      ...CHART_DEFAULTS,
      scales: {
        x: {
          ...CHART_DEFAULTS.scales.x,
        },
        y: {
          ...CHART_DEFAULTS.scales.y,
          position: 'left',
          title: {
            display: true,
            text: 'Suhu (°C)',
            color: '#e74c3c',
            font: { family: 'Inter', size: 12 }
          }
        },
        y1: {
          ...CHART_DEFAULTS.scales.y,
          position: 'right',
          title: {
            display: true,
            text: 'Kelembapan (%)',
            color: '#9b59b6',
            font: { family: 'Inter', size: 12 }
          },
          grid: { drawOnChartArea: false }
        }
      }
    }
  };

  chartInstances[canvasId] = new Chart(canvas, config);
}

/**
 * Group data rows by plot_id.
 * @returns {Object} { plotId: rows[] }
 */
function groupByPlot(data) {
  const groups = {};
  data.forEach(row => {
    if (!groups[row.plot_id]) groups[row.plot_id] = [];
    groups[row.plot_id].push(row);
  });
  return groups;
}

/**
 * Generate distinct colors for each plot.
 */
function generatePlotColors(count) {
  const baseColors = [
    { border: '#2ecc71', bg: 'rgba(46, 204, 113, 0.15)' },
    { border: '#3498db', bg: 'rgba(52, 152, 219, 0.15)' },
    { border: '#f39c12', bg: 'rgba(243, 156, 18, 0.15)' },
    { border: '#e74c3c', bg: 'rgba(231, 76, 60, 0.15)' },
    { border: '#9b59b6', bg: 'rgba(155, 89, 182, 0.15)' },
    { border: '#1abc9c', bg: 'rgba(26, 188, 156, 0.15)' },
    { border: '#e67e22', bg: 'rgba(230, 126, 34, 0.15)' },
    { border: '#2c3e50', bg: 'rgba(44, 62, 80, 0.15)' }
  ];

  return Array.from({ length: count }, (_, i) => baseColors[i % baseColors.length]);
}

/**
 * Get annotation config for reference lines (optimal ranges).
 * Currently not used with basic Chart.js (needs annotation plugin).
 * Kept as data source for future enhancement.
 */
function getAnnotations(field) {
  const ranges = {
    soil_moisture:   { low: 30, high: 70, label: 'Optimal' },
    ph:              { low: 5.5, high: 7.5, label: 'Optimal' },
    light_intensity: { low: 400, high: 1000, label: 'Optimal' }
  };
  return ranges[field] || null;
}

/**
 * Update charts with new data (called when filters change).
 * @param {Object[]} data
 * @param {Object|null} weatherData
 */
export function updateCharts(data, containerId, weatherData = null) {
  renderCharts(data, containerId, weatherData);
}
