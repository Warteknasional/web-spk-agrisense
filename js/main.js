/**
 * main.js — AgriSense Spatial OS Orchestrator & Event Bus
 * 
 * Central module managing:
 * 1. GIS Spatial HUD (Leaflet, BIG boundary, 4 plots, landmark, basemap toggle)
 * 2. Real-time / Demo Telemetry & SPK Fuzzy TOPSIS integration
 * 3. Synchronization between Map Polygons and Plot Chips
 * 4. ESP32 CSV Data Parsing & Analytics (Charts & Table)
 */

import { parseCSVFile, exportToCSV, getPlotIds, filterData, getLatestPerPlot, computeSummary } from './parser.js';
import { initMap, loadGis, selectPlot, onPlotSelect, resetView, setBasemap, onMouseMove, getPlotCentroid, getPlotFeatures } from './map.js';
import { fetchWeather, renderWeatherCard } from './weather.js';
import { calculateFuzzyTopsis, renderSPKResults, SPK_CONFIG } from './spk.js';
import { renderTable, updateTable } from './table.js';
import { renderCharts } from './charts.js';

// ──────────────────────────────────────────────
// APPLICATION STATE
// ──────────────────────────────────────────────

const state = {
  isDemo: true,            // Starts in DEMO mode until CSV is uploaded
  selectedPlotId: 'argo_01', // Active plot ID
  plotsMetadata: new Map(),// Metadata from GeoJSON
  demoTelemetry: {
    argo_01: {
      plot_id: 'argo_01',
      name: 'Blok Argo-01 (Dusun Klerek)',
      dusun: 'Dusun Klerek, Desa Torongrejo',
      luas_ha: 0.85,
      jenis_tanah: 'Andosol',
      sensor_node: 'ESP32-BATU-01',
      status_validasi_geometri: 'Placeholder Terkalibrasi Skala (0.85 Ha) - Menunggu Tracking GPS NEO-6M',
      soil_moisture: 58.4,
      ph: 6.4,
      air_temp: 21.8,
      humidity: 78.0
    },
    argo_02: {
      plot_id: 'argo_02',
      name: 'Blok Argo-02 (Dusun Krajan - Poktan Argo Mulyo)',
      dusun: 'Dusun Krajan, Desa Torongrejo',
      luas_ha: 1.20,
      jenis_tanah: 'Lempung Berpasir',
      sensor_node: 'ESP32-BATU-02',
      status_validasi_geometri: 'Placeholder Terkalibrasi Skala (1.20 Ha) - Menunggu Tracking GPS NEO-6M',
      soil_moisture: 62.1,
      ph: 6.6,
      air_temp: 22.4,
      humidity: 74.0
    },
    argo_03: {
      plot_id: 'argo_03',
      name: 'Blok Argo-03 (Lembah Brantas Torongrejo)',
      dusun: 'Dusun Krajan Selatan, Desa Torongrejo',
      luas_ha: 0.95,
      jenis_tanah: 'Tanah Humus Aluvial',
      sensor_node: 'ESP32-BATU-03',
      status_validasi_geometri: 'Placeholder Terkalibrasi Skala (0.95 Ha) - Menunggu Tracking GPS NEO-6M',
      soil_moisture: 68.5,
      ph: 6.8,
      air_temp: 20.6,
      humidity: 82.0
    },
    argo_04: {
      plot_id: 'argo_04',
      name: 'Blok Argo-04 (Dusun Ngujung Timur)',
      dusun: 'Dusun Ngujung, Desa Torongrejo',
      luas_ha: 1.50,
      jenis_tanah: 'Inceptisol',
      sensor_node: 'ESP32-BATU-04',
      status_validasi_geometri: 'Placeholder Terkalibrasi Skala (1.50 Ha) - Menunggu Tracking GPS NEO-6M',
      soil_moisture: 52.0,
      ph: 6.1,
      air_temp: 23.1,
      humidity: 71.0
    }
  },
  rawData: [],            // Parsed CSV data
  filteredData: [],       // Filtered CSV data
  weatherDataPerPlot: new Map(), // Cached weather per plot
  activeWeatherData: null,
  plotIds: ['argo_01', 'argo_02', 'argo_03', 'argo_04'],
  startDate: null,
  endDate: null
};

// ──────────────────────────────────────────────
// INITIALIZATION
// ──────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
  // 1. Initialize Map
  initMap('map');

  // 2. Setup HUD Controls & Events
  setupHudControls();

  // 3. Setup Navigation & Animations
  setupNavigation();
  setupScrollAnimations();

  // 4. Setup Upload & Filters for lower sections
  setupUploadZone();
  setupFilters();

  // Listen for CSV export event
  document.addEventListener('export-csv', handleExportCSV);

  // 5. Load GIS Data (BIG Boundary & Plots)
  await initializeGisData();

  // 6. Initialize HUD Display in DEMO Mode
  updateHudForPlot(state.selectedPlotId);

  // 7. Update bottom sections initial view
  renderInitialStates();

  console.log('🌾 AgriSense Spatial OS initialized in DEMO mode');
});

// ──────────────────────────────────────────────
// GIS DATA LOADER
// ──────────────────────────────────────────────

async function initializeGisData() {
  try {
    const gisResult = await loadGis({
      boundaryUrl: 'gis/batas_desa_torongrejo_BIG.geojson',
      plotsUrl: 'gis/lahan_agrisense_placeholder.geojson'
    });

    if (gisResult && gisResult.plots) {
      gisResult.plots.forEach(f => {
        const pId = f.properties?.plot_id;
        if (pId) {
          state.plotsMetadata.set(pId, f.properties);
        }
      });
    }

    // Set initial plot selection
    selectPlot(state.selectedPlotId);
    showToast('info', 'Data spasial batas BIG & 4 blok lahan berhasil dimuat.');
  } catch (err) {
    console.error('Gagal memuat berkas GIS:', err);
    showToast('error', 'Gagal memuat data GIS. Menggunakan koordinat pusat desa fallback.');
  }
}

// ──────────────────────────────────────────────
// HUD CONTROLS & INTERACTION
// ──────────────────────────────────────────────

function setupHudControls() {
  // Basemap switchers
  const btnEsri = document.getElementById('btnBasemapEsri');
  const btnCarto = document.getElementById('btnBasemapCarto');
  if (btnEsri && btnCarto) {
    btnEsri.addEventListener('click', () => {
      setBasemap('esri');
      btnEsri.classList.add('hud-btn--active');
      btnCarto.classList.remove('hud-btn--active');
    });

    btnCarto.addEventListener('click', () => {
      setBasemap('carto');
      btnCarto.classList.add('hud-btn--active');
      btnEsri.classList.remove('hud-btn--active');
    });
  }

  // Reset Zoom Button
  const btnReset = document.getElementById('btnResetZoom');
  if (btnReset) {
    btnReset.addEventListener('click', () => {
      resetView();
    });
  }

  // Live coordinates from map mousemove
  const coordsEl = document.getElementById('hudCoordsLive');
  onMouseMove((coordStr) => {
    if (coordsEl) coordsEl.textContent = coordStr;
  });

  // Map Polygon Click sync
  onPlotSelect((plotId) => {
    state.selectedPlotId = plotId;
    updatePlotChips(plotId);
    updateHudForPlot(plotId);
  });

  // Topbar Plot Chips click
  const chipsContainer = document.getElementById('plotChipsContainer');
  if (chipsContainer) {
    chipsContainer.addEventListener('click', (e) => {
      const chip = e.target.closest('.plot-chip');
      if (chip && chip.dataset.plot) {
        const plotId = chip.dataset.plot;
        state.selectedPlotId = plotId;
        selectPlot(plotId);
        updatePlotChips(plotId);
        updateHudForPlot(plotId);
      }
    });
  }

  // Panel Collapsible Toggles
  const btnToggleLeft = document.getElementById('btnToggleLeft');
  const panelLeft = document.getElementById('panelLeft');
  if (btnToggleLeft && panelLeft) {
    btnToggleLeft.addEventListener('click', () => {
      panelLeft.classList.toggle('collapsed');
      const icon = btnToggleLeft.querySelector('.toggle-icon');
      if (icon) {
        icon.textContent = panelLeft.classList.contains('collapsed') ? '▶' : '◀';
      }
    });
  }

  const btnToggleRight = document.getElementById('btnToggleRight');
  const panelRight = document.getElementById('panelRight');
  if (btnToggleRight && panelRight) {
    btnToggleRight.addEventListener('click', () => {
      panelRight.classList.toggle('collapsed');
      const icon = btnToggleRight.querySelector('.toggle-icon');
      if (icon) {
        icon.textContent = panelRight.classList.contains('collapsed') ? '◀' : '▶';
      }
    });
  }

  // Mobile Bottom Sheet Tabs (<768px)
  const mobileTabs = document.getElementById('hudMobileTabs');
  if (mobileTabs) {
    mobileTabs.addEventListener('click', (e) => {
      const tab = e.target.closest('.hud-mobile-tab');
      if (!tab) return;
      const target = tab.dataset.tab;

      mobileTabs.querySelectorAll('.hud-mobile-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');

      if (target === 'telemetry') {
        panelLeft?.classList.add('mobile-active');
        panelRight?.classList.remove('mobile-active');
      } else {
        panelRight?.classList.add('mobile-active');
        panelLeft?.classList.remove('mobile-active');
      }
    });

    // Default mobile active panel
    panelLeft?.classList.add('mobile-active');
  }

  // Smooth scroll for "Buka Panel Grafik & Tabel"
  const btnScroll = document.getElementById('btnScrollDown');
  if (btnScroll) {
    btnScroll.addEventListener('click', (e) => {
      e.preventDefault();
      document.querySelector('#kontrol')?.scrollIntoView({ behavior: 'smooth' });
    });
  }
}

function updatePlotChips(activePlotId) {
  const chips = document.querySelectorAll('.plot-chip');
  chips.forEach(chip => {
    chip.classList.toggle('active', chip.dataset.plot === activePlotId);
  });
}

// ──────────────────────────────────────────────
// UPDATE HUD STATE (LEFT & RIGHT PANELS)
// ──────────────────────────────────────────────

async function updateHudForPlot(plotId) {
  // Update topic chip
  const topicChip = document.getElementById('hudTopicChip');
  if (topicChip) {
    topicChip.textContent = `lahan/${plotId}/telemetry`;
  }

  // Resolve plot metadata
  const meta = state.plotsMetadata.get(plotId) || state.demoTelemetry[plotId] || {};
  const metaName = meta.name || `Blok ${plotId.toUpperCase()}`;
  const metaDusun = meta.dusun ? `${meta.dusun}, Desa Torongrejo` : 'Desa Torongrejo, Kota Batu';
  const metaLuas = meta.luas_ha ? `${meta.luas_ha} Ha` : '0.85 Ha';
  const metaTanah = meta.jenis_tanah || 'Andosol';
  const metaNode = meta.sensor_node || 'ESP32-BATU-01';
  const metaGeom = meta.status_validasi_geometri || 'Placeholder Terkalibrasi Skala - Menunggu Tracking GPS NEO-6M';

  // Update Left Panel: Metadata
  const elName = document.getElementById('plotMetaName');
  const elDusun = document.getElementById('plotMetaDusun');
  const elLuas = document.getElementById('plotMetaLuas');
  const elTanah = document.getElementById('plotMetaTanah');
  const elNode = document.getElementById('plotMetaNode');
  const elGeom = document.getElementById('plotGeometryStatus');

  if (elName) elName.textContent = metaName;
  if (elDusun) elDusun.textContent = metaDusun;
  if (elLuas) elLuas.textContent = `📐 ${metaLuas}`;
  if (elTanah) elTanah.textContent = `🌱 ${metaTanah}`;
  if (elNode) elNode.textContent = metaNode;
  if (elGeom) elGeom.textContent = metaGeom;

  // Resolve telemetry readings (DEMO vs REAL)
  let telemetry = {};
  if (state.isDemo) {
    telemetry = { ...(state.demoTelemetry[plotId] || state.demoTelemetry.argo_01) };
  } else {
    // Look up latest reading from uploaded CSV for this plot
    const plotRows = state.rawData.filter(r => r.plot_id === plotId);
    if (plotRows.length > 0) {
      const latest = plotRows[plotRows.length - 1];
      telemetry.soil_moisture = latest.soil_moisture;
      telemetry.ph = latest.ph;
    } else {
      // Fallback to average or demo
      telemetry.soil_moisture = state.demoTelemetry[plotId]?.soil_moisture || 55;
      telemetry.ph = state.demoTelemetry[plotId]?.ph || 6.5;
    }
  }

  // Fetch weather for this plot's centroid
  const [lat, lon] = getPlotCentroid(plotId);
  try {
    const weather = await fetchWeather(lat, lon);
    state.activeWeatherData = weather;
    telemetry.air_temp = typeof weather.air_temp === 'number' ? weather.air_temp : (weather.avgTemperature || 22.0);
    telemetry.humidity = typeof weather.humidity === 'number' ? weather.humidity : (weather.avgHumidity || 75.0);
  } catch (err) {
    console.warn('Weather fetch error for plot:', plotId, err);
    telemetry.air_temp = telemetry.air_temp || 22.0;
    telemetry.humidity = telemetry.humidity || 75.0;
  }

  // Run SPK Fuzzy TOPSIS for this plot
  const spkResults = calculateFuzzyTopsis(
    { soil_moisture: telemetry.soil_moisture, ph: telemetry.ph },
    { air_temp: telemetry.air_temp, humidity: telemetry.humidity },
    SPK_CONFIG.weights
  );

  const top1 = spkResults[0];

  // Update Left Panel: Telemetry Cards
  updateTelemetryCards(telemetry, top1);

  // Update Right Panel: SPK Showcase
  updateSpkShowcase(spkResults, telemetry);

  // Update Bottom Hero Summary Cards
  updateSummaryHero(telemetry);
}

function updateTelemetryCards(telemetry, topCommodity) {
  const opt = topCommodity ? topCommodity.optimal : {};

  // Soil Moisture
  const elValM = document.getElementById('teleValMoisture');
  const elBadgeM = document.getElementById('teleBadgeMoisture');
  const elSubM = document.getElementById('teleSubMoisture');
  if (elValM) elValM.innerHTML = `${Number(telemetry.soil_moisture).toFixed(1)}<span class="unit">%</span>`;

  if (opt.soil_moisture) {
    const [minM, maxM] = opt.soil_moisture;
    if (elSubM) elSubM.textContent = `Rentang ideal: ${minM}–${maxM}% (${topCommodity.name})`;
    if (elBadgeM) {
      if (telemetry.soil_moisture >= minM && telemetry.soil_moisture <= maxM) {
        elBadgeM.textContent = 'Optimal';
        elBadgeM.className = 'telemetry-card__badge';
      } else if (telemetry.soil_moisture < minM) {
        elBadgeM.textContent = 'Kering';
        elBadgeM.className = 'telemetry-card__badge telemetry-card__badge--warning';
      } else {
        elBadgeM.textContent = 'Basah';
        elBadgeM.className = 'telemetry-card__badge telemetry-card__badge--warning';
      }
    }
  }

  // pH
  const elValP = document.getElementById('teleValPH');
  const elBadgeP = document.getElementById('teleBadgePH');
  const elSubP = document.getElementById('teleSubPH');
  if (elValP) elValP.innerHTML = `${Number(telemetry.ph).toFixed(2)}<span class="unit">pH</span>`;

  if (opt.ph) {
    const [minP, maxP] = opt.ph;
    if (elSubP) elSubP.textContent = `Rentang ideal: ${minP}–${maxP} (${topCommodity.name})`;
    if (elBadgeP) {
      if (telemetry.ph >= minP && telemetry.ph <= maxP) {
        elBadgeP.textContent = 'Optimal';
        elBadgeP.className = 'telemetry-card__badge';
      } else if (telemetry.ph < minP) {
        elBadgeP.textContent = 'Asam';
        elBadgeP.className = 'telemetry-card__badge telemetry-card__badge--warning';
      } else {
        elBadgeP.textContent = 'Basa';
        elBadgeP.className = 'telemetry-card__badge telemetry-card__badge--warning';
      }
    }
  }

  // Air Temperature
  const elValT = document.getElementById('teleValTemp');
  const elBadgeT = document.getElementById('teleBadgeTemp');
  const elSubT = document.getElementById('teleSubTemp');
  const tempVal = Number(telemetry.air_temp || 22.0);
  if (elValT) elValT.innerHTML = `${tempVal.toFixed(1)}<span class="unit">°C</span>`;

  if (opt.air_temp) {
    const [minT, maxT] = opt.air_temp;
    if (elSubT) elSubT.textContent = `Ideal: ${minT}–${maxT}°C &bull; Open-Meteo`;
    if (elBadgeT) {
      if (tempVal >= minT && tempVal <= maxT) {
        elBadgeT.textContent = 'Optimal';
        elBadgeT.className = 'telemetry-card__badge';
      } else {
        elBadgeT.textContent = tempVal < minT ? 'Dingin' : 'Hangat';
        elBadgeT.className = 'telemetry-card__badge telemetry-card__badge--warning';
      }
    }
  }

  // Humidity
  const elValH = document.getElementById('teleValHumidity');
  const elBadgeH = document.getElementById('teleBadgeHumidity');
  const elSubH = document.getElementById('teleSubHumidity');
  const humVal = Number(telemetry.humidity || 75.0);
  if (elValH) elValH.innerHTML = `${humVal.toFixed(1)}<span class="unit">%</span>`;

  if (opt.humidity) {
    const [minH, maxH] = opt.humidity;
    if (elSubH) elSubH.textContent = `Ideal: ${minH}–${maxH}% &bull; Open-Meteo`;
    if (elBadgeH) {
      if (humVal >= minH && humVal <= maxH) {
        elBadgeH.textContent = 'Optimal';
        elBadgeH.className = 'telemetry-card__badge';
      } else {
        elBadgeH.textContent = humVal > maxH ? 'Lembap' : 'Kering';
        elBadgeH.className = 'telemetry-card__badge telemetry-card__badge--warning';
      }
    }
  }
}

function updateSpkShowcase(spkResults, telemetry) {
  const top = spkResults[0];
  if (!top) return;

  const emojiEl = document.getElementById('spkHeroEmoji');
  const nameEl = document.getElementById('spkHeroName');
  const scoreEl = document.getElementById('spkHeroScore');
  const percentEl = document.getElementById('spkHeroPercent');
  const barEl = document.getElementById('spkHeroBar');

  if (emojiEl) emojiEl.textContent = top.emoji;
  if (nameEl) nameEl.textContent = top.name;
  if (scoreEl) scoreEl.textContent = (top.score).toFixed(4);
  const pct = (top.score * 100).toFixed(1);
  if (percentEl) percentEl.textContent = `${pct}%`;
  if (barEl) barEl.style.width = `${pct}%`;

  // 4 Criteria Chips
  const chipsContainer = document.getElementById('spkCriteriaChips');
  if (chipsContainer) {
    const items = [
      {
        label: 'Kel. Tanah',
        val: `${Number(telemetry.soil_moisture).toFixed(1)}%`,
        range: `${top.optimal.soil_moisture[0]}–${top.optimal.soil_moisture[1]}%`,
        score: top.criteriaScores.soil_moisture
      },
      {
        label: 'pH Tanah',
        val: `${Number(telemetry.ph).toFixed(2)}`,
        range: `${top.optimal.ph[0]}–${top.optimal.ph[1]}`,
        score: top.criteriaScores.ph
      },
      {
        label: 'Suhu Udara',
        val: `${Number(telemetry.air_temp).toFixed(1)}°C`,
        range: `${top.optimal.air_temp[0]}–${top.optimal.air_temp[1]}°C`,
        score: top.criteriaScores.air_temp
      },
      {
        label: 'RH Udara',
        val: `${Number(telemetry.humidity).toFixed(1)}%`,
        range: `${top.optimal.humidity[0]}–${top.optimal.humidity[1]}%`,
        score: top.criteriaScores.humidity
      }
    ];

    chipsContainer.innerHTML = items.map(it => {
      let statusClass = 'status--match';
      let statusText = '✓ Sesuai';
      if (it.score < 0.6) {
        statusClass = 'status--miss';
        statusText = '✗ Jauh';
      } else if (it.score < 0.9) {
        statusClass = 'status--near';
        statusText = '~ Dekat';
      }

      return `
        <div class="criteria-fit-chip">
          <div class="criteria-fit-chip__header">
            <span>${it.label}</span>
            <span class="criteria-fit-chip__status ${statusClass}">${statusText}</span>
          </div>
          <div class="criteria-fit-chip__val mono">${it.val}</div>
          <div style="font-size: 10px; color: var(--clr-text-muted);">Ideal: ${it.range}</div>
        </div>
      `;
    }).join('');
  }

  // Ranks 2 - 5 List
  const runnerUpContainer = document.getElementById('spkRunnerUpList');
  if (runnerUpContainer) {
    const runners = spkResults.slice(1, 5);
    runnerUpContainer.innerHTML = runners.map(r => `
      <li class="runner-up-item">
        <div class="runner-up-item__info">
          <span class="runner-up-item__rank">#${r.rank}</span>
          <span>${r.emoji} ${r.name}</span>
        </div>
        <div class="runner-up-item__score mono">CC ${(r.score).toFixed(4)}</div>
      </li>
    `).join('');
  }

  // Also update full SPK section below
  const rankingEl = document.getElementById('spkRanking');
  const detailEl = document.getElementById('spkDetail');
  renderSPKResults(spkResults, rankingEl, detailEl, state.isDemo);
}

function updateSummaryHero(telemetry) {
  const moistVal = document.getElementById('summaryMoisture');
  const moistBadge = document.getElementById('badgeMoisture');
  const phVal = document.getElementById('summaryPH');
  const phBadge = document.getElementById('badgePH');
  const tempVal = document.getElementById('summaryTemp');

  if (moistVal) moistVal.textContent = `${Number(telemetry.soil_moisture).toFixed(1)}%`;
  if (moistBadge) {
    if (telemetry.soil_moisture < 30) {
      moistBadge.textContent = 'Kering';
      moistBadge.className = 'summary-card__badge badge--warning';
    } else {
      moistBadge.textContent = 'Optimal';
      moistBadge.className = 'summary-card__badge badge--good';
    }
  }

  if (phVal) phVal.textContent = Number(telemetry.ph).toFixed(2);
  if (phBadge) {
    if (telemetry.ph < 5.5 || telemetry.ph > 7.5) {
      phBadge.textContent = 'Kurang Ideal';
      phBadge.className = 'summary-card__badge badge--warning';
    } else {
      phBadge.textContent = 'Ideal';
      phBadge.className = 'summary-card__badge badge--good';
    }
  }

  if (tempVal) {
    tempVal.textContent = `${Number(telemetry.air_temp).toFixed(1)}°C`;
  }
}

// ──────────────────────────────────────────────
// CSV UPLOAD & PARSER INTEGRATION
// ──────────────────────────────────────────────

function setupUploadZone() {
  const dropzone = document.getElementById('uploadZone');
  const fileInput = document.getElementById('csvFileInput');

  if (!dropzone || !fileInput) return;

  dropzone.addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      handleFileUpload(e.target.files[0]);
    }
  });

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('dragover');
  });

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    const file = e.dataTransfer.files[0];
    if (file) handleFileUpload(file);
  });
}

async function handleFileUpload(file) {
  const statusEl = document.getElementById('fileStatus');

  try {
    showToast('info', `Memproses berkas CSV: ${file.name}...`);

    const result = await parseCSVFile(file);

    result.warnings.forEach(w => showToast('warning', w));

    // Update state to LIVE mode
    state.isDemo = false;
    state.rawData = result.data;
    state.filteredData = [...result.data];
    state.plotIds = getPlotIds(result.data);

    // Update badges
    const demoBadge = document.getElementById('hudDemoBadge');
    if (demoBadge) {
      demoBadge.textContent = 'LIVE — Log ESP32';
      demoBadge.style.background = 'rgba(16, 185, 129, 0.2)';
      demoBadge.style.color = '#34d399';
      demoBadge.style.borderColor = 'rgba(16, 185, 129, 0.5)';
      demoBadge.style.animation = 'none';
    }
    const leftDemoBadge = document.getElementById('hudLeftDemoBadge');
    if (leftDemoBadge) leftDemoBadge.style.display = 'none';
    const rightDemoBadge = document.getElementById('hudRightDemoBadge');
    if (rightDemoBadge) rightDemoBadge.style.display = 'none';

    // File status display
    if (statusEl) {
      statusEl.innerHTML = `
        <div class="file-status">
          <span class="file-status__dot"></span>
          <span>${file.name} — ${result.data.length} data sensor, ${state.plotIds.length} plot terdaftar</span>
        </div>
      `;
    }

    // Populate dropdowns & update views
    populateFilters();
    await updateDashboardViews();

    // Refresh HUD
    await updateHudForPlot(state.selectedPlotId);

    showToast('success', `Berhasil memuat ${result.data.length} data telemetri.`);

  } catch (error) {
    showToast('error', error.message);
    console.error('CSV upload error:', error);
    if (statusEl) {
      statusEl.innerHTML = `
        <div class="file-status" style="background: rgba(239,68,68,0.1); color: #f87171; border-color: rgba(239,68,68,0.3);">
          <span>❌ Gagal: ${error.message}</span>
        </div>
      `;
    }
  }
}

// ──────────────────────────────────────────────
// FILTERS
// ──────────────────────────────────────────────

function setupFilters() {
  const plotSelect = document.getElementById('filterPlot');
  const dateStart = document.getElementById('filterDateStart');
  const dateEnd = document.getElementById('filterDateEnd');
  const resetBtn = document.getElementById('btnReset');

  if (plotSelect) {
    plotSelect.addEventListener('change', () => {
      const val = plotSelect.value || null;
      if (val) {
        state.selectedPlotId = val;
        selectPlot(val);
        updatePlotChips(val);
        updateHudForPlot(val);
      }
      applyFilters();
    });
  }

  if (dateStart) {
    dateStart.addEventListener('change', () => {
      state.startDate = dateStart.value ? new Date(dateStart.value) : null;
      applyFilters();
    });
  }

  if (dateEnd) {
    dateEnd.addEventListener('change', () => {
      state.endDate = dateEnd.value ? new Date(dateEnd.value) : null;
      applyFilters();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      state.startDate = null;
      state.endDate = null;
      if (plotSelect) plotSelect.value = '';
      if (dateStart) dateStart.value = '';
      if (dateEnd) dateEnd.value = '';
      applyFilters();
      showToast('info', 'Filter data telah direset.');
    });
  }
}

function populateFilters() {
  const plotSelect = document.getElementById('filterPlot');
  if (!plotSelect) return;

  plotSelect.innerHTML = '<option value="">Semua Plot</option>';
  state.plotIds.forEach(id => {
    plotSelect.innerHTML += `<option value="${id}">${id}</option>`;
  });
}

async function applyFilters() {
  const plotSelect = document.getElementById('filterPlot');
  const plotFilter = plotSelect ? plotSelect.value || null : null;

  state.filteredData = filterData(
    state.rawData,
    plotFilter,
    state.startDate,
    state.endDate
  );

  await updateDashboardViews();
}

async function updateDashboardViews() {
  const data = state.filteredData.length > 0 ? state.filteredData : state.rawData;

  // 1. Update lower data table
  updateTable(data);

  // 2. Update trend charts
  renderCharts(data, 'chartsContainer', state.activeWeatherData);

  // 3. Render weather card
  const weatherContainer = document.getElementById('weatherCard');
  if (weatherContainer && state.activeWeatherData) {
    renderWeatherCard(state.activeWeatherData, weatherContainer);
  }
}

function renderInitialStates() {
  renderTable([], 'tableContainer');
  renderCharts([], 'chartsContainer', null);
}

// ──────────────────────────────────────────────
// CSV EXPORT
// ──────────────────────────────────────────────

function handleExportCSV() {
  try {
    const dataToExport = state.filteredData.length > 0 ? state.filteredData : state.rawData;
    if (!dataToExport || dataToExport.length === 0) {
      showToast('warning', 'Belum ada data untuk di-export.');
      return;
    }
    const timestamp = new Date().toISOString().slice(0, 10);
    exportToCSV(dataToExport, `agrisense_telemetri_${timestamp}.csv`);
    showToast('success', 'Data sensor berhasil di-export ke CSV.');
  } catch (error) {
    showToast('error', error.message);
  }
}

// ──────────────────────────────────────────────
// NAVIGATION & ANIMATIONS
// ──────────────────────────────────────────────

function setupNavigation() {
  const toggle = document.getElementById('navToggle');
  const links = document.getElementById('navLinks');

  if (toggle && links) {
    toggle.addEventListener('click', () => {
      links.classList.toggle('open');
      toggle.textContent = links.classList.contains('open') ? '✕' : '☰';
    });

    links.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => {
        links.classList.remove('open');
        toggle.textContent = '☰';
      });
    });
  }

  // Active section tracking
  const sections = document.querySelectorAll('section[id]');
  const navLinks = document.querySelectorAll('.navbar__links a');

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const id = entry.target.id;
        navLinks.forEach(link => {
          link.classList.toggle('active', link.getAttribute('href') === `#${id}`);
        });
      }
    });
  }, { rootMargin: '-30% 0px -50% 0px' });

  sections.forEach(section => observer.observe(section));
}

function setupScrollAnimations() {
  const elements = document.querySelectorAll('.animate-on-scroll');

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });

  elements.forEach(el => observer.observe(el));
}

// ──────────────────────────────────────────────
// TOAST NOTIFICATIONS
// ──────────────────────────────────────────────

function showToast(type, message) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const icons = {
    success: '✅',
    error: '❌',
    warning: '⚠️',
    info: 'ℹ️'
  };

  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.innerHTML = `
    <span class="toast__icon">${icons[type] || 'ℹ️'}</span>
    <span>${message}</span>
    <button class="toast__close" aria-label="Tutup notifikasi">✕</button>
  `;

  toast.querySelector('.toast__close').addEventListener('click', () => {
    toast.remove();
  });

  container.appendChild(toast);

  setTimeout(() => {
    if (toast.parentElement) {
      toast.style.animation = 'slideOut 0.3s ease forwards';
      setTimeout(() => toast.remove(), 300);
    }
  }, 4500);
}
