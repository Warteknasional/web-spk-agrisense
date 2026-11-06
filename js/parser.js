/**
 * parser.js — Telemetry Data Processing & Export Utilities
 * 
 * Provides filtering, aggregation, summary metrics, and client-side export
 * for sensor telemetry streaming from Google Cloud Firestore.
 */

/**
 * Export data array as a downloadable CSV file using pure vanilla JavaScript.
 * 
 * @param {Object[]} data - Array of row objects
 * @param {string} filename - Output filename
 */
export function exportToCSV(data, filename = 'agrisense_telemetri.csv') {
  if (!data || data.length === 0) {
    throw new Error('Tidak ada data telemetri untuk di-export.');
  }

  // Determine headers from keys (excluding internal _ prefixed keys)
  const sample = data[0];
  const keys = Object.keys(sample).filter(k => !k.startsWith('_'));
  
  const headerLine = keys.join(',');
  const rowLines = data.map(row => {
    return keys.map(k => {
      let val = row[k];
      if (val === null || val === undefined) return '';
      if (typeof val === 'string' && (val.includes(',') || val.includes('"') || val.includes('\n'))) {
        return `"${val.replace(/"/g, '""')}"`;
      }
      return String(val);
    }).join(',');
  });

  const csvString = [headerLine, ...rowLines].join('\r\n');
  const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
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
  // Data is sorted by timestamp ascending, so last entry wins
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
    moisture: acc.moisture + (Number(r.soil_moisture) || 0),
    ph: acc.ph + (Number(r.ph) || 0)
  }), { moisture: 0, ph: 0 });

  return {
    totalPlots: plots.size,
    avgMoisture: +(sum.moisture / data.length).toFixed(1),
    avgPh: +(sum.ph / data.length).toFixed(1)
  };
}
