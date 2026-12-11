# Analisis Kerapatan Vegetasi (NDVI) Kabupaten Cilacap 2016–2024 dengan Google Earth Engine

Tugas Project Geoinformatika 2026/2027 · Informatika UPN "Veteran" Yogyakarta

![Wilayah studi](grafik/peta_wilayah_tutupan_lahan_cilacap.png)

## Ringkasan
- **Citra:** Landsat 8/9 Collection 2 Level-2 SR, musim kemarau (Mei–Okt), awan < 15% (gap filling < 60%)
- **Tahun:** 2016, 2020, 2024
- **AOI:** SHP Rupabumi Indonesia 1:25.000 (BIG) yang diunggah ke GEE Assets
- **Kelas NDVI:** Sangat Rendah (< 0,2), Rendah (0,2–0,4), Sedang (0,4–0,6), Tinggi (> 0,6)

| Hasil utama | 2016 | 2020 | 2024 |
|---|---|---|---|
| NDVI rata-rata | 0,706 | 0,697 | 0,673 |
| Luas kelas Tinggi (ha) | 180.504 | 174.609 | 159.740 |
| Luas kelas Sedang (ha) | 34.135 | 39.576 | 54.955 |

![Luas kelas & tren](grafik/gbr_luas_tren.png)

## Struktur
| Path | Isi |
|---|---|
| `gee_ndvi_script.js` | Skrip utama GEE (Code Editor) |
| `data/*.zip` | Shapefile batas kabupaten, kecamatan, desa, dan tutupan lahan RBI siap upload ke GEE Assets |
| `grafik/` | Peta wilayah dan grafik hasil |
| `laporan/` | Laporan (PDF) |
| `tools/` | Skrip Python untuk mengolah SHP RBI dan membuat grafik |

## Cara menjalankan
1. Unggah `data/Batas_Kab_Cilacap.zip`, `Batas_Kec_Cilacap.zip`, dan `Tutupan_Lahan_RBI_Cilacap.zip` melalui GEE **Assets > NEW > Shape files**.
2. Salin `gee_ndvi_script.js` ke [GEE Code Editor](https://code.earthengine.google.com/), lalu sesuaikan `ASSET_ROOT` dengan Cloud Project Anda.
3. Klik **Run**. Peta muncul di Map, grafik di Console, dan ekspor CSV/GeoTIFF di tab Tasks.

**Link skrip GEE:** _(isi dengan Get Link dari Code Editor)_

## Sumber data
- Landsat 8/9 C2 L2 – USGS, melalui Google Earth Engine
- Peta Rupabumi Indonesia 1:25.000 – Badan Informasi Geospasial
