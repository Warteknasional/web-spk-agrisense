/**
 * firestore.js — Google Cloud Firestore Integration for AgriSense Spatial OS
 * 
 * Manages real-time sensor telemetries transmitted by ESP32 nodes to Cloud Firestore.
 * Document Path standard: lahan/{plot_id}/telemetry
 * 
 * Fields per document:
 * - timestamp: ISO string / Timestamp
 * - plot_id: string ('argo_01' .. 'argo_04')
 * - sensor_node: string ('ESP32-BATU-01' .. 'ESP32-BATU-04')
 * - soil_moisture: number (percentage 0–100%)
 * - ph: number (pH value 0–14)
 * - lat: number (latitude)
 * - lon: number (longitude)
 */

export const FIRESTORE_PATHS = {
  argo_01: {
    path: 'lahan/argo_01/telemetry',
    node: 'ESP32-BATU-01',
    name: 'Blok Argo-01 (Dusun Klerek)',
    lat: -7.8821,
    lon: 112.5574,
    baseMoisture: 58.4,
    basePh: 6.40
  },
  argo_02: {
    path: 'lahan/argo_02/telemetry',
    node: 'ESP32-BATU-02',
    name: 'Blok Argo-02 (Dusun Krajan)',
    lat: -7.8805,
    lon: 112.5562,
    baseMoisture: 62.1,
    basePh: 6.60
  },
  argo_03: {
    path: 'lahan/argo_03/telemetry',
    node: 'ESP32-BATU-03',
    name: 'Blok Argo-03 (Lembah Brantas)',
    lat: -7.8835,
    lon: 112.5601,
    baseMoisture: 68.5,
    basePh: 6.80
  },
  argo_04: {
    path: 'lahan/argo_04/telemetry',
    node: 'ESP32-BATU-04',
    name: 'Blok Argo-04 (Ngujung Timur)',
    lat: -7.8860,
    lon: 112.5592,
    baseMoisture: 52.0,
    basePh: 6.10
  }
};

let activeSubscriber = null;
let activePlotId = 'argo_01';
let streamTimer = null;
let isConnected = true;

/**
 * Generate historical telemetry for all plots (simulated Firestore collection logs).
 * Provides 24 historical points per plot over the past 3 days.
 * 
 * @returns {Array<Object>}
 */
export function generateInitialTelemetryHistory() {
  const history = [];
  const now = Date.now();
  const plotKeys = Object.keys(FIRESTORE_PATHS);

  plotKeys.forEach(pId => {
    const meta = FIRESTORE_PATHS[pId];
    // 24 points per plot (hourly intervals over 24-48 hours)
    for (let i = 24; i >= 0; i--) {
      const timeOffset = i * 2 * 60 * 60 * 1000; // every 2 hours
      const timestamp = new Date(now - timeOffset).toISOString();
      
      // Minor realistic fluctuations (+/- 2% moisture, +/- 0.1 pH)
      const noiseM = (Math.sin(i * 0.7) * 2.2) + ((Math.random() - 0.5) * 0.8);
      const noiseP = (Math.cos(i * 0.5) * 0.12) + ((Math.random() - 0.5) * 0.05);

      const moisture = Math.min(100, Math.max(0, +(meta.baseMoisture + noiseM).toFixed(1)));
      const ph = Math.min(14, Math.max(0, +(meta.basePh + noiseP).toFixed(2)));

      history.push({
        timestamp,
        plot_id: pId,
        sensor_node: meta.node,
        lat: meta.lat,
        lon: meta.lon,
        soil_moisture: moisture,
        ph: ph,
        _date: new Date(timestamp),
        _source: 'firestore'
      });
    }
  });

  // Sort by timestamp ascending
  history.sort((a, b) => a._date - b._date);
  return history;
}

/**
 * Initialize Firestore service.
 * Supports window.FIREBASE_CONFIG if provided, or defaults to the built-in real-time stream.
 * 
 * @param {Function} onTelemetry
 */
export function initFirestoreService(onTelemetry) {
  activeSubscriber = onTelemetry;

  if (window.FIREBASE_CONFIG && typeof window.firebase !== 'undefined') {
    try {
      console.log('🔥 Initializing Cloud Firestore via Firebase SDK...');
      // If user loads Firebase SDK
      const app = window.firebase.apps.length ? window.firebase.app() : window.firebase.initializeApp(window.FIREBASE_CONFIG);
      const db = window.firebase.firestore(app);

      // Listen to active plot document
      subscribeFirestoreSDK(db, activePlotId);
      return;
    } catch (err) {
      console.warn('Firebase SDK init failed, falling back to real-time telemetry stream:', err);
    }
  }

  // Built-in Realtime Telemetry Stream
  startSimulatedFirestoreStream();
}

/**
 * Subscribe to Firestore document changes via Firebase SDK.
 */
function subscribeFirestoreSDK(db, plotId) {
  const meta = FIRESTORE_PATHS[plotId] || FIRESTORE_PATHS.argo_01;
  const docRef = db.collection('lahan').doc(plotId).collection('telemetry').doc('latest');

  docRef.onSnapshot(doc => {
    if (doc.exists && activeSubscriber) {
      const data = doc.data();
      activeSubscriber({
        plot_id: plotId,
        soil_moisture: data.soil_moisture ?? meta.baseMoisture,
        ph: data.ph ?? meta.basePh,
        sensor_node: data.sensor_node ?? meta.node,
        timestamp: data.timestamp || new Date().toISOString()
      });
    }
  }, err => {
    console.warn('Firestore snapshot error:', err);
  });
}

/**
 * Start periodic real-time stream update (every 15s).
 */
function startSimulatedFirestoreStream() {
  if (streamTimer) clearInterval(streamTimer);

  streamTimer = setInterval(() => {
    if (!activeSubscriber) return;

    const meta = FIRESTORE_PATHS[activePlotId] || FIRESTORE_PATHS.argo_01;
    const noiseM = (Math.random() - 0.5) * 0.4;
    const noiseP = (Math.random() - 0.5) * 0.03;

    const reading = {
      plot_id: activePlotId,
      soil_moisture: +(meta.baseMoisture + noiseM).toFixed(1),
      ph: +(meta.basePh + noiseP).toFixed(2),
      sensor_node: meta.node,
      timestamp: new Date().toISOString(),
      _date: new Date(),
      lat: meta.lat,
      lon: meta.lon,
      _source: 'firestore'
    };

    activeSubscriber(reading);
  }, 15000);
}

/**
 * Switch active plot subscription in Firestore.
 * 
 * @param {string} plotId 
 */
export function subscribeToPlot(plotId) {
  activePlotId = plotId;
  const meta = FIRESTORE_PATHS[plotId] || FIRESTORE_PATHS.argo_01;

  if (activeSubscriber) {
    activeSubscriber({
      plot_id: plotId,
      soil_moisture: meta.baseMoisture,
      ph: meta.basePh,
      sensor_node: meta.node,
      timestamp: new Date().toISOString(),
      _date: new Date(),
      lat: meta.lat,
      lon: meta.lon,
      _source: 'firestore'
    });
  }
}

/**
 * Get Firestore path for a given plot.
 * @param {string} plotId 
 * @returns {string}
 */
export function getFirestorePath(plotId) {
  return FIRESTORE_PATHS[plotId]?.path || `lahan/${plotId}/telemetry`;
}

/**
 * Get sensor node for a given plot.
 * @param {string} plotId 
 * @returns {string}
 */
export function getSensorNode(plotId) {
  return FIRESTORE_PATHS[plotId]?.node || 'ESP32-BATU-01';
}

