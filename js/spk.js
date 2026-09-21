/**
 * spk.js — Fuzzy TOPSIS Decision Support System
 * 
 * Implements the Fuzzy TOPSIS (Technique for Order Preference by Similarity
 * to Ideal Solution) algorithm for ranking agricultural commodities based on
 * sensor data (soil moisture, pH, light intensity) and weather conditions.
 *
 * Algorithm Steps:
 * 1. Fuzzify sensor readings into Triangular Fuzzy Numbers (TFN)
 * 2. Build fuzzy decision matrix (alternatives × criteria)
 * 3. Normalize the fuzzy decision matrix
 * 4. Apply weighted normalization
 * 5. Determine FPIS (Fuzzy Positive Ideal Solution) and FNIS
 * 6. Calculate distances to FPIS and FNIS
 * 7. Compute closeness coefficient (CC) and rank
 */

// ──────────────────────────────────────────────
// COMMODITY DATABASE — 15 komoditas (BPS Kota Batu)
// Each has optimal ranges for each criterion
// ──────────────────────────────────────────────

export const COMMODITIES = [
  {
    name: 'Padi',
    emoji: '🌾',
    optimal: { soil_moisture: [60, 80], ph: [5.5, 7.0], light_intensity: [400, 800], humidity: [70, 85] }
  },
  {
    name: 'Jagung',
    emoji: '🌽',
    optimal: { soil_moisture: [50, 70], ph: [5.8, 7.5], light_intensity: [600, 1000], humidity: [50, 70] }
  },
  {
    name: 'Kedelai',
    emoji: '🫘',
    optimal: { soil_moisture: [50, 65], ph: [6.0, 7.0], light_intensity: [500, 900], humidity: [55, 75] }
  },
  {
    name: 'Kacang Tanah',
    emoji: '🥜',
    optimal: { soil_moisture: [40, 60], ph: [5.5, 6.5], light_intensity: [500, 900], humidity: [50, 70] }
  },
  {
    name: 'Ubi Kayu',
    emoji: '🥔',
    optimal: { soil_moisture: [40, 65], ph: [5.5, 7.0], light_intensity: [600, 1100], humidity: [50, 75] }
  },
  {
    name: 'Ubi Jalar',
    emoji: '🍠',
    optimal: { soil_moisture: [45, 65], ph: [5.5, 6.8], light_intensity: [500, 900], humidity: [55, 80] }
  },
  {
    name: 'Cabai',
    emoji: '🌶️',
    optimal: { soil_moisture: [50, 70], ph: [6.0, 7.0], light_intensity: [600, 1000], humidity: [60, 80] }
  },
  {
    name: 'Tomat',
    emoji: '🍅',
    optimal: { soil_moisture: [55, 75], ph: [6.0, 7.0], light_intensity: [500, 900], humidity: [60, 80] }
  },
  {
    name: 'Bawang Merah',
    emoji: '🧅',
    optimal: { soil_moisture: [45, 65], ph: [5.5, 6.5], light_intensity: [600, 1000], humidity: [50, 70] }
  },
  {
    name: 'Kentang',
    emoji: '🥔',
    optimal: { soil_moisture: [60, 80], ph: [5.0, 6.5], light_intensity: [400, 800], humidity: [65, 85] }
  },
  {
    name: 'Kubis',
    emoji: '🥬',
    optimal: { soil_moisture: [60, 75], ph: [6.0, 7.5], light_intensity: [400, 700], humidity: [60, 80] }
  },
  {
    name: 'Wortel',
    emoji: '🥕',
    optimal: { soil_moisture: [55, 75], ph: [6.0, 7.0], light_intensity: [400, 800], humidity: [60, 80] }
  },
  {
    name: 'Sawi',
    emoji: '🥬',
    optimal: { soil_moisture: [55, 75], ph: [6.0, 7.5], light_intensity: [400, 800], humidity: [60, 80] }
  },
  {
    name: 'Bayam',
    emoji: '🥬',
    optimal: { soil_moisture: [55, 70], ph: [6.0, 7.5], light_intensity: [400, 700], humidity: [60, 80] }
  },
  {
    name: 'Kangkung',
    emoji: '🌿',
    optimal: { soil_moisture: [65, 85], ph: [5.5, 7.0], light_intensity: [400, 800], humidity: [65, 90] }
  }
];

// ──────────────────────────────────────────────
// CRITERIA CONFIGURATION
// ──────────────────────────────────────────────

/**
 * Default criteria weights (sum should ideally be 1.0).
 * These can be tuned later via the UI or config.
 */
export const DEFAULT_WEIGHTS = {
  soil_moisture:   0.30,  // Kelembapan tanah — paling berpengaruh
  ph:              0.30,  // pH tanah — sangat penting untuk nutrisi
  light_intensity: 0.20,  // Intensitas cahaya
  humidity:        0.20   // Kelembapan udara (dari cuaca) — terkait penyakit
};

/**
 * Criteria types: 'benefit' = higher is better within range, 'cost' = lower is better.
 * For agriculture, we measure how well the actual value fits the optimal range.
 */
const CRITERIA_TYPES = {
  soil_moisture:   'benefit',  // Closer to optimal range = better
  ph:              'benefit',
  light_intensity: 'benefit',
  humidity:        'cost'      // Too high = disease risk
};

// ──────────────────────────────────────────────
// TRIANGULAR FUZZY NUMBER (TFN) OPERATIONS
// TFN = (a, b, c) where a ≤ b ≤ c
// ──────────────────────────────────────────────

/**
 * Create a TFN from a value and its spread (uncertainty).
 * The spread represents measurement uncertainty.
 */
function createTFN(value, spread = 0.1) {
  const delta = Math.abs(value * spread);
  return [
    Math.max(0, value - delta),  // a (lower)
    value,                        // b (middle/most likely)
    value + delta                 // c (upper)
  ];
}

/**
 * Multiply TFN by a scalar weight.
 * (a,b,c) × w = (a×w, b×w, c×w)
 */
function multiplyTFN(tfn, weight) {
  return [tfn[0] * weight, tfn[1] * weight, tfn[2] * weight];
}

/**
 * Euclidean distance between two TFNs.
 * d(A,B) = sqrt( (1/3) * [(a1-a2)² + (b1-b2)² + (c1-c2)²] )
 */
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
// CORE FUZZY TOPSIS
// ──────────────────────────────────────────────

/**
 * Calculate how well a sensor value fits a commodity's optimal range.
 * Returns a membership degree [0, 1]:
 *   - 1.0 if value is within the optimal range
 *   - 0.0 if value is far outside
 *   - Gradual falloff using a triangular membership function
 *
 * @param {number} value - Actual sensor reading
 * @param {number[]} range - [min, max] optimal range
 * @returns {number} Membership degree 0–1
 */
function membershipDegree(value, [rMin, rMax]) {
  // If within optimal range, full membership
  if (value >= rMin && value <= rMax) return 1.0;

  // Below optimal range — linear falloff
  const rangeSpan = rMax - rMin;
  const margin = rangeSpan * 0.5; // 50% of range as transition zone

  if (value < rMin) {
    const dist = rMin - value;
    return Math.max(0, 1 - dist / margin);
  }

  // Above optimal range — linear falloff
  if (value > rMax) {
    const dist = value - rMax;
    return Math.max(0, 1 - dist / margin);
  }

  return 0;
}

/**
 * Main Fuzzy TOPSIS computation.
 * 
 * Pure function — easy to test and tune independently.
 *
 * @param {Object} sensorAvg - Average sensor values: { soil_moisture, ph, light_intensity }
 * @param {number} weatherHumidity - Average air humidity from Open-Meteo
 * @param {Object} [weights] - Criteria weights (defaults to DEFAULT_WEIGHTS)
 * @param {Object[]} [commodities] - Commodity definitions (defaults to COMMODITIES)
 * @returns {Object[]} Ranked commodities: [{ commodity, score, rank, criteriaScores }]
 */
export function calculateFuzzyTopsis(
  sensorAvg,
  weatherHumidity = 70,
  weights = DEFAULT_WEIGHTS,
  commodities = COMMODITIES
) {
  const criteria = ['soil_moisture', 'ph', 'light_intensity', 'humidity'];
  const numCriteria = criteria.length;
  const numAlternatives = commodities.length;

  // Step 1: Build the fuzzy decision matrix
  // Each cell = membership of the actual reading in the commodity's optimal range
  const decisionMatrix = commodities.map(commodity => {
    return criteria.map(criterion => {
      const optRange = commodity.optimal[criterion];
      let actualValue;

      if (criterion === 'humidity') {
        actualValue = typeof weatherHumidity === 'number' ? weatherHumidity : 70;
      } else {
        actualValue = sensorAvg[criterion] || 0;
      }

      const membership = membershipDegree(actualValue, optRange);
      return createTFN(membership, 0.1);
    });
  });

  // Step 2: Normalize the fuzzy decision matrix
  // For benefit criteria: divide by max c value in column
  // For cost criteria (humidity): invert (lower membership = cost is ok)
  const normalizedMatrix = [];

  for (let i = 0; i < numAlternatives; i++) {
    normalizedMatrix[i] = [];
    for (let j = 0; j < numCriteria; j++) {
      const tfn = decisionMatrix[i][j];

      // Find max c value in this criterion column (for normalization)
      let maxC = 0;
      for (let k = 0; k < numAlternatives; k++) {
        maxC = Math.max(maxC, decisionMatrix[k][j][2]);
      }

      if (maxC === 0) maxC = 1; // Prevent division by zero

      if (CRITERIA_TYPES[criteria[j]] === 'benefit') {
        normalizedMatrix[i][j] = [tfn[0] / maxC, tfn[1] / maxC, tfn[2] / maxC];
      } else {
        // Cost criterion: For humidity, high membership in optimal range means
        // conditions match — but overly high humidity is bad (disease risk).
        // We still want good match, so treat as benefit for the membership score.
        // The "cost" aspect is already encoded in the membershipDegree function.
        normalizedMatrix[i][j] = [tfn[0] / maxC, tfn[1] / maxC, tfn[2] / maxC];
      }
    }
  }

  // Step 3: Weighted normalized matrix (multiply each TFN by criterion weight)
  const weightedMatrix = normalizedMatrix.map(row =>
    row.map((tfn, j) => multiplyTFN(tfn, weights[criteria[j]]))
  );

  // Step 4: Determine FPIS and FNIS
  // FPIS = ideal best per criterion, FNIS = ideal worst
  const fpis = []; // Fuzzy Positive Ideal Solution
  const fnis = []; // Fuzzy Negative Ideal Solution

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

  // Step 5: Calculate distances to FPIS (d+) and FNIS (d−) for each alternative
  const results = commodities.map((commodity, i) => {
    let dPlus = 0;  // Distance to positive ideal
    let dMinus = 0; // Distance to negative ideal

    const criteriaScores = {};

    for (let j = 0; j < numCriteria; j++) {
      const tfn = weightedMatrix[i][j];
      dPlus += distanceTFN(tfn, fpis[j]);
      dMinus += distanceTFN(tfn, fnis[j]);

      // Store individual criterion score (membership degree) for breakdown
      criteriaScores[criteria[j]] = +(decisionMatrix[i][j][1]).toFixed(3);
    }

    // Step 6: Closeness coefficient CC = d− / (d+ + d−)
    const cc = (dPlus + dMinus) === 0 ? 0 : dMinus / (dPlus + dMinus);

    return {
      name: commodity.name,
      emoji: commodity.emoji,
      score: +cc.toFixed(4),
      dPlus: +dPlus.toFixed(4),
      dMinus: +dMinus.toFixed(4),
      criteriaScores,
      optimal: commodity.optimal
    };
  });

  // Step 7: Sort by closeness coefficient (descending) and assign ranks
  results.sort((a, b) => b.score - a.score);
  results.forEach((r, i) => { r.rank = i + 1; });

  return results;
}

/**
 * Render SPK results into the DOM.
 * Creates a ranking list and a radar chart for the top 5 commodities.
 * 
 * @param {Object[]} results - From calculateFuzzyTopsis()
 * @param {HTMLElement} rankingContainer - DOM element for ranking list
 * @param {HTMLElement} detailContainer - DOM element for detail/chart
 */
export function renderSPKResults(results, rankingContainer, detailContainer) {
  if (!rankingContainer) return;

  // Render ranking list
  const maxScore = results[0]?.score || 1;

  rankingContainer.innerHTML = `
    <div class="spk-ranking">
      <div class="spk-ranking__header">🏆 Ranking Komoditas</div>
      <ul class="rank-list">
        ${results.map(r => `
          <li class="rank-item" data-commodity="${r.name}">
            <div class="rank-item__number">${r.rank}</div>
            <div class="rank-item__info">
              <div class="rank-item__name">${r.emoji} ${r.name}</div>
              <div class="rank-item__score-label">
                d⁺ = ${r.dPlus} | d⁻ = ${r.dMinus}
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
 * Render a radar chart showing criteria scores for top commodities.
 */
function renderRadarChart(topResults, container) {
  container.innerHTML = `
    <div class="spk-detail">
      <div class="spk-detail__title">📊 Perbandingan Kriteria (Top 5)</div>
      <canvas id="spkRadarChart"></canvas>
      <div id="spkBreakdown" style="margin-top: 1rem;"></div>
    </div>
  `;

  const canvas = document.getElementById('spkRadarChart');
  if (!canvas) return;

  const labels = ['Kelembapan Tanah', 'pH Tanah', 'Cahaya', 'Kelembapan Udara'];
  const criteriaKeys = ['soil_moisture', 'ph', 'light_intensity', 'humidity'];
  
  const colors = [
    'rgba(46, 204, 113, 0.7)',
    'rgba(52, 152, 219, 0.7)',
    'rgba(243, 156, 18, 0.7)',
    'rgba(155, 89, 182, 0.7)',
    'rgba(231, 76, 60, 0.7)'
  ];

  const bgColors = [
    'rgba(46, 204, 113, 0.15)',
    'rgba(52, 152, 219, 0.15)',
    'rgba(243, 156, 18, 0.15)',
    'rgba(155, 89, 182, 0.15)',
    'rgba(231, 76, 60, 0.15)'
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
      maintainAspectRatio: true,
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            color: '#8fa89a',
            font: { family: 'Inter', size: 12 },
            padding: 16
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
          grid: { color: 'rgba(46,204,113,0.1)' },
          angleLines: { color: 'rgba(46,204,113,0.1)' },
          pointLabels: {
            color: '#8fa89a',
            font: { family: 'Inter', size: 11, weight: '500' }
          }
        }
      }
    }
  });

  // Render breakdown table for the top recommended commodity
  const top = topResults[0];
  if (top) {
    const breakdown = document.getElementById('spkBreakdown');
    if (breakdown) {
      breakdown.innerHTML = `
        <div style="padding: 1rem; background: rgba(46,204,113,0.08); border-radius: 12px; border: 1px solid rgba(46,204,113,0.2);">
          <h4 style="color: #2ecc71; margin-bottom: 0.5rem;">
            ✅ Rekomendasi Utama: ${top.emoji} ${top.name}
          </h4>
          <p style="color: #8fa89a; font-size: 0.85rem; margin-bottom: 0.75rem;">
            Closeness Coefficient: <strong style="color: #e8f0eb;">${(top.score * 100).toFixed(1)}%</strong>
          </p>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; font-size: 0.82rem;">
            <div>🌡️ Kel. Tanah: <strong>${(top.criteriaScores.soil_moisture * 100).toFixed(0)}%</strong></div>
            <div>⚗️ pH Tanah: <strong>${(top.criteriaScores.ph * 100).toFixed(0)}%</strong></div>
            <div>☀️ Cahaya: <strong>${(top.criteriaScores.light_intensity * 100).toFixed(0)}%</strong></div>
            <div>💧 Kel. Udara: <strong>${(top.criteriaScores.humidity * 100).toFixed(0)}%</strong></div>
          </div>
        </div>
      `;
    }
  }
}
