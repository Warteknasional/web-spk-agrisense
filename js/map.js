/**
 * map.js — Leaflet Map with Esri World Imagery + Plot Markers
 * 
 * Renders an interactive satellite map centered on Desa Torongrejo, Kota Batu.
 * Markers show per-plot statistics, sensor averages, and crop recommendations
 * via Fuzzy TOPSIS. Uses Turf.js for convex hull computation.
 */

import { calculateFuzzyTopsis, DEFAULT_WEIGHTS } from './spk.js';

// Center of area persawahan Desa Torongrejo, Kec. Junrejo, Kota Batu
const DEFAULT_CENTER = [-7.8855, 112.5585];
const DEFAULT_ZOOM = 18;

let map = null;
let markersLayer = null;
let hullLayer = null;

/**
 * Initialize the Leaflet map with Esri World Imagery.
 * @param {string} containerId - DOM element ID for the map
 * @returns {L.Map}
 */
export function initMap(containerId) {
  if (map) {
    map.remove();
  }

  map = L.map(containerId, {
    center: DEFAULT_CENTER,
    zoom: DEFAULT_ZOOM,
    zoomControl: true,
    attributionControl: true
  });

  // Esri World Imagery — free raster tile (no API key required)
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community',
    maxZoom: 19
  }).addTo(map);

  // Optional: add labels layer on top of satellite
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
    opacity: 0.7
  }).addTo(map);

  // Layer groups (hull underneath markers)
  hullLayer = L.layerGroup().addTo(map);
  markersLayer = L.featureGroup().addTo(map);

  return map;
}

/**
 * Update map markers with sensor data per plot.
 * Accepts full dataset to compute per-plot stats and crop recommendations.
 * 
 * @param {Object[]} latestPerPlot - One row per plot with latest readings
 * @param {Object[]} allData - Full filtered dataset (for computing stats per plot)
 * @param {number} weatherHumidity - Average air humidity from Open-Meteo
 */
export function updateMarkers(latestPerPlot, allData = [], weatherHumidity = 70) {
  if (!map || !markersLayer) return;

  markersLayer.clearLayers();
  hullLayer.clearLayers();

  if (!latestPerPlot || latestPerPlot.length === 0) return;

  latestPerPlot.forEach(row => {
    const status = getStatus(row);
    const marker = L.circleMarker([row.lat, row.lon], {
      radius: 8,
      fillColor: status.color,
      color: '#fff',
      weight: 2,
      opacity: 0.9,
      fillOpacity: 0.8
    });

    // Compute per-plot statistics and crop recommendations
    const plotStats = computePlotStats(allData, row.plot_id);
    const topCrops = getPlotCropRecommendations(plotStats, weatherHumidity);

    const popupContent = buildPopup(row, status, plotStats, topCrops);
    marker.bindPopup(popupContent, {
      maxWidth: 320,
      className: 'custom-popup'
    });

    marker.addTo(markersLayer);
  });

  // Compute and draw convex hull if 3+ points
  if (latestPerPlot.length >= 3) {
    drawConvexHull(latestPerPlot);
  }

  // Fit map to markers bounds with padding
  const bounds = markersLayer.getBounds();
  if (bounds.isValid()) {
    map.fitBounds(bounds, { padding: [50, 50], maxZoom: 19 });
  }
}

/**
 * Determine status (color, label) based on latest soil moisture reading.
 */
function getStatus(row) {
  if (row.soil_moisture < 15) {
    return { color: '#e74c3c', label: 'Kritis', badgeClass: 'badge--danger' };
  }
  if (row.soil_moisture < 30) {
    return { color: '#f39c12', label: 'Tanah Kering', badgeClass: 'badge--warning' };
  }
  return { color: '#2ecc71', label: 'Normal', badgeClass: 'badge--good' };
}

// ──────────────────────────────────────────────
// PER-PLOT STATISTICS & CROP RECOMMENDATIONS
// ──────────────────────────────────────────────

/**
 * Compute aggregate statistics for a specific plot from full dataset.
 * @param {Object[]} allData - Full filtered dataset
 * @param {string} plotId - Plot ID to compute stats for
 */
function computePlotStats(allData, plotId) {
  const plotRows = allData.filter(r => r.plot_id === plotId);
  if (plotRows.length === 0) {
    return { count: 0, avgMoisture: 0, avgPh: 0, avgLight: 0,
             minMoisture: 0, maxMoisture: 0, minPh: 0, maxPh: 0 };
  }

  const sum = plotRows.reduce((acc, r) => ({
    moisture: acc.moisture + r.soil_moisture,
    ph: acc.ph + r.ph,
    light: acc.light + r.light_intensity
  }), { moisture: 0, ph: 0, light: 0 });

  const n = plotRows.length;
  return {
    count: n,
    avgMoisture: +(sum.moisture / n).toFixed(1),
    avgPh: +(sum.ph / n).toFixed(1),
    avgLight: Math.round(sum.light / n),
    minMoisture: +Math.min(...plotRows.map(r => r.soil_moisture)).toFixed(1),
    maxMoisture: +Math.max(...plotRows.map(r => r.soil_moisture)).toFixed(1),
    minPh: +Math.min(...plotRows.map(r => r.ph)).toFixed(1),
    maxPh: +Math.max(...plotRows.map(r => r.ph)).toFixed(1)
  };
}

/**
 * Run Fuzzy TOPSIS for a single plot's average sensor values.
 * Returns top 3 recommended crops for this specific plot.
 */
function getPlotCropRecommendations(plotStats, weatherHumidity) {
  if (plotStats.count === 0) return [];

  const sensorAvg = {
    soil_moisture: plotStats.avgMoisture,
    ph: plotStats.avgPh,
    light_intensity: plotStats.avgLight
  };

  const results = calculateFuzzyTopsis(sensorAvg, weatherHumidity, DEFAULT_WEIGHTS);
  return results.slice(0, 3);
}

// ──────────────────────────────────────────────
// POPUP BUILDER
// ──────────────────────────────────────────────

/**
 * Build rich HTML popup content for a marker.
 * Shows: data count, sensor averages with min/max, status badges, and top 3 crops.
 */
function buildPopup(row, status, plotStats, topCrops) {
  const ts = new Date(row.timestamp);
  const formattedDate = ts.toLocaleDateString('id-ID', {
    day: 'numeric', month: 'short', year: 'numeric'
  });
  const formattedTime = ts.toLocaleTimeString('id-ID', {
    hour: '2-digit', minute: '2-digit'
  });

  // Moisture status badge
  let moistBadge = 'cell-badge--good', moistLabel = 'Normal';
  if (plotStats.avgMoisture < 15) { moistBadge = 'cell-badge--danger'; moistLabel = 'Kritis'; }
  else if (plotStats.avgMoisture < 30) { moistBadge = 'cell-badge--warning'; moistLabel = 'Kering'; }

  // pH status badge
  let phBadge = 'cell-badge--good', phLabel = 'Ideal';
  if (plotStats.avgPh < 5.5 || plotStats.avgPh > 7.5) {
    phBadge = 'cell-badge--warning'; phLabel = 'Kurang Ideal';
  }

  // Top 3 crops HTML
  const cropsHtml = topCrops.length > 0 ? topCrops.map((c, i) => `
    <div style="display: flex; align-items: center; gap: 6px; padding: 3px 0;
                ${i === 0 ? 'font-weight: 600;' : ''}">
      <span style="min-width: 18px; text-align: center; font-size: 11px;
                   color: ${i === 0 ? '#2ecc71' : '#8fa89a'};">${i + 1}.</span>
      <span>${c.emoji} ${c.name}</span>
      <span style="margin-left: auto; font-weight: 700; color: ${i === 0 ? '#2ecc71' : '#8fa89a'};">
        ${(c.score * 100).toFixed(1)}%
      </span>
    </div>
  `).join('') : '<div style="color: #5a7466; font-size: 12px;">Data tidak cukup</div>';

  return `
    <div class="popup-title">📍 ${row.plot_id}</div>

    <div style="background: rgba(46,204,113,0.08); border-radius: 8px; padding: 6px 10px;
                margin-bottom: 8px; font-size: 12px; display: flex; justify-content: space-between;">
      <span>📊 <strong>${plotStats.count}×</strong> pengambilan</span>
      <span>📅 ${formattedDate}</span>
    </div>

    <div style="font-size: 11px; color: #8fa89a; text-transform: uppercase; letter-spacing: 0.5px;
                margin-bottom: 4px; font-weight: 600;">Rata-rata Sensor</div>

    <div class="popup-row">
      <span class="popup-label">💧 Kel. Tanah</span>
      <span class="popup-value">
        ${plotStats.avgMoisture}%
        <span class="cell-badge ${moistBadge}">${moistLabel}</span>
      </span>
    </div>
    <div style="font-size: 10px; color: #5a7466; padding: 0 0 3px 22px;">
      Min ${plotStats.minMoisture}% — Maks ${plotStats.maxMoisture}%
    </div>

    <div class="popup-row">
      <span class="popup-label">⚗️ pH Tanah</span>
      <span class="popup-value">
        ${plotStats.avgPh}
        <span class="cell-badge ${phBadge}">${phLabel}</span>
      </span>
    </div>
    <div style="font-size: 10px; color: #5a7466; padding: 0 0 3px 22px;">
      Min ${plotStats.minPh} — Maks ${plotStats.maxPh}
    </div>

    <div class="popup-row">
      <span class="popup-label">☀️ Cahaya</span>
      <span class="popup-value">${plotStats.avgLight} lux</span>
    </div>

    <div class="popup-row">
      <span class="popup-label">📍 Koordinat</span>
      <span class="popup-value">${row.lat.toFixed(5)}, ${row.lon.toFixed(5)}</span>
    </div>

    <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.08);">
      <div style="font-size: 11px; color: #8fa89a; text-transform: uppercase; letter-spacing: 0.5px;
                  margin-bottom: 4px; font-weight: 600;">🌱 Rekomendasi Tanaman</div>
      ${cropsHtml}
    </div>

    <div style="margin-top: 8px; text-align: center;">
      <span class="popup-badge ${status.badgeClass}">${status.label}</span>
    </div>
  `;
}

// ──────────────────────────────────────────────
// CONVEX HULL
// ──────────────────────────────────────────────

/**
 * Draw a convex hull polygon around all plot points using Turf.js.
 * Adds a subtle boundary showing the monitored area.
 */
function drawConvexHull(plots) {
  try {
    const points = turf.featureCollection(
      plots.map(p => turf.point([p.lon, p.lat]))
    );

    const hull = turf.convex(points);
    if (!hull) return;

    // Buffer tipis (~5m) sebagai batas visual area petak sawah
    const buffered = turf.buffer(hull, 0.005, { units: 'kilometers' });

    L.geoJSON(buffered || hull, {
      interactive: false,
      style: {
        color: '#2ecc71',
        weight: 2,
        opacity: 0.5,
        fillColor: '#2ecc71',
        fillOpacity: 0.08,
        dashArray: '6, 4'
      }
    }).addTo(hullLayer);

    // Compute area in hectares
    const areaM2 = turf.area(buffered || hull);
    const areaHa = (areaM2 / 10000).toFixed(2);

    // Add area label at centroid
    const centroid = turf.centroid(hull);
    const [cLon, cLat] = centroid.geometry.coordinates;
    
    L.marker([cLat, cLon], {
      interactive: false,
      icon: L.divIcon({
        className: 'area-label',
        html: `<div style="
          background: rgba(15,30,20,0.85);
          color: #2ecc71;
          padding: 4px 10px;
          border-radius: 8px;
          font-size: 12px;
          font-weight: 600;
          font-family: Inter, sans-serif;
          white-space: nowrap;
          border: 1px solid rgba(46,204,113,0.3);
        ">📐 ~${areaHa} ha</div>`,
        iconSize: null,
        iconAnchor: [40, 10]
      })
    }).addTo(hullLayer);

  } catch (e) {
    console.warn('Convex hull computation failed:', e);
  }
}

/**
 * Highlight a specific plot marker on the map.
 * @param {string} plotId - Plot ID to highlight
 */
export function highlightPlot(plotId) {
  if (!map || !markersLayer) return;
  markersLayer.eachLayer(layer => {
    if (layer.getPopup && layer.getPopup()) {
      const content = layer.getPopup().getContent();
      if (content && content.includes(plotId)) {
        map.setView(layer.getLatLng(), 17, { animate: true });
        layer.openPopup();
      }
    }
  });
}

/**
 * Get the map instance.
 * @returns {L.Map|null}
 */
export function getMap() {
  return map;
}
