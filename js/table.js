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

  sortData();
  render();
}

/**
 * Update table with new filtered data.
 * @param {Object[]} data
 */
export function updateTable(data) {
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

    if (sortColumn === 'timestamp') {
      valA = new Date(valA).getTime();
      valB = new Date(valB).getTime();
    }

    if (typeof valA === 'string' && typeof valB === 'string') {
      return sortDirection === 'asc'
        ? valA.localeCompare(valB)
        : valB.localeCompare(valA);
    }

    return sortDirection === 'asc' ? valA - valB : valB - valA;
  });
}

/**
 * Get column configuration for display.
 */
function getColumns() {
  return [
    { key: 'timestamp',     label: 'Waktu',          format: formatTimestamp },
    { key: 'plot_id',       label: 'Plot Lahan',     format: v => v },
    { key: 'lat',           label: 'Latitude',       format: v => v?.toFixed(4) },
    { key: 'lon',           label: 'Longitude',      format: v => v?.toFixed(4) },
    { key: 'soil_moisture', label: 'Kel. Tanah (%)', format: formatMoisture },
    { key: 'ph',            label: 'pH Tanah',       format: formatPH }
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
          Menampilkan ${currentData.length === 0 ? 0 : startIdx + 1}–${endIdx} dari ${currentData.length} data
        </div>
        <button class="btn btn--sm" id="btnExportCSV">
          📥 Export CSV
        </button>
      </div>

      ${currentData.length === 0 
        ? `<div class="empty-state">
            <div class="empty-state__icon">📋</div>
            <div class="empty-state__text">Belum ada data</div>
            <div class="empty-state__hint">Upload file CSV untuk menampilkan data atau gunakan mode demo.</div>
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

  attachTableEvents(columns, totalPages);
}

function renderPagination(totalPages) {
  let buttons = '';

  buttons += `<button ${currentPage === 1 ? 'disabled' : ''} data-page="${currentPage - 1}">‹</button>`;

  const pages = getPageNumbers(currentPage, totalPages);
  pages.forEach(p => {
    if (p === '...') {
      buttons += `<button disabled>…</button>`;
    } else {
      buttons += `<button data-page="${p}" class="${p === currentPage ? 'active' : ''}">${p}</button>`;
    }
  });

  buttons += `<button ${currentPage === totalPages ? 'disabled' : ''} data-page="${currentPage + 1}">›</button>`;

  return `<div class="pagination">${buttons}</div>`;
}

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

function attachTableEvents(columns, totalPages) {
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

  tableContainer.querySelectorAll('.pagination button[data-page]').forEach(btn => {
    btn.addEventListener('click', () => {
      const page = parseInt(btn.dataset.page);
      if (page >= 1 && page <= totalPages) {
        currentPage = page;
        render();
      }
    });
  });

  const exportBtn = document.getElementById('btnExportCSV');
  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      document.dispatchEvent(new CustomEvent('export-csv'));
    });
  }
}

function getRowClass(row) {
  if (row.soil_moisture < 15) return 'row--danger';
  if (row.soil_moisture < 30) return 'row--warning';
  return '';
}

// ──────────────────────────────────────────────
// FORMATTERS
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
