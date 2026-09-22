/**
 * main.js — Orchestrator & Event Wiring
 * 
 * Central module that imports all others, manages application state,
 * handles events, and coordinates data flow between components.
 */

import { parseCSVFile, exportToCSV, getPlotIds, filterData, getLatestPerPlot, computeSummary } from './parser.js';
import { initMap, updateMarkers } from './map.js?v=2';
import { fetchWeather, renderWeatherCard } from './weather.js';
import { calculateFuzzyTopsis, renderSPKResults, DEFAULT_WEIGHTS } from './spk.js';
import { renderTable, updateTable } from './table.js';
import { renderCharts } from './charts.js';

// ──────────────────────────────────────────────
// APPLICATION STATE
// ──────────────────────────────────────────────

const state = {
  rawData: [],        // All parsed CSV data
  filteredData: [],   // After applying filters
  weatherData: null,  // Cached weather data
  plotIds: [],        // Unique plot IDs
  selectedPlot: null, // Currently selected plot filter (null = all)
  startDate: null,
  endDate: null
};

// ──────────────────────────────────────────────
// INITIALIZATION
// ──────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  // Initialize map
  initMap('map');

  // Setup upload zone
  setupUploadZone();

  // Setup sample data button
  setupSampleDataButton();

  // Setup filter controls
  setupFilters();

  // Setup navigation
  setupNavigation();

  // Setup scroll animations
  setupScrollAnimations();

  // Listen for CSV export event from table.js
  document.addEventListener('export-csv', handleExportCSV);

  // Show initial empty states
  renderEmptyStates();

  console.log('🌾 Smart Agricultural Dashboard initialized');
});

// ──────────────────────────────────────────────
// CSV UPLOAD
// ──────────────────────────────────────────────

function setupUploadZone() {
  const dropzone = document.getElementById('uploadZone');
  const fileInput = document.getElementById('csvFileInput');

  if (!dropzone || !fileInput) return;

  // Click to open file picker
  dropzone.addEventListener('click', () => fileInput.click());

  // File selected via picker
  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      handleFileUpload(e.target.files[0]);
    }
  });

  // Drag and drop events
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

/**
 * Setup the "Load Sample Data" button.
 * Fetches data/sample.csv and processes it as if uploaded.
 */
function setupSampleDataButton() {
  const btn = document.getElementById('btnLoadSample');
  if (!btn) return;

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Memuat...';
    try {
      const response = await fetch('data/sample.csv');
      if (!response.ok) throw new Error('File sample.csv tidak ditemukan.');
      const text = await response.text();
      // Create a File-like Blob for the parser
      const blob = new Blob([text], { type: 'text/csv' });
      const file = new File([blob], 'sample.csv', { type: 'text/csv' });
      await handleFileUpload(file);
    } catch (e) {
      showToast('error', `Gagal memuat data sampel: ${e.message}`);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '📄 Muat Data Sampel';
    }
  });
}

async function handleFileUpload(file) {
  const statusEl = document.getElementById('fileStatus');
  
  try {
    showToast('info', `Memproses file: ${file.name}...`);
    
    // Parse CSV
    const result = await parseCSVFile(file);
    
    // Show warnings if any
    result.warnings.forEach(w => showToast('warning', w));

    // Update state
    state.rawData = result.data;
    state.filteredData = [...result.data];
    state.plotIds = getPlotIds(result.data);
    state.selectedPlot = null;
    state.startDate = null;
    state.endDate = null;

    // Update file status
    if (statusEl) {
      statusEl.innerHTML = `
        <div class="file-status">
          <span class="file-status__dot"></span>
          <span>${file.name} — ${result.data.length} data, ${state.plotIds.length} plot</span>
        </div>
      `;
    }

    // Populate filter dropdowns
    populateFilters();

    // Update all dashboard sections
    await updateDashboard();

    showToast('success', `Berhasil memuat ${result.data.length} data dari ${state.plotIds.length} plot.`);

  } catch (error) {
    showToast('error', error.message);
    console.error('CSV upload error:', error);
    if (statusEl) {
      statusEl.innerHTML = `
        <div class="file-status" style="background: rgba(231,76,60,0.1); color: #e74c3c;">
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
      state.selectedPlot = plotSelect.value || null;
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
      state.selectedPlot = null;
      state.startDate = null;
      state.endDate = null;
      if (plotSelect) plotSelect.value = '';
      if (dateStart) dateStart.value = '';
      if (dateEnd) dateEnd.value = '';
      applyFilters();
      showToast('info', 'Filter telah direset.');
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
  state.filteredData = filterData(
    state.rawData,
    state.selectedPlot,
    state.startDate,
    state.endDate
  );

  await updateDashboard();
}

// ──────────────────────────────────────────────
// DASHBOARD UPDATE — orchestrates all sections
// ──────────────────────────────────────────────

async function updateDashboard() {
  const data = state.filteredData;
  const latestPerPlot = getLatestPerPlot(data);

  // 1. Fetch weather data (use first plot's coordinates)
  if (latestPerPlot.length > 0) {
    const firstPlot = latestPerPlot[0];
    try {
      state.weatherData = await fetchWeather(firstPlot.lat, firstPlot.lon);
    } catch (e) {
      console.warn('Weather fetch failed:', e);
    }
  }

  // 2. Update summary cards
  updateSummaryCards(data);

  // 3. Update map markers (pass full data for per-plot stats + crop recommendations)
  const weatherHumidity = state.weatherData?.avgHumidity ?? 70;
  updateMarkers(latestPerPlot, data, weatherHumidity);

  // 4. Update data table
  updateTable(data);

  // 5. Render weather card
  const weatherContainer = document.getElementById('weatherCard');
  if (weatherContainer && state.weatherData) {
    renderWeatherCard(state.weatherData, weatherContainer);
  }

  // 6. Update charts
  renderCharts(data, 'chartsContainer', state.weatherData);

  // 7. Run SPK / Fuzzy TOPSIS
  runSPK(data);
}

// ──────────────────────────────────────────────
// SUMMARY CARDS
// ──────────────────────────────────────────────

function updateSummaryCards(data) {
  const summary = computeSummary(data);

  // Total Plots
  const plotVal = document.getElementById('summaryPlots');
  if (plotVal) plotVal.textContent = summary.totalPlots;

  // Average Moisture
  const moistVal = document.getElementById('summaryMoisture');
  const moistBadge = document.getElementById('badgeMoisture');
  if (moistVal) moistVal.textContent = `${summary.avgMoisture}%`;
  if (moistBadge) {
    if (summary.avgMoisture < 15) {
      moistBadge.textContent = 'Kritis';
      moistBadge.className = 'summary-card__badge badge--danger';
    } else if (summary.avgMoisture < 30) {
      moistBadge.textContent = 'Kering';
      moistBadge.className = 'summary-card__badge badge--warning';
    } else {
      moistBadge.textContent = 'Normal';
      moistBadge.className = 'summary-card__badge badge--good';
    }
  }

  // Average pH
  const phVal = document.getElementById('summaryPH');
  const phBadge = document.getElementById('badgePH');
  if (phVal) phVal.textContent = summary.avgPh;
  if (phBadge) {
    if (summary.avgPh < 5.5 || summary.avgPh > 7.5) {
      phBadge.textContent = 'Kurang Ideal';
      phBadge.className = 'summary-card__badge badge--warning';
    } else {
      phBadge.textContent = 'Ideal';
      phBadge.className = 'summary-card__badge badge--good';
    }
  }

  // Average Light
  const lightVal = document.getElementById('summaryLight');
  if (lightVal) lightVal.textContent = `${summary.avgLight}`;
}

// ──────────────────────────────────────────────
// SPK — FUZZY TOPSIS
// ──────────────────────────────────────────────

function runSPK(data) {
  if (data.length === 0) return;

  const summary = computeSummary(data);
  
  // Average sensor values for SPK input
  const sensorAvg = {
    soil_moisture: summary.avgMoisture,
    ph: summary.avgPh,
    light_intensity: summary.avgLight
  };

  // Weather humidity (from Open-Meteo or default)
  const weatherHumidity = state.weatherData?.avgHumidity ?? 70;

  // Run Fuzzy TOPSIS
  const results = calculateFuzzyTopsis(sensorAvg, weatherHumidity, DEFAULT_WEIGHTS);

  // Render results
  const rankingContainer = document.getElementById('spkRanking');
  const detailContainer = document.getElementById('spkDetail');
  renderSPKResults(results, rankingContainer, detailContainer);
}

// ──────────────────────────────────────────────
// CSV EXPORT
// ──────────────────────────────────────────────

function handleExportCSV() {
  try {
    const dataToExport = state.filteredData.length > 0 ? state.filteredData : state.rawData;
    const timestamp = new Date().toISOString().slice(0, 10);
    exportToCSV(dataToExport, `sensor_data_${timestamp}.csv`);
    showToast('success', 'Data berhasil di-export ke CSV.');
  } catch (error) {
    showToast('error', error.message);
  }
}

// ──────────────────────────────────────────────
// NAVIGATION
// ──────────────────────────────────────────────

function setupNavigation() {
  // Mobile menu toggle
  const toggle = document.getElementById('navToggle');
  const links = document.getElementById('navLinks');

  if (toggle && links) {
    toggle.addEventListener('click', () => {
      links.classList.toggle('open');
      toggle.textContent = links.classList.contains('open') ? '✕' : '☰';
    });

    // Close menu on link click (mobile)
    links.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => {
        links.classList.remove('open');
        toggle.textContent = '☰';
      });
    });
  }

  // Active section highlighting
  const sections = document.querySelectorAll('.section[id]');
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
  }, { rootMargin: '-20% 0px -60% 0px' });

  sections.forEach(section => observer.observe(section));
}

// ──────────────────────────────────────────────
// SCROLL ANIMATIONS
// ──────────────────────────────────────────────

function setupScrollAnimations() {
  const elements = document.querySelectorAll('.animate-on-scroll');
  
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });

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
    <button class="toast__close" onclick="this.parentElement.remove()">✕</button>
  `;

  container.appendChild(toast);

  // Auto-remove after 5 seconds
  setTimeout(() => {
    if (toast.parentElement) {
      toast.style.animation = 'slideOut 0.3s ease forwards';
      setTimeout(() => toast.remove(), 300);
    }
  }, 5000);
}

// ──────────────────────────────────────────────
// EMPTY STATES
// ──────────────────────────────────────────────

function renderEmptyStates() {
  // Table empty state
  const tableContainer = document.getElementById('tableContainer');
  if (tableContainer) {
    tableContainer.innerHTML = `
      <div class="table-wrapper">
        <div class="empty-state">
          <div class="empty-state__icon">📋</div>
          <div class="empty-state__text">Belum ada data</div>
          <div class="empty-state__hint">Upload file CSV pada bagian Kontrol Data untuk menampilkan tabel.</div>
        </div>
      </div>
    `;
  }

  // Charts empty state
  const chartsContainer = document.getElementById('chartsContainer');
  if (chartsContainer) {
    chartsContainer.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">📈</div>
        <div class="empty-state__text">Belum ada data untuk grafik</div>
        <div class="empty-state__hint">Upload file CSV terlebih dahulu.</div>
      </div>
    `;
  }

  // SPK empty state
  const spkRanking = document.getElementById('spkRanking');
  if (spkRanking) {
    spkRanking.innerHTML = `
      <div class="spk-ranking">
        <div class="spk-ranking__header">🏆 Ranking Komoditas</div>
        <div class="empty-state" style="padding: 2rem;">
          <div class="empty-state__icon">🧮</div>
          <div class="empty-state__text">Menunggu data sensor</div>
          <div class="empty-state__hint">Rekomendasi komoditas akan muncul setelah data CSV di-upload.</div>
        </div>
      </div>
    `;
  }
}
