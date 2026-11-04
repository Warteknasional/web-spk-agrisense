/**
 * commodities.js — Database 14 Komoditas Pertanian Resmi Kota Batu
 * 
 * Sesuai metodologi Tugas Akhir:
 * Hanya mencakup 14 komoditas hortikultura unggulan dataran tinggi Kota Batu.
 * Kriteria yang dianalisis (4 parameter):
 * - soil_moisture (%): Kelembapan tanah
 * - ph: Derajat keasaman tanah
 * - air_temp (°C): Suhu udara
 * - humidity (%): Kelembapan relatif udara
 */

export const COMMODITIES = [
  {
    id: 'bawang_merah',
    name: 'Bawang Merah',
    emoji: '🧅',
    // Angka soil_moisture, ph, humidity dari basis data lama; air_temp estimasi agroklimat Batu
    optimal: {
      soil_moisture: [45, 65],
      ph: [5.5, 6.5],
      air_temp: [20, 30], // TODO verifikasi ambang dengan xlsx
      humidity: [50, 70]
    }
  },
  {
    id: 'bawang_prei',
    name: 'Bawang Prei / Daun Bawang',
    emoji: '🌱',
    optimal: {
      soil_moisture: [50, 70], // TODO verifikasi ambang dengan xlsx
      ph: [6.0, 7.0],         // TODO verifikasi ambang dengan xlsx
      air_temp: [18, 25],      // TODO verifikasi ambang dengan xlsx
      humidity: [60, 80]       // TODO verifikasi ambang dengan xlsx
    }
  },
  {
    id: 'kubis_kol',
    name: 'Kubis / Kol',
    emoji: '🥬',
    // Angka soil_moisture, ph, humidity dari basis data lama (Kubis)
    optimal: {
      soil_moisture: [60, 75],
      ph: [6.0, 7.5],
      air_temp: [15, 22], // TODO verifikasi ambang dengan xlsx
      humidity: [60, 80]
    }
  },
  {
    id: 'kembang_kol',
    name: 'Kembang Kol',
    emoji: '🥦',
    optimal: {
      soil_moisture: [60, 75], // TODO verifikasi ambang dengan xlsx
      ph: [6.0, 7.0],         // TODO verifikasi ambang dengan xlsx
      air_temp: [15, 22],      // TODO verifikasi ambang dengan xlsx
      humidity: [60, 80]       // TODO verifikasi ambang dengan xlsx
    }
  },
  {
    id: 'brokoli',
    name: 'Brokoli',
    emoji: '🥦',
    optimal: {
      soil_moisture: [60, 75], // TODO verifikasi ambang dengan xlsx
      ph: [6.0, 7.0],         // TODO verifikasi ambang dengan xlsx
      air_temp: [15, 21],      // TODO verifikasi ambang dengan xlsx
      humidity: [60, 80]       // TODO verifikasi ambang dengan xlsx
    }
  },
  {
    id: 'sawi_hijau',
    name: 'Sawi Hijau (Caisim)',
    emoji: '🥬',
    // Angka soil_moisture, ph, humidity dari basis data lama (Sawi)
    optimal: {
      soil_moisture: [55, 75],
      ph: [6.0, 7.5],
      air_temp: [15, 24], // TODO verifikasi ambang dengan xlsx
      humidity: [60, 80]
    }
  },
  {
    id: 'sawi_putih',
    name: 'Sawi Putih',
    emoji: '🥬',
    optimal: {
      soil_moisture: [55, 75], // TODO verifikasi ambang dengan xlsx
      ph: [6.0, 7.2],         // TODO verifikasi ambang dengan xlsx
      air_temp: [15, 22],      // TODO verifikasi ambang dengan xlsx
      humidity: [60, 80]       // TODO verifikasi ambang dengan xlsx
    }
  },
  {
    id: 'pakcoy',
    name: 'Pakcoy',
    emoji: '🥬',
    optimal: {
      soil_moisture: [55, 75], // TODO verifikasi ambang dengan xlsx
      ph: [6.0, 7.0],         // TODO verifikasi ambang dengan xlsx
      air_temp: [16, 25],      // TODO verifikasi ambang dengan xlsx
      humidity: [60, 80]       // TODO verifikasi ambang dengan xlsx
    }
  },
  {
    id: 'cabai_rawit',
    name: 'Cabai Rawit',
    emoji: '🌶️',
    // Angka soil_moisture, ph, humidity dari basis data lama (Cabai)
    optimal: {
      soil_moisture: [50, 70],
      ph: [6.0, 7.0],
      air_temp: [20, 28], // TODO verifikasi ambang dengan xlsx
      humidity: [60, 80]
    }
  },
  {
    id: 'cabai_merah_besar',
    name: 'Cabai Merah Besar',
    emoji: '🌶️',
    // Angka soil_moisture, ph, humidity dari basis data lama (Cabai)
    optimal: {
      soil_moisture: [50, 70],
      ph: [6.0, 7.0],
      air_temp: [18, 27], // TODO verifikasi ambang dengan xlsx
      humidity: [60, 80]
    }
  },
  {
    id: 'tomat_sayur',
    name: 'Tomat Sayur',
    emoji: '🍅',
    // Angka soil_moisture, ph, humidity dari basis data lama (Tomat)
    optimal: {
      soil_moisture: [55, 75],
      ph: [6.0, 7.0],
      air_temp: [18, 26], // TODO verifikasi ambang dengan xlsx
      humidity: [60, 80]
    }
  },
  {
    id: 'selada',
    name: 'Selada',
    emoji: '🥗',
    optimal: {
      soil_moisture: [55, 75], // TODO verifikasi ambang dengan xlsx
      ph: [6.0, 7.0],         // TODO verifikasi ambang dengan xlsx
      air_temp: [15, 22],      // TODO verifikasi ambang dengan xlsx
      humidity: [60, 80]       // TODO verifikasi ambang dengan xlsx
    }
  },
  {
    id: 'bayam',
    name: 'Bayam',
    emoji: '🌿',
    // Angka soil_moisture, ph, humidity dari basis data lama (Bayam)
    optimal: {
      soil_moisture: [55, 70],
      ph: [6.0, 7.5],
      air_temp: [16, 24], // TODO verifikasi ambang dengan xlsx
      humidity: [60, 80]
    }
  },
  {
    id: 'kangkung_darat',
    name: 'Kangkung Darat',
    emoji: '🌿',
    // Angka soil_moisture, ph, humidity dari basis data lama (Kangkung)
    optimal: {
      soil_moisture: [65, 85],
      ph: [5.5, 7.0],
      air_temp: [20, 30], // TODO verifikasi ambang dengan xlsx
      humidity: [65, 90]
    }
  }
];
