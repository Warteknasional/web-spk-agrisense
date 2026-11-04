"""
konversi_gps_neo6m_ke_geojson.py (v2.0 - Dilengkapi Validasi Topologi & Anti-ZigZag)
Utilitas untuk mengonversi hasil tracking lapangan modul GPS u-blox NEO-6M (format CSV)
menjadi poligon GeoJSON resmi (RFC 7946) beserta:
1. Filter noise/jitter GPS saat berhenti di sudut pematang (< 1.5 meter).
2. Deteksi otomatis garis berpotongan sendiri (self-intersection / urutan titik zig-zag).
3. Pengurutan sudut radial otomatis (CCW winding order sesuai standar RFC 7946 GeoJSON)
   jika terdeteksi urutan titik acak/zig-zag.
4. Perhitungan luas geodetik akurat (Hektare & m2) dan keliling petak (meter).

Format CSV input:
plot_id,nama_blok,jenis_tanah,latitude,longitude
argo_01,Blok Argo-01,Andosol,-7.878450,112.553700
"""

import csv
import json
import math
import sys
from collections import defaultdict

LAT_REF_TORONGREJO = -7.885
METERS_PER_DEG_LAT = 110585.0
METERS_PER_DEG_LON = 111319.5 * math.cos(math.radians(LAT_REF_TORONGREJO))


def ke_meter_lokal(lon, lat, lon0, lat0):
    """Mengonversi (lon, lat) ke koordinat kartesian meter lokal relatif terhadap (lon0, lat0)."""
    return (lon - lon0) * METERS_PER_DEG_LON, (lat - lat0) * METERS_PER_DEG_LAT


def jarak_meter(p1, p2):
    """Menghitung jarak Euclidean dalam meter antara dua titik [lon, lat]."""
    dx = (p2[0] - p1[0]) * METERS_PER_DEG_LON
    dy = (p2[1] - p1[1]) * METERS_PER_DEG_LAT
    return math.hypot(dx, dy)


def filter_jitter_gps(coords, min_jarak_meter=1.5):
    """Menyingkirkan titik duplikat/berhimpitan akibat multipath/jitter GPS NEO-6M saat berhenti."""
    if not coords:
        return []
    bersih = [coords[0]]
    for pt in coords[1:]:
        if jarak_meter(bersih[-1], pt) >= min_jarak_meter:
            bersih.append(pt)
    # Jika titik terakhir terlalu dekat dengan titik pertama, hapus titik terakhir sebelum penutupan
    if len(bersih) > 3 and jarak_meter(bersih[-1], bersih[0]) < min_jarak_meter:
        bersih.pop()
    return bersih


def segmen_berpotongan(a, b, c, d):
    """Mengecek apakah segmen garis AB dan CD saling berpotongan (indikasi jalan zig-zag)."""
    def ccw(p1, p2, p3):
        return (p3[1] - p1[1]) * (p2[0] - p1[0]) > (p2[1] - p1[1]) * (p3[0] - p1[0])

    return (ccw(a, c, d) != ccw(b, c, d)) and (ccw(a, b, c) != ccw(a, b, d))


def cek_self_intersection(ring_terbuka):
    """
    Mengecek apakah urutan titik poligon memiliki sisi yang saling menyilang (zig-zag / angka 8).
    Mengembalikan daftar pasangan indeks segmen yang berpotongan.
    """
    n = len(ring_terbuka)
    if n < 4:
        return []
    konflik = []
    for i in range(n):
        a = ring_terbuka[i]
        b = ring_terbuka[(i + 1) % n]
        for j in range(i + 2, n):
            # Lewati segmen yang berbagi titik ujung yang sama
            if i == 0 and j == n - 1:
                continue
            c = ring_terbuka[j]
            d = ring_terbuka[(j + 1) % n]
            if segmen_berpotongan(a, b, c, d):
                konflik.append((i, j))
    return konflik


def urutkan_radial_ccw(ring_terbuka):
    """
    Mengurutkan titik-titik secara melingkar berlawanan arah jarum jam (Counter-Clockwise / CCW)
    mengelilingi titik pusat (centroid) untuk memperbaiki titik yang diambil secara acak/zig-zag.
    """
    cx = sum(pt[0] for pt in ring_terbuka) / len(ring_terbuka)
    cy = sum(pt[1] for pt in ring_terbuka) / len(ring_terbuka)
    return sorted(ring_terbuka, key=lambda pt: math.atan2(pt[1] - cy, pt[0] - cx))


def pastikan_arah_ccw(ring_tertutup):
    """Memastikan urutan titik mengikuti aturan tangan kanan RFC 7946 GeoJSON (CCW untuk cincin luar)."""
    lon0, lat0 = ring_tertutup[0]
    pts = [ke_meter_lokal(lon, lat, lon0, lat0) for lon, lat in ring_tertutup]
    signed_area = 0.0
    for i in range(len(pts) - 1):
        signed_area += (pts[i][0] * pts[i + 1][1]) - (pts[i + 1][0] * pts[i][1])
    if signed_area < 0:
        # Jika searah jarum jam (CW), balik urutannya menjadi CCW
        return list(reversed(ring_tertutup))
    return ring_tertutup


def hitung_metrik_poligon(ring_tertutup):
    """Menghitung luas (Hektare & m2) serta keliling (meter) dari cincin poligon tertutup."""
    if len(ring_tertutup) < 4:
        return 0.0, 0.0, 0.0
    lon0, lat0 = ring_tertutup[0]
    pts = [ke_meter_lokal(lon, lat, lon0, lat0) for lon, lat in ring_tertutup]
    area_m2 = 0.0
    keliling_m = 0.0
    for i in range(len(pts) - 1):
        x1, y1 = pts[i]
        x2, y2 = pts[i + 1]
        area_m2 += (x1 * y2 - x2 * y1)
        keliling_m += math.hypot(x2 - x1, y2 - y1)
    area_m2 = abs(area_m2) / 2.0
    luas_ha = area_m2 / 10000.0
    return round(luas_ha, 4), round(area_m2, 1), round(keliling_m, 1)


def csv_to_geojson(csv_input_path, geojson_output_path, auto_fix_zigzag=True):
    plots = defaultdict(lambda: {"coords": [], "meta": {}})
    with open(csv_input_path, mode="r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            pid = row["plot_id"].strip()
            lat = float(row["latitude"])
            lon = float(row["longitude"])
            plots[pid]["coords"].append([lon, lat])
            plots[pid]["meta"] = {
                "plot_id": pid,
                "name": row.get("nama_blok", pid),
                "jenis_tanah": row.get("jenis_tanah", "-"),
                "sumber_geometri": "Survei Lapangan Modul GPS u-blox NEO-6M"
            }

    features = []
    for pid, data in plots.items():
        raw_coords = data["coords"]
        ring_terbuka = filter_jitter_gps(raw_coords, min_jarak_meter=1.5)

        if len(ring_terbuka) < 3:
            print(f"[PERINGATAN] Petak '{pid}' hanya memiliki {len(ring_terbuka)} titik valid (minimal 3 titik sudut). Dilewati.")
            continue

        konflik_zigzag = cek_self_intersection(ring_terbuka)
        status_topologi = "Valid (Urutan Keliling Berurutan)"

        if konflik_zigzag:
            print(f"[PERINGATAN ZIG-ZAG] Petak '{pid}' memiliki {len(konflik_zigzag)} perpotongan garis (titik diambil zig-zag)!")
            if auto_fix_zigzag:
                ring_terbuka = urutkan_radial_ccw(ring_terbuka)
                konflik_setelah_urut = cek_self_intersection(ring_terbuka)
                if not konflik_setelah_urut:
                    status_topologi = "Diperbaiki Otomatis (Radial CCW Sort)"
                    print(f"  -> Berhasil memperbaiki urutan titik '{pid}' secara melingkar (CCW).")
                else:
                    status_topologi = "Perlu Cek Manual di QGIS (Bentuk Cekung Kompleks)"
                    print(f"  -> Petak '{pid}' berbentuk cekung kompleks, harap periksa urutan titik di QGIS.")

        ring_tertutup = ring_terbuka + [list(ring_terbuka[0])]
        ring_tertutup = pastikan_arah_ccw(ring_tertutup)

        luas_ha, luas_m2, keliling_m = hitung_metrik_poligon(ring_tertutup)

        props = {
            **data["meta"],
            "feature_type": "agricultural_plot",
            "luas_ha": luas_ha,
            "luas_m2": luas_m2,
            "keliling_m": keliling_m,
            "jumlah_titik_mentah": len(raw_coords),
            "jumlah_titik_bersih": len(ring_terbuka),
            "status_topologi": status_topologi
        }

        features.append({
            "type": "Feature",
            "id": pid,
            "properties": props,
            "geometry": {
                "type": "Polygon",
                "coordinates": [ring_tertutup]
            }
        })
        print(f"[OK] {pid}: Luas = {luas_ha} ha ({luas_m2} m2) | Keliling = {keliling_m} m | Titik = {len(ring_terbuka)} | Topologi: {status_topologi}")

    fc = {
        "type": "FeatureCollection",
        "name": "Petak_Lahan_Poktan_Argo_Mulyo_NEO6M_Verified",
        "features": features
    }
    with open(geojson_output_path, mode="w", encoding="utf-8") as out:
        json.dump(fc, out, indent=2)
    print(f"\nSelesai! File GeoJSON tersimpan di: {geojson_output_path}")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Penggunaan: python3 konversi_gps_neo6m_ke_geojson.py <input_neo6m.csv> <output_petak.geojson>")
    else:
        csv_to_geojson(sys.argv[1], sys.argv[2])
