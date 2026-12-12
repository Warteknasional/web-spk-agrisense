# AgriSense — Web SPK Pemetaan Lahan Pertanian

Dashboard Web Spatial Decision Support System (SPK) berbasis IoT untuk pemetaan lahan pertanian dan rekomendasi komoditas tanam menggunakan metode **Fuzzy SAW** di Desa Torongrejo, Kecamatan Junrejo, Kota Batu (Poktan Argo Mulyo).

## Fitur Utama
1. **GIS Spatial HUD**: Peta satelit Leaflet interaktif (Esri World Imagery & OpenStreetMap dengan gaya gelap) dengan panel HUD telemetri IoT dan rekomendasi komoditas real-time.
2. **Batas Resmi BIG & 4 Blok Lahan**: Integrasi batas administrasi Desa Torongrejo dari Badan Informasi Geospasial (BIG, OBJECTID 80431, Kode: 35.79.03.2007) dan 4 petak lahan pertanian (Argo-01 s/d Argo-04).
3. **SPK Fuzzy SAW (4 Kriteria Fit-to-Range)**:
   - Kelembapan Tanah (*soil moisture*, sensor) — bobot 0.30
   - pH Tanah (*soil pH*, sensor) — bobot 0.30
   - Suhu Udara (*air temperature*, Open-Meteo API centroid blok) — bobot 0.20
   - Kelembapan Relatif Udara (*relative humidity*, Open-Meteo API centroid blok) — bobot 0.20
   - Setiap nilai keanggotaan fuzzy dibagi maksimum kolomnya (kolom nol memberi kontribusi nol). Skor SAW merupakan jumlah nilai normalisasi dikalikan bobot. Skor yang sama memperoleh peringkat yang sama.
4. **14 Komoditas Pertanian Kota Batu**: Bawang Merah, Bawang Prei, Kubis, Kembang Kol, Brokoli, Sawi Hijau, Sawi Putih, Pakcoy, Cabai Rawit, Cabai Merah Besar, Tomat Sayur, Selada, Bayam, Kangkung Darat.
5. **Telemetri Real-Time Google Cloud Firestore**: Sinkronisasi telemetri sensor ESP32 langsung dari Cloud Firestore (`lahan/{plot_id}/telemetry`) serta filter data historis untuk grafik dan tabel.

## Cara Menjalankan Secara Lokal

Karena aplikasi memuat berkas GeoJSON dan data cuaca menggunakan `fetch()`, aplikasi **tidak dapat** dijalankan langsung melalui protokol `file://`. Jalankan web server lokal sederhana:

```bash
# Menggunakan Python 3:
python3 -m http.server 8000

# Atau di Windows (PowerShell/CMD):
python -m http.server 8000
```

Buka peramban (browser) di alamat:
[http://localhost:8000](http://localhost:8000)

## Struktur Folder
```
├── gis/                                     # Berkas batas desa resmi BIG & petak lahan
│   ├── batas_desa_torongrejo_BIG.geojson   # Batas resmi BIG (OBJECTID 80431)
│   └── lahan_agrisense_placeholder.geojson  # Batas desa, 4 petak lahan, & kantor desa
├── js/
│   ├── commodities.js                       # Database 14 komoditas & rentang agroklimat
│   ├── spk.js                               # Algoritma Fuzzy SAW 4 kriteria fit-to-range
│   ├── map.js                               # Modul peta Leaflet, basemap, layer GIS & interaksi
│   ├── firestore.js                         # Layanan integrasi Cloud Firestore & telemetri real-time
│   ├── parser.js                            # Utilitas pemrosesan, agregasi, & export telemetri
│   ├── weather.js                           # Integrasi Open-Meteo API berbasis koordinat centroid
│   ├── charts.js                            # Visualisasi grafik tren (Chart.js)
│   ├── table.js                             # Tabel data historis terpaginasi & terurut
│   └── main.js                              # State orchestrator & event bus
├── index.html                               # Layout utama: Spatial HUD & panel analitik
├── style.css                                # Design system Spatial HUD & tema gelap kaca
└── README.md
```
