/**
 * parser.js — CSV Upload, Parse & Validation via PapaParse
 * 
 * Handles file upload, drag-and-drop, CSV parsing with column validation,
 * and CSV export functionality. All processing is client-side.
 * 
 * Sesuai format baru metodologi TA:
 * Kolom wajib: timestamp, plot_id, lat, lon, soil_moisture, ph
 * Kolom warisan/tambahan otomatis diabaikan dengan peringatan.
 */

import { getPlotFeatures } from './map.js';

// Kolom wajib CSV ESP32
export const REQUIRED_COLUMNS = ['timestamp', 'plot_id', 'lat', 'lon', 'soil_moisture', 'ph'];

/**
 * Parse a CSV file using PapaParse.
 * Validates required columns and data types.
 * 
 * @param {File} file - The CSV file to parse
 * @returns {Promise<{data: Object[], columns: string[], warnings: string[]}>}
 */
export function parseCSVFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('Tidak ada file yang dipilih.'));
      return;
    }

    // Validate file extension
    const ext = file.name.split('.').pop().toLowerCase();
    if (ext !== 'csv' && ext !== 'txt') {
      reject(new Error(`Format file "${ext}" tidak didukung. Gunakan file .csv`));
      return;
    }

    // Validate file size (max 50MB)
    if (file.size > 50 * 1024 * 1024) {
      reject(new Error('Ukuran file terlalu besar (maks 50MB).'));
      return;
    }

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      dynamicTyping: true,
      transformHeader: (header) => header.trim().toLowerCase().replace(/\s+/g, '_'),
      
      complete: (results) => {
        try {
          const validated = validateParsedData(results);
          resolve(validated);
        } catch (err) {
          reject(err);
        }
      },

      error: (error) => {
        reject(new Error(`Gagal membaca file CSV: ${error.message}`));
      }
    });
  });
}

/**
 * Validate parsed CSV data — check required columns, data types, and ranges.
 * 
 * @param {Object} parseResult - PapaParse result object
 * @returns {{data: Object[], columns: string[], warnings: string[]}}
 */
function validateParsedData(parseResult) {
  const { data, meta, errors: parseErrors } = parseResult;
  const rawFields = meta.fields ? meta.fields.map(f => f.toLowerCase().trim()) : [];
  const warnings = [];

  // Check for PapaParse errors
  if (parseErrors.length > 0) {
    const criticalErrors = parseErrors.filter(e => e.type === 'FieldMismatch' || e.type === 'Quotes');
    if (criticalErrors.length > 5) {
      throw new Error(`CSV mengandung ${criticalErrors.length} error parsing. Periksa format file.`);
    }
    warnings.push(`${parseErrors.length} baris memiliki peringatan parsing (diabaikan).`);
  }

  // Check empty file
  if (!data || data.length === 0) {
    throw new Error('File CSV kosong — tidak ada data yang ditemukan.');
  }

  // Check backward compatibility: any extra/deprecated columns are ignored with warning
  const extraCols = rawFields.filter(col => !REQUIRED_COLUMNS.includes(col));
  if (extraCols.length > 0) {
    warnings.push(`Kolom tambahan diabaikan: ${extraCols.join(', ')} (hanya kolom sensor resmi yang diproses).`);
  }

  // Check essential numeric & coordinate columns
  const baseEssential = ['timestamp', 'lat', 'lon', 'soil_moisture', 'ph'];
  const missingBase = baseEssential.filter(col => !rawFields.includes(col));
  if (missingBase.length > 0) {
    throw new Error(
      `Kolom wajib tidak ditemukan: ${missingBase.join(', ')}.\n` +
      `Kolom yang tersedia: ${rawFields.join(', ')}.\n` +
      `Format wajib: ${REQUIRED_COLUMNS.join(', ')}`
    );
  }

  // If plot_id column is missing, warn that it will be inferred from coordinates
  const hasPlotIdCol = rawFields.includes('plot_id');
  if (!hasPlotIdCol) {
    warnings.push('Kolom plot_id tidak ditemukan pada CSV — plot dipasangkan otomatis berdasarkan koordinat poligon.');
  }

  // Clean and validate each row
  const validRows = [];
  let skippedRows = 0;

  data.forEach((row, idx) => {
    // Skip entirely empty rows
    if (baseEssential.every(col => row[col] === null || row[col] === undefined || row[col] === '')) {
      skippedRows++;
      return;
    }

    const cleaned = cleanRow(row, idx);
    if (cleaned) {
      validRows.push(cleaned);
    } else {
      skippedRows++;
    }
  });

  if (validRows.length === 0) {
    throw new Error('Tidak ada data valid setelah validasi. Periksa format dan isi CSV.');
  }

  if (skippedRows > 0) {
    warnings.push(`${skippedRows} baris dilewati karena data tidak valid.`);
  }

  // Sort by timestamp ascending
  validRows.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  return {
    data: validRows,
    columns: REQUIRED_COLUMNS,
    warnings
  };
}

/**
 * Clean and validate a single data row.
 * Returns null if the row is invalid.
 */
function cleanRow(row, index) {
  const cleaned = {};

  // Timestamp — must be parseable
  const ts = new Date(row.timestamp);
  if (isNaN(ts.getTime())) return null;
  cleaned.timestamp = row.timestamp;
  cleaned._date = ts; // internal Date object for filtering/sorting

  // Latitude — must be in range -90 to 90
  const lat = parseFloat(row.lat);
  if (isNaN(lat) || lat < -90 || lat > 90) return null;
  cleaned.lat = lat;

  // Longitude — must be in range -180 to 180
  const lon = parseFloat(row.lon);
  if (isNaN(lon) || lon < -180 || lon > 180) return null;
  cleaned.lon = lon;

  // Soil moisture — percentage 0-100 (allow small sensor margin)
  const sm = parseFloat(row.soil_moisture);
  if (isNaN(sm) || sm < 0 || sm > 110) return null;
  cleaned.soil_moisture = Math.min(sm, 100);

  // pH — typical range 0-14
  const ph = parseFloat(row.ph);
  if (isNaN(ph) || ph < 0 || ph > 14) return null;
  cleaned.ph = ph;

  // Determine plot_id: use provided value or fallback to point-in-polygon
  if (row.plot_id !== undefined && row.plot_id !== null && String(row.plot_id).trim() !== '') {
    cleaned.plot_id = String(row.plot_id).trim();
  } else {
    cleaned.plot_id = inferPlotFromCoordinates(lat, lon);
  }

  cleaned._rowIndex = index;
  return cleaned;
}

/**
 * Infer plot_id from coordinates using Turf.js booleanPointInPolygon.
 * Fallback to nearest coordinate string if not inside any polygon.
 */
function inferPlotFromCoordinates(lat, lon) {
  try {
    const plotFeatures = getPlotFeatures();
    if (plotFeatures && plotFeatures.size > 0 && typeof turf !== 'undefined') {
      const pt = turf.point([lon, lat]);
      for (const [plotId, feature] of plotFeatures.entries()) {
        if (turf.booleanPointInPolygon(pt, feature)) {
          return plotId;
        }
      }
    }
  } catch (err) {
    console.warn('Point-in-polygon evaluation failed:', err);
  }

  return `${lat.toFixed(4)},${lon.toFixed(4)}`;
}

/**
 * Export data array as a downloadable CSV file.
 * 
 * @param {Object[]} data - Array of row objects
 * @param {string} filename - Output filename
 */
export function exportToCSV(data, filename = 'sensor_data.csv') {
  if (!data || data.length === 0) {
    throw new Error('Tidak ada data untuk di-export.');
  }

  // Exclude internal fields (prefixed with _)
  const exportData = data.map(row => {
    const clean = {};
    Object.keys(row).forEach(key => {
      if (!key.startsWith('_')) {
        clean[key] = row[key];
      }
    });
    return clean;
  });

  const csv = Papa.unparse(exportData);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Extract unique plot IDs from data.
 * @param {Object[]} data
 * @returns {string[]}
 */
export function getPlotIds(data) {
  return [...new Set(data.map(row => row.plot_id))].sort();
}

/**
 * Filter data by plot ID and date range.
 * @param {Object[]} data
 * @param {string|null} plotId - null for all plots
 * @param {Date|null} startDate
 * @param {Date|null} endDate
 * @returns {Object[]}
 */
export function filterData(data, plotId = null, startDate = null, endDate = null) {
  return data.filter(row => {
    if (plotId && row.plot_id !== plotId) return false;
    if (startDate && row._date < startDate) return false;
    if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      if (row._date > end) return false;
    }
    return true;
  });
}

/**
 * Get the latest reading per plot.
 * @param {Object[]} data
 * @returns {Object[]} One row per plot (the most recent)
 */
export function getLatestPerPlot(data) {
  const plotMap = new Map();
  // Data is already sorted by timestamp, so last entry wins
  data.forEach(row => {
    plotMap.set(row.plot_id, row);
  });
  return Array.from(plotMap.values());
}

/**
 * Compute averages for summary cards.
 * @param {Object[]} data
 * @returns {{totalPlots: number, avgMoisture: number, avgPh: number}}
 */
export function computeSummary(data) {
  if (data.length === 0) {
    return { totalPlots: 0, avgMoisture: 0, avgPh: 0 };
  }

  const plots = new Set(data.map(r => r.plot_id));
  const sum = data.reduce((acc, r) => ({
    moisture: acc.moisture + r.soil_moisture,
    ph: acc.ph + r.ph
  }), { moisture: 0, ph: 0 });

  return {
    totalPlots: plots.size,
    avgMoisture: +(sum.moisture / data.length).toFixed(1),
    avgPh: +(sum.ph / data.length).toFixed(1)
  };
}
