/** Fuzzy SAW ranking of crop suitability for the selected plot. */
import { COMMODITIES } from './commodities.js';

// ──────────────────────────────────────────────
// CRITERIA CONFIGURATION & PROVISIONAL WEIGHTS
// ──────────────────────────────────────────────

export const SPK_CONFIG = {
  // Bobot default sementara sesuai metodologi TA (belum final — ditandai di UI)
  weights: {
    soil_moisture: 0.30,
    ph:            0.30,
    air_temp:      0.20,
    humidity:      0.20
  },
  status: 'bobot sementara',
  criteriaKeys: ['soil_moisture', 'ph', 'air_temp', 'humidity'],
  criteriaLabels: {
    soil_moisture: 'Kelembapan Tanah',
    ph:            'pH Tanah',
    air_temp:      'Suhu Udara',
    humidity:      'Kelembapan Udara'
  },
  criteriaUnits: {
    soil_moisture: '%',
    ph:            '',
    air_temp:      '°C',
    humidity:      '%'
  }
};

export const DEFAULT_WEIGHTS = SPK_CONFIG.weights;

// ──────────────────────────────────────────────
// FIT-TO-RANGE MEMBERSHIP FUNCTION
// ──────────────────────────────────────────────

/**
 * Calculate how well a value fits a commodity's optimal range.
 * Returns membership degree [0, 1]:
 * - 1.0 if inside optimal range
 * - Linear falloff towards 0 outside the range (50% range width transition zone)
 */
export function membershipDegree(value, [rMin, rMax]) {
  if (value === null || value === undefined || isNaN(value)) return 0;
  if (value >= rMin && value <= rMax) return 1.0;

  const rangeSpan = Math.max(1, rMax - rMin);
  const margin = rangeSpan * 0.5;

  if (value < rMin) {
    const dist = rMin - value;
    return Math.max(0, 1 - dist / margin);
  }

  if (value > rMax) {
    const dist = value - rMax;
    return Math.max(0, 1 - dist / margin);
  }

  return 0;
}

// ──────────────────────────────────────────────
export function calculateFuzzySaw(
  sensorData = {},
  weatherData = {},
  weights = DEFAULT_WEIGHTS,
  commodities = COMMODITIES
) {
  const criteria = SPK_CONFIG.criteriaKeys;
  const actualValues = {
    soil_moisture: Number(sensorData.soil_moisture ?? 55),
    ph: Number(sensorData.ph ?? 6.5),
    air_temp: Number(weatherData.air_temp ?? weatherData.avgTemperature ?? weatherData.temperature ?? 22.0),
    humidity: Number(weatherData.humidity ?? weatherData.avgHumidity ?? 75.0)
  };

  const rows = commodities.map(commodity => {
    const criteriaScores = Object.fromEntries(criteria.map(key => [
      key, membershipDegree(actualValues[key], commodity.optimal[key])
    ]));
    return { ...commodity, actualValues, criteriaScores };
  });
  const maxima = Object.fromEntries(criteria.map(key => [
    key, rows.reduce((max, row) => Math.max(max, row.criteriaScores[key]), 0)
  ]));
  const results = rows.map(row => {
    const contributions = {};
    for (const key of criteria) {
      // All memberships express suitability, so every criterion is a benefit.
      const normalized = maxima[key] > 0 ? row.criteriaScores[key] / maxima[key] : 0;
      contributions[key] = normalized * (weights[key] ?? DEFAULT_WEIGHTS[key]);
    }
    const score = criteria.reduce((sum, key) => sum + contributions[key], 0);
    return { ...row, score, contributions };
  });
  results.sort((a, b) => b.score - a.score);
  results.forEach((row, index) => {
    const previous = results[index - 1];
    row.rank = previous && Math.abs(previous.score - row.score) < 1e-12 ? previous.rank : index + 1;
  });
  return results;
}

// ──────────────────────────────────────────────
// RENDER SPK RESULTS
// ──────────────────────────────────────────────

/**
 * Render SPK ranking and radar chart into given DOM containers.
 * @param {Object[]} results
 * @param {HTMLElement} rankingContainer
 * @param {HTMLElement} detailContainer
 * @param {boolean} [isDemo=false]
 */
export function renderSPKResults(results, rankingContainer, detailContainer, isDemo = false) {
  if (!rankingContainer || !results || results.length === 0) return;


  const demoBadge = isDemo
    ? `<span class="badge-demo-inline" style="background: rgba(245,158,11,0.2); color: #fbbf24; border: 1px solid rgba(245,158,11,0.4); font-size: 11px; padding: 2px 8px; border-radius: 6px; margin-left: 8px;">DEMO — data simulasi</span>`
    : '';

  rankingContainer.innerHTML = `
    <div class="spk-ranking">
      <div class="spk-ranking__header" style="display: flex; align-items: center; justify-content: space-between;">
        <span>Peringkat komoditas ${demoBadge}</span>
        <span style="font-size: 11px; color: var(--clr-text-muted); font-weight: normal;">(Fuzzy SAW 4 Kriteria &bull; Bobot Sementara)</span>
      </div>
      <ul class="rank-list">
        ${results.map(r => `
          <li class="rank-item" data-commodity="${r.name}">
            <div class="rank-item__number">${r.rank}</div>
            <div class="rank-item__info">
              <div class="rank-item__name">${r.name}</div>
              <div class="rank-item__score-label">
                Skor SAW ${r.score.toFixed(4)}
              </div>
            </div>
            <div class="rank-item__bar-wrap">
              <div class="rank-item__bar" style="width: ${(r.score * 100).toFixed(1)}%"></div>
            </div>
            <div class="rank-item__score">${(r.score * 100).toFixed(1)}%</div>
          </li>
        `).join('')}
      </ul>
    </div>
  `;

  // Render radar chart for top 5
  if (detailContainer && typeof Chart !== 'undefined') {
    renderRadarChart(results.slice(0, 5), detailContainer);
  }
}

/**
 * Render radar chart for top 5 commodities across the 4 criteria.
 */
function renderRadarChart(topResults, container) {
  const oldCanvas = container.querySelector("canvas");
  if (oldCanvas) Chart.getChart(oldCanvas)?.destroy();
  container.innerHTML = `
    <div class="spk-detail">
      <div class="spk-detail__title">Perbandingan Kriteria Agroklimat (Top 5)</div>
      <div style="position: relative; height: 280px;">
        <canvas id="spkRadarChart"></canvas>
      </div>
      <div id="spkBreakdown" style="margin-top: 1rem;"></div>
    </div>
  `;

  const canvas = document.getElementById('spkRadarChart');
  if (!canvas) return;

  const labels = ['Kelembapan Tanah', 'pH Tanah', 'Suhu Udara', 'Kelembapan Udara'];
  const criteriaKeys = ['soil_moisture', 'ph', 'air_temp', 'humidity'];

  const colors = [
    'rgba(16, 185, 129, 0.85)',
    'rgba(59, 130, 246, 0.85)',
    'rgba(245, 158, 11, 0.85)',
    'rgba(168, 85, 247, 0.85)',
    'rgba(239, 68, 68, 0.85)'
  ];

  const bgColors = [
    'rgba(16, 185, 129, 0.15)',
    'rgba(59, 130, 246, 0.15)',
    'rgba(245, 158, 11, 0.15)',
    'rgba(168, 85, 247, 0.15)',
    'rgba(239, 68, 68, 0.15)'
  ];

  const datasets = topResults.map((r, i) => ({
    label: `${r.name}`,
    data: criteriaKeys.map(k => r.criteriaScores[k] || 0),
    borderColor: colors[i],
    backgroundColor: bgColors[i],
    borderWidth: 2,
    pointRadius: 4,
    pointBackgroundColor: colors[i]
  }));

  new Chart(canvas, {
    type: 'radar',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            color: '#8fa89a',
            font: { family: 'Inter', size: 11 },
            padding: 12
          }
        }
      },
      scales: {
        r: {
          beginAtZero: true,
          max: 1,
          ticks: {
            stepSize: 0.25,
            color: '#5a7466',
            backdropColor: 'transparent',
            font: { size: 10 }
          },
          grid: { color: 'rgba(16,185,129,0.12)' },
          angleLines: { color: 'rgba(16,185,129,0.12)' },
          pointLabels: {
            color: '#8fa89a',
            font: { family: 'Inter', size: 11, weight: '500' }
          }
        }
      }
    }
  });

  // Top 1 breakdown
  const top = topResults[0];
  if (top) {
    const breakdown = document.getElementById('spkBreakdown');
    if (breakdown) {
      breakdown.innerHTML = `
        <div style="padding: 1rem; background: rgba(16,185,129,0.08); border-radius: 12px; border: 1px solid rgba(16,185,129,0.25);">
          <h4 style="color: #10B981; margin-bottom: 0.5rem;">
            Rekomendasi utama · ${top.name}
          </h4>
          <table class="saw-breakdown">
            <caption>Kontribusi tiap kriteria setelah normalisasi dan pembobotan</caption>
            <thead><tr><th>Kriteria</th><th>Kontribusi</th></tr></thead>
            <tbody>${SPK_CONFIG.criteriaKeys.map(key => `
              <tr><th scope="row">${SPK_CONFIG.criteriaLabels[key]}</th><td>${top.contributions[key].toFixed(4)}</td></tr>
            `).join('')}</tbody>
            <tfoot><tr><th>Skor SAW</th><td>${top.score.toFixed(4)}</td></tr></tfoot>
          </table>
        </div>
      `;
    }
  }
}
