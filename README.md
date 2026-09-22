# 🌱 AgriSense: Smart Agricultural Monitoring & SPK Dashboard

![AgriSense Dashboard Banner](https://img.shields.io/badge/AgriSense-Smart_Agriculture-2ecc71?style=for-the-badge&logo=leaf&logoColor=white)
![Vanilla JS](https://img.shields.io/badge/Vanilla_JS-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Leaflet](https://img.shields.io/badge/Leaflet-199900?style=for-the-badge&logo=leaflet&logoColor=white)

**AgriSense** adalah dashboard web interaktif untuk pemantauan lahan pertanian berbasis *Internet of Things* (IoT) dan Sistem Pendukung Keputusan (SPK) Pemilihan Komoditas Tanam. Proyek ini dikembangkan sebagai bagian dari Tugas Akhir D3: **"Pengembangan Alat IoT untuk Pemetaan Lahan Pertanian sebagai Pendukung Keputusan Pemilihan Komoditas Tanam di Kelompok Tani Argo Mulyo"** (Desa Torongrejo, Kota Batu).

---

## ✨ Fitur Utama

1. **🗺️ Pemetaan Lahan Interaktif (Geospatial Mapping)**
   - Menampilkan sebaran titik pantau (plot/petak sawah) di atas citra satelit **Esri World Imagery** beresolusi tinggi menggunakan **Leaflet.js**.
   - Secara otomatis menghitung dan menggambar luas area batas lahan (*Convex Hull*) menggunakan **Turf.js**.
   - Marker interaktif yang menampilkan rangkuman data sensor per petak.

2. **📊 Visualisasi Data Sensor IoT**
   - Dashboard memproses file log (CSV) dari *MicroSD Card* modul ESP32 yang berisi data `timestamp`, `latitude`, `longitude`, `soil_moisture` (kelembapan tanah), `ph`, dan `light_intensity`.
   - Data dirender menjadi grafik tren interaktif menggunakan **Chart.js** dan tabel ringkasan.

3. **☁️ Integrasi Cuaca Real-Time**
   - Menarik data cuaca aktual (suhu dan kelembapan udara) berdasarkan koordinat lahan melalui **Open-Meteo API**.

4. **🧠 Sistem Pendukung Keputusan (Fuzzy TOPSIS)**
   - Menggunakan algoritma **Fuzzy TOPSIS** (Technique for Order Preference by Similarity to Ideal Solution) untuk memberikan rekomendasi komoditas tanam terbaik.
   - Algoritma memadukan data rata-rata sensor tanah per petak dan data kelembapan udara.
   - Database 15 komoditas andalan Kota Batu (Padi, Jagung, Apel, Cabai, Kubis, Wortel, dll) beserta *range* parameter tumbuh idealnya.

5. **⚡ 100% Client-Side Processing**
   - Tidak memerlukan *backend server* atau *database*.
   - Semua *parsing* CSV, komputasi *geospatial*, agregasi statistik, dan algoritma *Machine Learning / DSS* berjalan murni di peramban pengguna (*Vanilla JavaScript ES Modules*).

---

## 🛠️ Teknologi yang Digunakan

- **HTML5 & CSS3** (Vanilla CSS dengan variabel sistem desain modern)
- **Vanilla JavaScript (ES6 Modules)** - Arsitektur terpisah per modul (`main.js`, `map.js`, `spk.js`, `charts.js`, dll)
- **[Leaflet.js](https://leafletjs.com/)** - Peta interaktif & marker
- **[Turf.js](https://turfjs.org/)** - Analisis spasial & penghitungan *convex hull/area*
- **[Chart.js](https://www.chartjs.org/)** - Visualisasi grafik tren data sensor
- **[PapaParse](https://www.papaparse.com/)** - *Parsing* file CSV di sisi *client* cepat dan andal

---

## 🚀 Cara Menjalankan Aplikasi

Aplikasi ini tidak membutuhkan *build step* atau Node.js untuk dikompilasi (bebas *framework* seperti React/Next.js). Anda hanya perlu menjalankan *local server* standar untuk menghindari masalah CORS saat memuat modul Javascript.

### Prasyarat
- Python 3 atau ekstensi *Live Server* di VSCode

### Langkah Instalasi
1. Clone repositori ini:
   ```bash
   git clone https://github.com/Warteknasional/web-spk-agrisense.git
   cd web-spk-agrisense
   ```
2. Jalankan *local server*. Jika menggunakan Python:
   ```bash
   python3 -m http.server 8080
   ```
3. Buka browser dan akses: `http://localhost:8080`
4. Untuk mencoba aplikasi tanpa hardware, Anda dapat mengklik tombol **"Muat Data Sampel"** di beranda.

---

## 📁 Struktur Direktori

```text
📁 web-spk-agrisense/
├── 📄 index.html        # Halaman utama aplikasi (Single Page Application)
├── 📄 style.css         # Styling CSS modern (Glassmorphism, dark-theme)
├── 📁 data/
│   └── 📄 sample.csv    # Contoh data logger ESP32 untuk pengujian
└── 📁 js/
    ├── 📄 main.js       # Orchestrator & State Management
    ├── 📄 parser.js     # Logika pemrosesan file CSV (PapaParse)
    ├── 📄 map.js        # Konfigurasi Leaflet, Turf.js, dan render Popup
    ├── 📄 spk.js        # Algoritma Fuzzy TOPSIS & Database Komoditas
    ├── 📄 charts.js     # Render grafik dengan Chart.js
    ├── 📄 table.js      # Tabel interaktif & data tabular
    └── 📄 weather.js    # API Fetch Open-Meteo untuk data cuaca real-time
```

---

## 📝 Format Data Input (CSV)

Aplikasi membaca file `.csv` dengan header (kolom) berikut. Parameter huruf besar/kecil tidak masalah.
| timestamp | lat | lon | soil_moisture | ph | light_intensity | plot_id |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `2026-09-01 07:00:00` | `-7.88538` | `112.55841` | `65.2` | `6.8` | `450` | `Plot-A` |

> *Catatan: Kolom `plot_id` bersifat opsional. Jika tidak ada, sistem akan mengelompokkan data berdasarkan kedekatan titik koordinat.*

---

## 🤝 Pengembang
Tugas Akhir D3 Politeknik
- **Lokasi Studi:** Kelompok Tani Argo Mulyo, Desa Torongrejo, Kota Batu.
