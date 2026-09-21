/**
 * map.js — Leaflet Map with Esri World Imagery + Plot Markers
 * 
 * Renders an interactive satellite map centered on Desa Torongrejo, Kota Batu.
 * Markers are color-coded by soil moisture status, with popups showing latest readings.
 * Uses Turf.js for convex hull computation.
 */

// Center of Desa Torongrejo, Kota Batu
const DEFAULT_CENTER = [-7.872, 112.527];
const DEFAULT_ZOOM = 15;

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

  // Layer groups
  markersLayer = L.featureGroup().addTo(map);
  hullLayer = L.layerGroup().addTo(map);

  return map;
}

/**
 * Update map markers with latest sensor data per plot.
 * Color-coded by soil moisture: green (>50%), yellow (30-50%), red (<30%).
 * 
 * @param {Object[]} latestPerPlot - One row per plot with latest readings
 */
export function updateMarkers(latestPerPlot) {
  if (!map || !markersLayer) return;

  markersLayer.clearLayers();
  hullLayer.clearLayers();

  if (!latestPerPlot || latestPerPlot.length === 0) return;

  latestPerPlot.forEach(row => {
    const status = getStatus(row);
    const marker = L.circleMarker([row.lat, row.lon], {
      radius: 12,
      fillColor: status.color,
      color: '#fff',
      weight: 2,
      opacity: 0.9,
      fillOpacity: 0.8
    });

    const popupContent = buildPopup(row, status);
    marker.bindPopup(popupContent, {
      maxWidth: 280,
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
    map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 });
  }
}

/**
 * Determine status (color, label) based on sensor readings.
 */
function getStatus(row) {
  // Soil moisture thresholds
  if (row.soil_moisture < 15) {
    return { color: '#e74c3c', label: 'Kritis', badgeClass: 'badge--danger' };
  }
  if (row.soil_moisture < 30) {
    return { color: '#f39c12', label: 'Tanah Kering', badgeClass: 'badge--warning' };
  }
  return { color: '#2ecc71', label: 'Normal', badgeClass: 'badge--good' };
}

/**
 * Build HTML popup content for a marker.
 */
function buildPopup(row, status) {
  const ts = new Date(row.timestamp);
  const formattedDate = ts.toLocaleDateString('id-ID', {
    day: 'numeric', month: 'short', year: 'numeric'
  });
  const formattedTime = ts.toLocaleTimeString('id-ID', {
    hour: '2-digit', minute: '2-digit'
  });

  // Determine pH status
  let phStatus = 'Normal';
  let phBadge = 'cell-badge--good';
  if (row.ph < 5.5 || row.ph > 7.5) {
    phStatus = 'Kurang Ideal';
    phBadge = 'cell-badge--warning';
  }

  return `
    <div class="popup-title">📍 ${row.plot_id}</div>
    <div class="popup-row">
      <span class="popup-label">Waktu</span>
      <span class="popup-value">${formattedDate} ${formattedTime}</span>
    </div>
    <div class="popup-row">
      <span class="popup-label">Kelembapan Tanah</span>
      <span class="popup-value">${row.soil_moisture.toFixed(1)}%</span>
    </div>
    <div class="popup-row">
      <span class="popup-label">pH Tanah</span>
      <span class="popup-value">${row.ph.toFixed(1)} <span class="cell-badge ${phBadge}">${phStatus}</span></span>
    </div>
    <div class="popup-row">
      <span class="popup-label">Intensitas Cahaya</span>
      <span class="popup-value">${row.light_intensity} lux</span>
    </div>
    <div class="popup-row">
      <span class="popup-label">Koordinat</span>
      <span class="popup-value">${row.lat.toFixed(4)}, ${row.lon.toFixed(4)}</span>
    </div>
    <div style="margin-top: 8px; text-align: center;">
      <span class="popup-badge ${status.badgeClass}">${status.label}</span>
    </div>
  `;
}

/**
 * Draw a convex hull polygon around all plot points using Turf.js.
 * Adds a subtle boundary showing the monitored area.
 */
function drawConvexHull(plots) {
  try {
    // Create GeoJSON FeatureCollection of points
    const points = turf.featureCollection(
      plots.map(p => turf.point([p.lon, p.lat]))
    );

    const hull = turf.convex(points);
    if (!hull) return;

    // Buffer the hull slightly for visual padding (~100m)
    const buffered = turf.buffer(hull, 0.1, { units: 'kilometers' });

    L.geoJSON(buffered || hull, {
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
  // Implementation: zoom to the plot and open its popup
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
