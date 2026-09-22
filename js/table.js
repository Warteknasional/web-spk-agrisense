/**
 * table.js — Sortable, Paginated Data Table
 * 
 * Renders sensor data in a sortable, paginated HTML table with
 * color-coded status badges for anomalous readings.
 */

const ROWS_PER_PAGE = 20;

let currentData = [];
let currentPage = 1;
let sortColumn = 'timestamp';
let sortDirection = 'desc';
let tableContainer = null;

/**
 * Initialize and render the data table.
 * @param {Object[]} data - Parsed sensor data
 * @param {string} containerId - DOM element ID
 */
export function renderTable(data, containerId) {
  tableContainer = document.getElementById(containerId);
  if (!tableContainer) return;

  currentData = [...data];
  currentPage = 1;
  sortColumn = 'timestamp';
  sortDirection = 'desc';

  // Sort initially by timestamp descending
  sortData();
  render();
}

/**
 * Update table with new filtered data.
 * Auto-initializes container if renderTable hasn't been called yet.
 * @param {Object[]} data
 */
export function updateTable(data) {
  // Auto-init container if not set — handles case where main.js
  // calls updateTable() directly without calling renderTable() first
  if (!tableContainer) {
    tableContainer = document.getElementById('tableContainer');
  }
  currentData = [...data];
  currentPage = 1;
  sortData();
  render();
}

/**
 * Sort data by the current sort column and direction.
 */
function sortData() {
  currentData.sort((a, b) => {
    let valA = a[sortColumn];
    let valB = b[sortColumn];

    // Handle date comparison
    if (sortColumn === 'timestamp') {
      valA = new Date(valA).getTime();
      valB = new Date(valB).getTime();
    }

    // Handle string comparison
    if (typeof valA === 'string' && typeof valB === 'string') {
      return sortDirection === 'asc'
        ? valA.localeCompare(valB)
        : valB.localeCompare(valA);
    }

    // Numeric comparison
    return sortDirection === 'asc' ? valA - valB : valB - valA;
  });
}

/**
 * Get column configuration for display.
 */
function getColumns() {
  return [
    { key: 'timestamp',       label: 'Waktu',            format: formatTimestamp },
    { key: 'plot_id',         label: 'Plot',             format: v => v },
    { key: 'lat',             label: 'Latitude',         format: v => v?.toFixed(4) },
    { key: 'lon',             label: 'Longitude',        format: v => v?.toFixed(4) },
    { key: 'soil_moisture',   label: 'Kel. Tanah (%)',   format: formatMoisture },
    { key: 'ph',              label: 'pH Tanah',         format: formatPH },
    { key: 'light_intensity', label: 'Cahaya (lux)',     format: formatLight }
  ];
}

/**
 * Render the complete table with toolbar and pagination.
 */
function render() {
  if (!tableContainer) return;

  const columns = getColumns();
  const totalPages = Math.ceil(currentData.length / ROWS_PER_PAGE);
  const startIdx = (currentPage - 1) * ROWS_PER_PAGE;
  const endIdx = Math.min(startIdx + ROWS_PER_PAGE, currentData.length);
  const pageData = currentData.slice(startIdx, endIdx);

  tableContainer.innerHTML = `
    <div class="table-wrapper">
      <div class="table-toolbar">
        <div class="table-toolbar__info">
          Menampilkan ${startIdx + 1}–${endIdx} dari ${currentData.length} data
        </div>
        <button class="btn btn--sm" id="btnExportCSV">
          📥 Export CSV
        </button>
      </div>

      ${currentData.length === 0 
        ? `<div class="empty-state">
            <div class="empty-state__icon">📋</div>
            <div class="empty-state__text">Belum ada data</div>
            <div class="empty-state__hint">Upload file CSV untuk menampilkan data.</div>
          </div>` 
        : `
      <div style="overflow-x: auto;">
        <table class="data-table">
          <thead>
            <tr>
              ${columns.map(col => `
                <th data-column="${col.key}" class="${sortColumn === col.key ? (sortDirection === 'asc' ? 'sort-asc' : 'sort-desc') : ''}">
                  ${col.label}
                </th>
              `).join('')}
            </tr>
          </thead>
          <tbody>
            ${pageData.map(row => {
              const rowClass = getRowClass(row);
              return `
                <tr class="${rowClass}">
                  ${columns.map(col => `
                    <td>${col.format(row[col.key], row)}</td>
                  `).join('')}
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>

      ${totalPages > 1 ? renderPagination(totalPages) : ''}
      `}
    </div>
  `;

  // Attach event listeners
  attachTableEvents(columns, totalPages);
}

/**
 * Render pagination controls.
 */
function renderPagination(totalPages) {
  let buttons = '';

  // Previous button
  buttons += `<button ${currentPage === 1 ? 'disabled' : ''} data-page="${currentPage - 1}">‹</button>`;

  // Page numbers (show max 7 pages with ellipsis)
  const pages = getPageNumbers(currentPage, totalPages);
  pages.forEach(p => {
    if (p === '...') {
      buttons += `<button disabled>…</button>`;
    } else {
      buttons += `<button data-page="${p}" class="${p === currentPage ? 'active' : ''}">${p}</button>`;
    }
  });

  // Next button
  buttons += `<button ${currentPage === totalPages ? 'disabled' : ''} data-page="${currentPage + 1}">›</button>`;

  return `<div class="pagination">${buttons}</div>`;
}

/**
 * Generate smart page number array with ellipsis.
 */
function getPageNumbers(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  const pages = [1];
  if (current > 3) pages.push('...');
  
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  
  for (let i = start; i <= end; i++) pages.push(i);
  
  if (current < total - 2) pages.push('...');
  pages.push(total);
  
  return pages;
}

/**
 * Attach click events for sorting, pagination, and export.
 */
function attachTableEvents(columns, totalPages) {
  // Sort headers
  tableContainer.querySelectorAll('.data-table th').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.dataset.column;
      if (sortColumn === col) {
        sortDirection = sortDirection === 'asc' ? 'desc' : 'asc';
      } else {
        sortColumn = col;
        sortDirection = 'asc';
      }
      sortData();
      render();
    });
  });

  // Pagination buttons
  tableContainer.querySelectorAll('.pagination button[data-page]').forEach(btn => {
    btn.addEventListener('click', () => {
      const page = parseInt(btn.dataset.page);
      if (page >= 1 && page <= totalPages) {
        currentPage = page;
        render();
      }
    });
  });

  // Export button
  const exportBtn = document.getElementById('btnExportCSV');
  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      // Dispatch custom event — handled by main.js
      document.dispatchEvent(new CustomEvent('export-csv'));
    });
  }
}

/**
 * Determine row CSS class based on sensor values.
 */
function getRowClass(row) {
  if (row.soil_moisture < 15) return 'row--danger';
  if (row.soil_moisture < 30) return 'row--warning';
  return '';
}

// ──────────────────────────────────────────────
// FORMATTERS — add color badges for values
// ──────────────────────────────────────────────

function formatTimestamp(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString('id-ID', { 
    day: '2-digit', month: 'short', year: 'numeric' 
  }) + ' ' + d.toLocaleTimeString('id-ID', { 
    hour: '2-digit', minute: '2-digit' 
  });
}

function formatMoisture(val) {
  if (val === undefined || val === null) return '-';
  const v = parseFloat(val).toFixed(1);
  
  if (val < 15) return `<span class="cell-badge cell-badge--danger">${v}% Kritis</span>`;
  if (val < 30) return `<span class="cell-badge cell-badge--warning">${v}% Kering</span>`;
  if (val > 80) return `<span class="cell-badge cell-badge--warning">${v}% Basah</span>`;
  return `<span class="cell-badge cell-badge--good">${v}%</span>`;
}

function formatPH(val) {
  if (val === undefined || val === null) return '-';
  const v = parseFloat(val).toFixed(1);
  
  if (val < 5.0) return `<span class="cell-badge cell-badge--danger">${v} Sangat Asam</span>`;
  if (val < 5.5) return `<span class="cell-badge cell-badge--warning">${v} Asam</span>`;
  if (val > 8.0) return `<span class="cell-badge cell-badge--danger">${v} Sangat Basa</span>`;
  if (val > 7.5) return `<span class="cell-badge cell-badge--warning">${v} Basa</span>`;
  return `<span class="cell-badge cell-badge--good">${v}</span>`;
}

function formatLight(val) {
  if (val === undefined || val === null) return '-';
  const v = parseInt(val);
  
  if (v < 200) return `<span class="cell-badge cell-badge--warning">${v} Redup</span>`;
  if (v > 1100) return `<span class="cell-badge cell-badge--warning">${v} Sangat Terang</span>`;
  return `${v}`;
}
