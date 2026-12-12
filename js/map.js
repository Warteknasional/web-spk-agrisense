/**
 * map.js — Leaflet Map with Esri World Imagery / OpenStreetMap (dark style) + Official BIG & AgriSense Plots
 * 
 * Renders an interactive GIS map centered on Desa Torongrejo, Kota Batu.
 * Supports:
 * - Official BIG boundary (dashed green stroke, non-interactive)
 * - 4 interactive agricultural plot polygons with selection & flyToBounds
 * - Landmark marker for Kantor Desa Torongrejo
 * - Dual basemap toggle (Esri Satellite & OpenStreetMap (dark style))
 * - Reset zoom to village boundary
 * - Live mouse coordinate tracking
 */

// Fallback center of Desa Torongrejo, Kota Batu
const DEFAULT_CENTER = [-7.8832, 112.5586];
const DEFAULT_ZOOM = 14;
// World Imagery coverage for the four Torongrejo plots ends at level 19.
const MAX_ZOOM = 19;

let map = null;
let currentBasemap = 'esri';
let esriSatelliteLayer = null;
let esriLabelsLayer = null;
let darkStreetLayer = null;

let villageBoundaryLayer = null;
let plotsLayerGroup = null;
let landmarkLayerGroup = null;

let villageBounds = null;
let plotLayersMap = new Map(); // plot_id -> Leaflet polygon layer
let plotFeaturesMap = new Map(); // plot_id -> GeoJSON feature
let selectedPlotId = null;

const plotSelectCallbacks = [];
const mouseMoveCallbacks = [];

/**
 * Initialize the Leaflet map.
 * @param {string} containerId - DOM element ID for the map
 * @returns {L.Map}
 */
export function initMap(containerId) {
  if (map) {
    map.remove();
    plotLayersMap.clear();
    plotFeaturesMap.clear();
    plotSelectCallbacks.length = 0;
    mouseMoveCallbacks.length = 0;
  }

  currentBasemap = 'esri';
  map = L.map(containerId, {
    center: DEFAULT_CENTER,
    zoom: DEFAULT_ZOOM,
    zoomControl: false,
    zoomSnap: 1,
    maxZoom: MAX_ZOOM,
    attributionControl: true
  });

  const zoomIn = document.getElementById('btnZoomIn');
  const zoomOut = document.getElementById('btnZoomOut');
  function changeZoom(step) {
    const center = map.getSize().divideBy(2);
    map.setZoomAround(center, map.getZoom() + step);
  }
  zoomIn.onclick = () => changeZoom(1);
  zoomOut.onclick = () => changeZoom(-1);
  map.on('zoomend', () => {
    zoomIn.disabled = map.getZoom() >= map.getMaxZoom();
    zoomIn.title = zoomIn.disabled ? 'Batas detail peta tercapai' : 'Perbesar peta';
    zoomOut.disabled = map.getZoom() <= map.getMinZoom();
  });

  // 1. Esri World Imagery (Satellite)
  esriSatelliteLayer = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {
      attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community',
      maxZoom: MAX_ZOOM
    }
  );

  esriLabelsLayer = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    {
      maxZoom: MAX_ZOOM,
      opacity: 0.7
    }
  );

  // 2. OpenStreetMap (dark style) (Peta Vektor Gelap)
  darkStreetLayer = L.tileLayer(
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      className: 'dark-street-tiles',
      maxZoom: MAX_ZOOM
    }
  );

  // Default basemap is Esri Satellite
  esriSatelliteLayer.addTo(map);
  esriLabelsLayer.addTo(map);

  // Create layer groups for GIS data
  plotsLayerGroup = L.featureGroup().addTo(map);
  landmarkLayerGroup = L.featureGroup().addTo(map);

  // Listen to mousemove for live coordinates
  map.on('mousemove', (e) => {
    const lat = e.latlng.lat;
    const lng = e.latlng.lng;
    const latStr = `${lat.toFixed(4)}° S`;
    const lngStr = `${lng.toFixed(4)}° E`;
    const coordString = `${latStr}, ${lngStr}`;
    mouseMoveCallbacks.forEach(cb => cb(coordString, lat, lng));
  });

  return map;
}

/**
 * Toggle basemap between 'esri' and 'dark'.
 * @param {'esri'|'dark'} type
 */
export function setBasemap(type) {
  if (!map) return;
  if (type === currentBasemap) return;

  if (type === 'dark') {
    if (map.hasLayer(esriSatelliteLayer)) map.removeLayer(esriSatelliteLayer);
    if (map.hasLayer(esriLabelsLayer)) map.removeLayer(esriLabelsLayer);
    darkStreetLayer.addTo(map);
    currentBasemap = 'dark';
  } else {
    if (map.hasLayer(darkStreetLayer)) map.removeLayer(darkStreetLayer);
    esriSatelliteLayer.addTo(map);
    esriLabelsLayer.addTo(map);
    currentBasemap = 'esri';
  }
}

/**
 * Register callback for live mouse coordinate updates.
 * @param {Function} cb - (coordString, lat, lng) => void
 */
export function onMouseMove(cb) {
  if (typeof cb === 'function') {
    mouseMoveCallbacks.push(cb);
  }
}

/**
 * Register callback for plot selection events.
 * @param {Function} cb - (plotId, plotFeature) => void
 */
export function onPlotSelect(cb) {
  if (typeof cb === 'function') {
    plotSelectCallbacks.push(cb);
  }
}

/**
 * Load GIS GeoJSON files (Official BIG village boundary and 4 AgriSense plots).
 * @param {Object} [urls]
 * @param {string} [urls.boundaryUrl]
 * @param {string} [urls.plotsUrl]
 * @returns {Promise<{villageBoundary: Object, plots: Object[]}>}
 */
export async function loadGis(urls = {}) {
  const boundaryUrl = urls.boundaryUrl || 'gis/batas_desa_torongrejo_BIG.geojson';
  const plotsUrl = urls.plotsUrl || 'gis/lahan_agrisense_placeholder.geojson';

  let boundaryData = null;
  let plotsData = null;

  try {
    // 1. Fetch boundary GeoJSON
    try {
      const bRes = await fetch(boundaryUrl);
      if (bRes.ok) {
        boundaryData = await bRes.json();
      }
    } catch (err) {
      console.warn('Failed to load separate BIG boundary GeoJSON, will fallback to plots file:', err);
    }

    // 2. Fetch plots GeoJSON
    const pRes = await fetch(plotsUrl);
    if (!pRes.ok) {
      throw new Error(`Gagal memuat GeoJSON lahan (${pRes.status})`);
    }
    plotsData = await pRes.json();

    // Clear existing layers
    if (villageBoundaryLayer && map.hasLayer(villageBoundaryLayer)) {
      map.removeLayer(villageBoundaryLayer);
    }
    plotsLayerGroup.clearLayers();
    landmarkLayerGroup.clearLayers();
    plotLayersMap.clear();
    plotFeaturesMap.clear();

    // 3. Render village boundary (prefer boundaryData, fallback to village_boundary feature in plotsData)
    let villageFeature = null;
    if (boundaryData && boundaryData.features && boundaryData.features.length > 0) {
      villageFeature = boundaryData.features[0];
    } else if (plotsData && plotsData.features) {
      villageFeature = plotsData.features.find(f => f.properties?.feature_type === 'village_boundary');
    }

    if (villageFeature) {
      villageBoundaryLayer = L.geoJSON(villageFeature, {
        interactive: false,
        style: {
          color: '#ffe599',
          weight: 2,
          dashArray: '6, 6',
          opacity: 0.9,
          fillColor: '#10B981',
          fillOpacity: 0.06
        }
      }).addTo(map);

      villageBounds = villageBoundaryLayer.getBounds();
    }

    // 4. Render 4 agricultural plots and landmark
    const plotsList = [];

    if (plotsData && plotsData.features) {
      plotsData.features.forEach(feature => {
        const props = feature.properties || {};

        if (props.feature_type === 'agricultural_plot') {
          const plotId = props.plot_id;
          plotFeaturesMap.set(plotId, feature);
          plotsList.push(feature);

          const layer = L.geoJSON(feature, {
            style: getPlotStyle(false),
            onEachFeature: (_, lyr) => {
              lyr.on('click', () => {
                selectPlot(plotId);
              });

              lyr.on('mouseover', () => {
                if (selectedPlotId !== plotId) {
                  lyr.setStyle({
                    weight: 3,
                    fillOpacity: 0.35
                  });
                }
              });

              lyr.on('mouseout', () => {
                if (selectedPlotId !== plotId) {
                  lyr.setStyle(getPlotStyle(false));
                }
              });

              // Tooltip on hover
              lyr.bindTooltip(`<strong>${props.name || plotId}</strong><br>${Math.round(props.luas_ha * 10000).toLocaleString('id-ID')} m² &bull; ${props.jenis_tanah || '--'}`, {
                className: 'plot-tooltip',
                sticky: true
              });
            }
          });

          layer.addTo(plotsLayerGroup);
          plotLayersMap.set(plotId, layer);
        } else if (props.feature_type === 'landmark') {
          // Landmark: Kantor Desa Torongrejo
          const coords = feature.geometry?.coordinates;
          if (coords && coords.length >= 2) {
            const latLng = [coords[1], coords[0]];
            const marker = L.circleMarker(latLng, {
              radius: 6,
              fillColor: '#3b82f6',
              color: '#ffffff',
              weight: 2,
              opacity: 1,
              fillOpacity: 0.9
            });

            marker.bindTooltip(`<strong>${props.name || 'Kantor Desa'}</strong><br>${props.address || ''}`, {
              className: 'landmark-tooltip',
              direction: 'top'
            });

            marker.addTo(landmarkLayerGroup);
          }
        }
      });
    }

    // 5. Fit bounds to village boundary
    if (villageBounds && villageBounds.isValid()) {
      map.fitBounds(villageBounds, {
        padding: [24, 32],
        maxZoom: 17
      });
    } else {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
    }

    return {
      villageBoundary: villageFeature,
      plots: plotsList
    };

  } catch (error) {
    console.error('Error in loadGis:', error);
    map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
    throw error;
  }
}

/**
 * Normal vs selected plot style.
 * @param {boolean} isSelected
 */
function getPlotStyle(isSelected) {
  if (isSelected) {
    return {
      color: '#34D399',
      weight: 4,
      opacity: 1.0,
      fillColor: '#10B981',
      fillOpacity: 0.18
    };
  }
  return {
    color: '#10B981',
    weight: 2,
    opacity: 0.85,
    fillColor: '#10B981',
    fillOpacity: 0.22
  };
}

/**
 * Select a plot by ID, mark its polygon, fly to it, and notify listeners.
 * @param {string} plotId
 */
export function selectPlot(plotId, { zoom = true } = {}) {
  selectedPlotId = plotId;

  // Update styles for all plots
  plotLayersMap.forEach((layer, id) => {
    layer.setStyle(getPlotStyle(id === plotId));
  });

  const selectedLayer = plotLayersMap.get(plotId);
  const selectedFeature = plotFeaturesMap.get(plotId);

  if (zoom && selectedLayer && map) {
    const bounds = selectedLayer.getBounds();
    if (bounds && bounds.isValid()) {
      map.fitBounds(bounds, {
        padding: [24, 32],
        maxZoom: MAX_ZOOM,
        animate: false
      });
    }
  }

  // Trigger registered callbacks
  plotSelectCallbacks.forEach(cb => cb(plotId, selectedFeature));
}

/**
 * Reset map view to the village boundary (or default center).
 */
export function resetView() {
  if (!map) return;
  if (villageBounds && villageBounds.isValid()) {
    map.flyToBounds(villageBounds, {
      padding: [24, 32],
      maxZoom: 17,
      duration: 0.8
    });
  } else {
    map.flyTo(DEFAULT_CENTER, DEFAULT_ZOOM, { duration: 0.8 });
  }
}

/**
 * Get centroid coordinates for a specific plot ID.
 * Returns [lat, lon] or null.
 * @param {string} plotId
 * @returns {[number, number]|null}
 */
export function getPlotCentroid(plotId) {
  const feature = plotFeaturesMap.get(plotId);
  if (!feature) return DEFAULT_CENTER;

  try {
    if (typeof turf !== 'undefined' && turf.centroid) {
      const c = turf.centroid(feature);
      const [lon, lat] = c.geometry.coordinates;
      return [lat, lon];
    }
  } catch (e) {
    console.warn('Turf centroid calculation failed for plot:', plotId, e);
  }

  // Fallback if layer is loaded
  const layer = plotLayersMap.get(plotId);
  if (layer) {
    const center = layer.getBounds().getCenter();
    return [center.lat, center.lng];
  }

  return DEFAULT_CENTER;
}

/**
 * Retrieve all registered plot GeoJSON features.
 * @returns {Map<string, Object>}
 */
export function getPlotFeatures() {
  return plotFeaturesMap;
}

/**
 * Get map instance.
 * @returns {L.Map|null}
 */
export function getMap() {
  return map;
}
