/**
 * spk.js — Fuzzy TOPSIS Decision Support System (Metodologi TA)
 * 
 * Implements the Fuzzy TOPSIS (Technique for Order Preference by Similarity
 * to Ideal Solution) algorithm for ranking agricultural commodities based on
 * 4 agroklimat criteria:
 * 1. soil_moisture (%): Kelembapan tanah (sensor IoT)
 * 2. ph: Derajat keasaman tanah (sensor IoT)
 * 3. air_temp (°C): Suhu udara (Open-Meteo API centroid blok)
 * 4. humidity (%): Kelembapan relatif udara (Open-Meteo API centroid blok)
 *
 * All 4 criteria use fit-to-range (kedekatan dengan rentang ideal komoditas).
 */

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
// TRIANGULAR FUZZY NUMBER (TFN) OPERATIONS
// TFN = (a, b, c) where a ≤ b ≤ c
// ──────────────────────────────────────────────

function createTFN(value, spread = 0.1) {
  const delta = Math.abs(value * spread);
  return [
    Math.max(0, value - delta), // a (lower)
    value,                      // b (center / most likely)
    value + delta               // c (upper)
  ];
}

function multiplyTFN(tfn, weight) {
  return [tfn[0] * weight, tfn[1] * weight, tfn[2] * weight];
}

function distanceTFN(tfn1, tfn2) {
  return Math.sqrt(
    (1 / 3) * (
      Math.pow(tfn1[0] - tfn2[0], 2) +
      Math.pow(tfn1[1] - tfn2[1], 2) +
      Math.pow(tfn1[2] - tfn2[2], 2)
    )
  );
}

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
// CORE FUZZY TOPSIS ALGORITHM
// ──────────────────────────────────────────────

/**
 * Run Fuzzy TOPSIS for the 4 criteria across all alternatives.
 * 
 * @param {Object} sensorData - { soil_moisture, ph }
 * @param {Object|number} weatherData - { air_temp, humidity } or { avgTemperature, avgHumidity }
 * @param {Object} [weights] - Criteria weights
 * @param {Object[]} [commodities] - Alternative commodities
 * @returns {Object[]} Ranked commodities with CC scores
 */
export function calculateFuzzyTopsis(
  sensorData = {},
  weatherData = {},
  weights = DEFAULT_WEIGHTS,
  commodities = COMMODITIES
) {
  const criteria = SPK_CONFIG.criteriaKeys;
  const numCriteria = criteria.length;
  const numAlternatives = commodities.length;

  // Resolve input readings
  const actualValues = {
    soil_moisture: Number(sensorData.soil_moisture ?? 55),
    ph: Number(sensorData.ph ?? 6.5),
    air_temp: Number(weatherData.air_temp ?? weatherData.avgTemperature ?? weatherData.temperature ?? 22.0),
    humidity: Number(weatherData.humidity ?? weatherData.avgHumidity ?? 75.0)
  };

  // Step 1: Build the fuzzy decision matrix
  const decisionMatrix = commodities.map(commodity => {
    return criteria.map(criterion => {
      const optRange = commodity.optimal[criterion] || [0, 100];
      const val = actualValues[criterion];
      const membership = membershipDegree(val, optRange);
      return createTFN(membership, 0.1);
    });
  });

  // Step 2: Normalize the fuzzy decision matrix (all fit-to-range treated as benefit)
  const normalizedMatrix = [];
  for (let i = 0; i < numAlternatives; i++) {
    normalizedMatrix[i] = [];
    for (let j = 0; j < numCriteria; j++) {
      const tfn = decisionMatrix[i][j];

      // Max c value in this criterion column
      let maxC = 0;
      for (let k = 0; k < numAlternatives; k++) {
        maxC = Math.max(maxC, decisionMatrix[k][j][2]);
      }
      if (maxC === 0) maxC = 1;

      normalizedMatrix[i][j] = [tfn[0] / maxC, tfn[1] / maxC, tfn[2] / maxC];
    }
  }

  // Step 3: Weighted normalized matrix
  const weightedMatrix = normalizedMatrix.map(row =>
    row.map((tfn, j) => multiplyTFN(tfn, weights[criteria[j]] ?? 0.25))
  );

  // Step 4: Determine FPIS (Positive Ideal) and FNIS (Negative Ideal)
  const fpis = [];
  const fnis = [];

  for (let j = 0; j < numCriteria; j++) {
    let maxA = -Infinity, maxB = -Infinity, maxC = -Infinity;
    let minA = Infinity,  minB = Infinity,  minC = Infinity;

    for (let i = 0; i < numAlternatives; i++) {
      const [a, b, c] = weightedMatrix[i][j];
      maxA = Math.max(maxA, a); maxB = Math.max(maxB, b); maxC = Math.max(maxC, c);
      minA = Math.min(minA, a); minB = Math.min(minB, b); minC = Math.min(minC, c);
    }

    fpis[j] = [maxA, maxB, maxC];
    fnis[j] = [minA, minB, minC];
  }

  // Step 5 & 6: Calculate distances to FPIS/FNIS and Closeness Coefficient (CC)
  const results = commodities.map((commodity, i) => {
    let dPlus = 0;
    let dMinus = 0;
    const criteriaScores = {};

    for (let j = 0; j < numCriteria; j++) {
      const tfn = weightedMatrix[i][j];
      dPlus += distanceTFN(tfn, fpis[j]);
      dMinus += distanceTFN(tfn, fnis[j]);

      // Membership center value
      criteriaScores[criteria[j]] = +(decisionMatrix[i][j][1]).toFixed(3);
    }

    const cc = (dPlus + dMinus) === 0 ? 0 : dMinus / (dPlus + dMinus);

    return {
      name: commodity.name,
      emoji: commodity.emoji,
      score: +cc.toFixed(4),
      dPlus: +dPlus.toFixed(4),
      dMinus: +dMinus.toFixed(4),
      criteriaScores,
      optimal: commodity.optimal,
      actualValues
    };
  });

  // Step 7: Sort descending by CC
  results.sort((a, b) => b.score - a.score);
  results.forEach((r, idx) => { r.rank = idx + 1; });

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

  const maxScore = results[0]?.score || 1;
  const demoBadge = isDemo
    ? `<span class="badge-demo-inline" style="background: rgba(245,158,11,0.2); color: #fbbf24; border: 1px solid rgba(245,158,11,0.4); font-size: 11px; padding: 2px 8px; border-radius: 6px; margin-left: 8px;">DEMO — data simulasi</span>`
    : '';

  rankingContainer.innerHTML = `
    <div class="spk-ranking">
      <div class="spk-ranking__header" style="display: flex; align-items: center; justify-content: space-between;">
        <span>🏆 Ranking Komoditas Pertanian ${demoBadge}</span>
        <span style="font-size: 11px; color: var(--clr-text-muted); font-weight: normal;">(Fuzzy TOPSIS 4 Kriteria &bull; Bobot Sementara)</span>
      </div>
      <ul class="rank-list">
        ${results.map(r => `
          <li class="rank-item" data-commodity="${r.name}">
            <div class="rank-item__number">${r.rank}</div>
            <div class="rank-item__info">
              <div class="rank-item__name">${r.emoji} ${r.name}</div>
              <div class="rank-item__score-label">
                CC: ${(r.score).toFixed(4)} &bull; d⁺: ${r.dPlus} &bull; d⁻: ${r.dMinus}
              </div>
            </div>
            <div class="rank-item__bar-wrap">
              <div class="rank-item__bar" style="width: ${(r.score / maxScore * 100).toFixed(1)}%"></div>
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
  container.innerHTML = `
    <div class="spk-detail">
      <div class="spk-detail__title">📊 Perbandingan Kriteria Agroklimat (Top 5)</div>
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
    label: `${r.emoji} ${r.name}`,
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
            ✅ Rekomendasi Utama: ${top.emoji} ${top.name}
          </h4>
          <p style="color: #8fa89a; font-size: 0.85rem; margin-bottom: 0.75rem;">
            Closeness Coefficient (CC): <strong style="color: #e8f0eb; font-family: monospace;">${(top.score).toFixed(4)} (${(top.score * 100).toFixed(1)}%)</strong>
          </p>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; font-size: 0.82rem;">
            <div>💧 Kel. Tanah: <strong>${(top.criteriaScores.soil_moisture * 100).toFixed(0)}%</strong></div>
            <div>⚗️ pH Tanah: <strong>${(top.criteriaScores.ph * 100).toFixed(0)}%</strong></div>
            <div>🌡️ Suhu Udara: <strong>${(top.criteriaScores.air_temp * 100).toFixed(0)}%</strong></div>
            <div>💨 Kel. Udara: <strong>${(top.criteriaScores.humidity * 100).toFixed(0)}%</strong></div>
          </div>
        </div>
      `;
    }
  }
}
