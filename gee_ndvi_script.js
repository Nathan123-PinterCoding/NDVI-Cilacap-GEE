/******************************************************************************
 * TUGAS PROJECT GEOINFORMATIKA 2026/2027
 * Analisis Perubahan Tutupan Lahan dan Kerapatan Vegetasi (NDVI)
 * menggunakan Google Earth Engine
 *
 * Satelit : Landsat 8 & 9 Collection 2 Level-2 Surface Reflectance
 * Tahun   : 2016, 2020, 2024 (rentang 8 tahun)
 * AOI     : Kabupaten Cilacap, Jawa Tengah (SHP RBI 1:25.000 BIG via GEE Assets)
 *
 * Cara pakai: salin seluruh skrip ke GEE Code Editor -> klik "Run".
 * Hasil peta muncul di Map, legenda di kiri bawah, statistik & grafik di
 * tab "Console", file ekspor di tab "Tasks".
 ******************************************************************************/


/* ============================================================================
 * 0. PARAMETER (UBAH BAGIAN INI SAJA)
 * ==========================================================================*/

// Pilihan sumber batas wilayah:
//   'ASSET'    -> Shapefile batas administrasi yang diunggah ke GEE Assets (NILAI PLUS)
//   'GAUL'     -> Batas kabupaten publik FAO GAUL (langsung jalan, tanpa upload)
//   'GEOMETRY' -> Poligon manual yang digambar dengan Geometry Tools
var AOI_MODE = 'ASSET';

// (a) Mode ASSET: shapefile hasil olahan data RBI 1:25.000 BIG (Geospasial Indonesia).
//     Upload: Assets > NEW > Shape files > pilih file .zip dari folder shp_gee_upload.
//     Cloud Project: projek-geoinfor-515917
var ASSET_ROOT   = 'projects/projek-geoinfor-515917/assets/';
var ASSET_PATH   = ASSET_ROOT + 'Batas_Kab_Cilacap';          // batas kabupaten (1 poligon)
var ASSET_FIELD  = null;        // kolom filter (null = pakai semua fitur)
var ASSET_VALUE  = 'Cilacap';

// Analisis tambahan (butuh asset di bawah). Set false jika belum di-upload.
var USE_KEC = true;   // NDVI per kecamatan
var KEC_PATH = ASSET_ROOT + 'Batas_Kec_Cilacap';              // kolom: KECAMATAN, LUAS_HA
var USE_LC  = true;   // korelasi NDVI vs tutupan lahan RBI
var LC_PATH  = ASSET_ROOT + 'Tutupan_Lahan_RBI_Cilacap';      // kolom: KODE, KELAS, LUAS_HA

// (b) Mode GAUL: nama kabupaten/kota persis seperti di FAO GAUL (kolom ADM2_NAME)
var KAB_NAME = 'Cilacap';

// (c) Mode GEOMETRY: gambar poligon dengan ikon "Draw a shape" di Map.
//     GEE otomatis membuat variabel bernama `geometry` di bagian Imports.

// Tahun analisis (rentang 5-10 tahun)
var YEARS = [2016, 2020, 2024];

// Jendela musim kemarau (Mei-Oktober) agar komposit antartahun sebanding
// dan peluang tutupan awan lebih kecil. Jika kosong, otomatis memakai 1 tahun penuh.
var SEASON_START = '-05-01';
var SEASON_END   = '-10-31';

// Ambang batas tutupan awan per scene (%)
var MAX_CLOUD = 15;

// Pengisi celah (gap filling): piksel yang kosong setelah filter < 15% (karena
// tidak ada scene bersih pada path/row tsb.) diisi dari komposit cadangan tahun
// yang sama dengan ambang awan lebih longgar. Awan tetap dibuang per piksel (QA_PIXEL).
var GAPFILL_CLOUD = 60;

// Resolusi perhitungan luas (m) -> resolusi asli Landsat
var SCALE = 30;


/* ============================================================================
 * 1. DEFINISI AREA OF INTEREST (AOI)
 * ==========================================================================*/
var aoi;
if (AOI_MODE === 'ASSET') {
  aoi = ee.FeatureCollection(ASSET_PATH);
  if (ASSET_FIELD !== null) {
    aoi = aoi.filter(ee.Filter.eq(ASSET_FIELD, ASSET_VALUE));
  }
} else if (AOI_MODE === 'GAUL') {
  aoi = ee.FeatureCollection('FAO/GAUL/2015/level2')
          .filter(ee.Filter.eq('ADM0_NAME', 'Indonesia'))
          .filter(ee.Filter.eq('ADM2_NAME', KAB_NAME));
} else { // 'GEOMETRY'
  if (typeof geometry === 'undefined') {
    throw new Error('Mode GEOMETRY: gambar poligon dulu dengan Geometry Tools.');
  }
  aoi = ee.FeatureCollection([ee.Feature(geometry)]);
}

var aoiGeom = aoi.geometry();          // satu geometri gabungan untuk filter/clip
var luasAOI = aoiGeom.area(10).divide(1e4);   // luas AOI (ha)
print('Jumlah fitur AOI:', aoi.size());
print('Luas AOI (ha):', luasAOI);

Map.centerObject(aoi, 10);
Map.setOptions('HYBRID');


/* ============================================================================
 * 2. FUNGSI PRA-PEMROSESAN: CLOUD MASKING + SCALING FACTOR
 * ==========================================================================*/

// Cloud masking berbasis band QA_PIXEL (bit flag Landsat Collection 2):
//   bit 1 = dilated cloud, bit 2 = cirrus, bit 3 = cloud, bit 4 = cloud shadow
// Ditambah QA_RADSAT untuk membuang piksel tersaturasi.
// Scaling factor reflektansi Level-2: SR = DN * 0.0000275 + (-0.2)
function maskAndScaleL89(image) {
  var qa = image.select('QA_PIXEL');
  var cloudMask = qa.bitwiseAnd(1 << 1).eq(0)    // dilated cloud
                 .and(qa.bitwiseAnd(1 << 2).eq(0)) // cirrus
                 .and(qa.bitwiseAnd(1 << 3).eq(0)) // cloud
                 .and(qa.bitwiseAnd(1 << 4).eq(0)); // cloud shadow
  var satMask = image.select('QA_RADSAT').eq(0);

  var optical = image.select('SR_B.').multiply(0.0000275).add(-0.2);

  return ee.Image(image.addBands(optical, null, true)       // timpa band SR dengan nilai reflektansi
              .updateMask(cloudMask)
              .updateMask(satMask)
              .select(['SR_B2', 'SR_B3', 'SR_B4', 'SR_B5'],
                      ['BLUE', 'GREEN', 'RED', 'NIR'])
              .copyProperties(image, ['system:time_start']));
}

// Menambahkan band NDVI = (NIR - Red) / (NIR + Red)
function addNDVI(image) {
  var ndvi = image.normalizedDifference(['NIR', 'RED']).rename('NDVI');
  return image.addBands(ndvi);
}


/* ============================================================================
 * 3. KOLEKSI CITRA: FILTER AOI, TANGGAL, AWAN
 * ==========================================================================*/

// Gabungan Landsat 8 (2013-) dan Landsat 9 (akhir 2021-)
var L89 = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2')
            .merge(ee.ImageCollection('LANDSAT/LC09/C02/T1_L2'));

// Mengambil koleksi bersih per tahun (fallback ke 1 tahun penuh bila musim kemarau kosong)
function getCollection(year) {
  var base = L89.filterBounds(aoiGeom)
                .filter(ee.Filter.lt('CLOUD_COVER', MAX_CLOUD));
  var season = base.filterDate(year + SEASON_START, year + SEASON_END);
  var full   = base.filterDate(year + '-01-01', year + '-12-31');
  var col = ee.ImageCollection(ee.Algorithms.If(season.size().gt(0), season, full));
  return col.map(maskAndScaleL89).map(addNDVI);
}

// Komposit median tahunan (meredam sisa awan/noise), dipotong ke AOI
function getComposite(year) {
  var col = getCollection(year);
  print('Tahun ' + year + ' - jumlah scene utama (awan < ' + MAX_CLOUD + '%):', col.size());

  // Komposit cadangan: 1 tahun penuh, awan < GAPFILL_CLOUD %
  var backup = L89.filterBounds(aoiGeom)
                  .filterDate(year + '-01-01', year + '-12-31')
                  .filter(ee.Filter.lt('CLOUD_COVER', GAPFILL_CLOUD))
                  .map(maskAndScaleL89).map(addNDVI);
  print('Tahun ' + year + ' - jumlah scene cadangan:', backup.size());

  // mosaic(): citra terakhir di atas -> komposit utama diprioritaskan,
  // komposit cadangan hanya mengisi piksel yang kosong
  var primary = col.median();
  var filled  = ee.ImageCollection([backup.median(), primary]).mosaic();

  // Persentase piksel AOI yang terisi dari komposit utama (untuk laporan)
  var cov = primary.select('NDVI').mask().gt(0).reduceRegion({
    reducer: ee.Reducer.mean(), geometry: aoiGeom, scale: 300, maxPixels: 1e13
  }).get('NDVI');
  print('Tahun ' + year + ' - % AOI dari komposit utama:', ee.Number(cov).multiply(100));

  return filled
            .clip(aoiGeom)
            .set('year', year)
            .set('system:time_start', ee.Date.fromYMD(year, 7, 1).millis());
}


/* ============================================================================
 * 4. KLASIFIKASI KERAPATAN VEGETASI (4 KELAS)
 * ==========================================================================*/
//   1 = Sangat Rendah / Non-Vegetasi (NDVI < 0.2)
//   2 = Rendah                        (0.2 - 0.4)
//   3 = Sedang                        (0.4 - 0.6)
//   4 = Tinggi                        (> 0.6)
function classifyNDVI(ndvi) {
  return ee.Image(1)
           .where(ndvi.gte(0.2).and(ndvi.lt(0.4)), 2)
           .where(ndvi.gte(0.4).and(ndvi.lt(0.6)), 3)
           .where(ndvi.gte(0.6), 4)
           .updateMask(ndvi.mask())
           .rename('kelas')
           .toByte();
}

var CLASS_NAMES  = ['Sangat Rendah', 'Rendah', 'Sedang', 'Tinggi'];
var CLASS_KEYS   = ['Sangat_Rendah', 'Rendah', 'Sedang', 'Tinggi'];
var CLASS_COLORS = ['d7191c', 'fdae61', 'a6d96a', '1a9641'];


/* ============================================================================
 * 5. PARAMETER VISUALISASI
 * ==========================================================================*/
var visRGB   = {bands: ['RED', 'GREEN', 'BLUE'], min: 0.0, max: 0.25, gamma: 1.2};
var visNDVI  = {min: -0.2, max: 0.9,
                palette: ['8c510a', 'd8b365', 'f6e8c3', 'c7e9b4', '7fcdbb', '41ab5d', '006837']};
var visKelas = {min: 1, max: 4, palette: CLASS_COLORS};


/* ============================================================================
 * 6. PROSES PER TAHUN: LAYER PETA + STATISTIK LUAS
 * ==========================================================================*/

// Menghitung luas tiap kelas (ha) dengan Reducer.sum().group()
function areaPerClass(kelasImg, year) {
  var areaImg = ee.Image.pixelArea().divide(1e4)   // m2 -> ha
                  .addBands(kelasImg);
  var stats = areaImg.reduceRegion({
    reducer: ee.Reducer.sum().group({groupField: 1, groupName: 'kelas'}),
    geometry: aoiGeom,
    scale: SCALE,
    maxPixels: 1e13,
    tileScale: 4
  });
  var groups = ee.List(stats.get('groups'));
  // Ubah list [{kelas:1, sum:..}, ...] menjadi dictionary {'1': ha, ...}
  var dict = ee.Dictionary(groups.iterate(function (g, acc) {
    g = ee.Dictionary(g);
    var key = ee.Number(g.get('kelas')).int().format('%d');
    return ee.Dictionary(acc).set(key, g.get('sum'));
  }, ee.Dictionary({'1': 0, '2': 0, '3': 0, '4': 0})));

  var vals = ee.List(['1', '2', '3', '4']).map(function (k) {
    return ee.Number(dict.get(k));
  });
  var total = ee.Number(vals.reduce(ee.Reducer.sum()));
  var props = ee.Dictionary.fromLists(CLASS_KEYS, vals);
  var pct   = ee.Dictionary.fromLists(
    CLASS_KEYS.map(function (k) { return 'pct_' + k; }),
    vals.map(function (v) { return ee.Number(v).divide(total).multiply(100); })
  );
  return ee.Feature(null, props.combine(pct))
           .set('tahun', String(year))
           .set('total_ha', total);
}

// Rata-rata NDVI seluruh AOI
function meanNDVI(ndvi, year) {
  var m = ndvi.reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: aoiGeom,
    scale: SCALE,
    maxPixels: 1e13,
    tileScale: 4
  }).get('NDVI');
  return ee.Feature(null, {tahun: String(year), ndvi_mean: m});
}

var composites = [];
var areaFeatures = [];
var ndviFeatures = [];

YEARS.forEach(function (year, i) {
  var comp  = getComposite(year);
  var ndvi  = comp.select('NDVI');
  var kelas = classifyNDVI(ndvi);
  composites.push(comp.addBands(kelas));

  // Hanya tahun terakhir yang langsung tampil (shown = true), lainnya bisa dicentang
  var show = (i === YEARS.length - 1);
  Map.addLayer(comp,  visRGB,   'True Color ' + year, false);
  Map.addLayer(ndvi,  visNDVI,  'NDVI ' + year, false);
  Map.addLayer(kelas, visKelas, 'Kelas NDVI ' + year, show);

  areaFeatures.push(areaPerClass(kelas, year));
  ndviFeatures.push(meanNDVI(ndvi, year));
});

// Batas AOI (garis saja)
var outline = ee.Image().byte().paint({featureCollection: aoi, color: 1, width: 2});
Map.addLayer(outline, {palette: ['000000']}, 'Batas AOI');

// Peta perubahan NDVI (tahun akhir - tahun awal)
var first = YEARS[0], last = YEARS[YEARS.length - 1];
var dNDVI = composites[composites.length - 1].select('NDVI')
              .subtract(composites[0].select('NDVI')).rename('dNDVI');
Map.addLayer(dNDVI, {min: -0.4, max: 0.4, palette: ['b2182b', 'f7f7f7', '1b7837']},
             'Perubahan NDVI ' + first + '-' + last, false);


/* ============================================================================
 * 7. TABEL & GRAFIK STATISTIK (CONSOLE)
 * ==========================================================================*/
var areaFC = ee.FeatureCollection(areaFeatures);
var ndviFC = ee.FeatureCollection(ndviFeatures);

print('Luas kelas NDVI per tahun (ha & %):', areaFC);
print('Rata-rata NDVI per tahun:', ndviFC);

// (a) Grafik batang luas tiap kelas per tahun (ha)
var chartArea = ui.Chart.feature.byFeature({
    features: areaFC, xProperty: 'tahun', yProperties: CLASS_KEYS})
  .setChartType('ColumnChart')
  .setOptions({
    title: 'Luas Kelas Kerapatan Vegetasi per Tahun',
    hAxis: {title: 'Tahun'},
    vAxis: {title: 'Luas (ha)'},
    colors: CLASS_COLORS.map(function (c) { return '#' + c; })
  });
print(chartArea);

// (b) Grafik persentase (stacked) agar komposisi mudah dibandingkan
var chartPct = ui.Chart.feature.byFeature({
    features: areaFC, xProperty: 'tahun',
    yProperties: CLASS_KEYS.map(function (k) { return 'pct_' + k; })})
  .setChartType('ColumnChart')
  .setOptions({
    title: 'Komposisi Kelas NDVI (%)',
    isStacked: 'percent',
    hAxis: {title: 'Tahun'},
    vAxis: {title: 'Persentase luas'},
    colors: CLASS_COLORS.map(function (c) { return '#' + c; })
  });
print(chartPct);

// (c) Grafik tren rata-rata NDVI
var chartNDVI = ui.Chart.feature.byFeature({
    features: ndviFC, xProperty: 'tahun', yProperties: ['ndvi_mean']})
  .setChartType('LineChart')
  .setOptions({
    title: 'Tren Rata-rata NDVI ' + first + '-' + last,
    hAxis: {title: 'Tahun'},
    vAxis: {title: 'NDVI rata-rata'},
    pointSize: 6, lineWidth: 2, colors: ['#1a9641'], legend: {position: 'none'}
  });
print(chartNDVI);

// (d) Histogram sebaran NDVI tahun terakhir
var chartHist = ui.Chart.image.histogram({
    image: composites[composites.length - 1].select('NDVI'),
    region: aoiGeom, scale: 100, maxBuckets: 50})
  .setOptions({title: 'Histogram NDVI ' + last, hAxis: {title: 'NDVI'},
               vAxis: {title: 'Jumlah piksel'}, colors: ['#41ab5d']});
print(chartHist);


/* ============================================================================
 * 7B. NDVI PER KECAMATAN (asset Batas_Kec_Cilacap)
 * ==========================================================================*/
// Stack NDVI semua tahun menjadi satu citra multiband: ndvi_2016, ndvi_2020, ...
var ndviStack = ee.Image.cat(YEARS.map(function (y, i) {
  return composites[i].select('NDVI').rename('ndvi_' + y);
}));
var ndviBands = YEARS.map(function (y) { return 'ndvi_' + y; });

if (USE_KEC) {
  var kec = ee.FeatureCollection(KEC_PATH);

  // Rata-rata NDVI tiap kecamatan untuk setiap tahun + selisih (akhir - awal)
  // Delta NDVI dihitung sebagai band citra (tahun akhir - tahun awal) lalu dirata-rata
  // per kecamatan. Cara ini aman: kecamatan tanpa piksel valid cukup bernilai kosong,
  // tidak menggagalkan task ekspor.
  var deltaBand = ndviStack.select('ndvi_' + last).subtract(ndviStack.select('ndvi_' + first))
                           .rename('delta_ndvi');
  var kecStats = ndviStack.addBands(deltaBand).reduceRegions({
    collection: kec, reducer: ee.Reducer.mean(), scale: SCALE, tileScale: 4
  });
  print('NDVI rata-rata per kecamatan:', kecStats.select(['KECAMATAN', 'delta_ndvi'].concat(ndviBands)));

  var chartKec = ui.Chart.feature.byFeature({
      features: kecStats.sort('ndvi_' + last), xProperty: 'KECAMATAN', yProperties: ndviBands})
    .setChartType('ColumnChart')
    .setOptions({title: 'Rata-rata NDVI per Kecamatan', hAxis: {title: 'Kecamatan', slantedText: true},
                 vAxis: {title: 'NDVI'}, colors: ['#c2e699', '#78c679', '#238443']});
  print(chartKec);

  var chartKecDelta = ui.Chart.feature.byFeature({
      features: kecStats.sort('delta_ndvi'), xProperty: 'KECAMATAN', yProperties: ['delta_ndvi']})
    .setChartType('BarChart')
    .setOptions({title: 'Perubahan NDVI per Kecamatan ' + first + '-' + last,
                 hAxis: {title: 'Delta NDVI'}, legend: {position: 'none'}, colors: ['#b2182b']});
  print(chartKecDelta);

  // Peta koroplet perubahan NDVI per kecamatan + batas kecamatan
  var kecDeltaImg = kecStats.filter(ee.Filter.notNull(['delta_ndvi']))
                            .reduceToImage(['delta_ndvi'], ee.Reducer.first());
  Map.addLayer(kecDeltaImg, {min: -0.15, max: 0.15, palette: ['b2182b', 'f7f7f7', '1b7837']},
               'Delta NDVI per Kecamatan', false);
  Map.addLayer(ee.Image().byte().paint(kec, 1, 1), {palette: ['555555']}, 'Batas Kecamatan', false);
}


/* ============================================================================
 * 7C. HUBUNGAN NDVI DENGAN TUTUPAN LAHAN RBI 1:25.000 (asset Tutupan_Lahan_RBI)
 * ==========================================================================*/
var LC_NAMES  = {1: 'Permukiman', 2: 'Sawah', 3: 'Tegalan/Ladang', 4: 'Perkebunan/Kebun',
                 5: 'Hutan', 6: 'Hutan Mangrove', 7: 'Semak Belukar', 8: 'Padang Rumput/Alang',
                 9: 'Lahan Terbuka/Pasir', 10: 'Tambak/Empang', 11: 'Badan Air'};
var LC_COLORS = ['e31a1c', 'ffff73', 'fdbf6f', 'b2df8a', '1a7a1a', '00a884',
                 'a6d96a', 'd9f0a3', 'f5deb3', '80b1d3', '1f78b4'];
var LC_KEYS = Object.keys(LC_NAMES);   // ['1', ..., '11']

// Mengubah hasil Reducer.group menjadi dictionary {'kode': nilai}
function groupsToDict(groups, field, valueKey) {
  return ee.Dictionary(ee.List(groups).iterate(function (x, acc) {
    x = ee.Dictionary(x);
    return ee.Dictionary(acc).set(ee.Number(x.get(field)).int().format('%d'), x.get(valueKey));
  }, ee.Dictionary({})));
}

if (USE_LC) {
  var lc = ee.FeatureCollection(LC_PATH);
  // Rasterisasi poligon tutupan lahan berdasarkan kolom KODE
  var lcImg = lc.reduceToImage(['KODE'], ee.Reducer.first()).rename('lc').toInt();
  Map.addLayer(lcImg.clip(aoiGeom), {min: 1, max: 11, palette: LC_COLORS},
               'Tutupan Lahan RBI 1:25.000', false);

  // (a) Rata-rata NDVI tiap kelas tutupan lahan per tahun
  var lcMeanDicts = YEARS.map(function (y, i) {
    var g = composites[i].select('NDVI').addBands(lcImg).reduceRegion({
      reducer: ee.Reducer.mean().group({groupField: 1, groupName: 'kode'}),
      geometry: aoiGeom, scale: SCALE, maxPixels: 1e13, tileScale: 4
    }).get('groups');
    return groupsToDict(g, 'kode', 'mean');
  });
  var lcNdviFC = ee.FeatureCollection(LC_KEYS.map(function (k) {
    var f = ee.Feature(null, {kelas: LC_NAMES[k], kode: Number(k)});
    YEARS.forEach(function (y, i) {
      f = f.set('ndvi_' + y, ee.Algorithms.If(lcMeanDicts[i].contains(k), lcMeanDicts[i].get(k), null));
    });
    return f;
  }));
  print('Rata-rata NDVI per tutupan lahan RBI:', lcNdviFC);

  var chartLC = ui.Chart.feature.byFeature({
      features: lcNdviFC, xProperty: 'kelas', yProperties: ndviBands})
    .setChartType('ColumnChart')
    .setOptions({title: 'Rata-rata NDVI per Kelas Tutupan Lahan (RBI)',
                 hAxis: {title: 'Tutupan lahan', slantedText: true}, vAxis: {title: 'NDVI'},
                 colors: ['#c2e699', '#78c679', '#238443']});
  print(chartLC);

  // (b) Tabulasi silang: luas kelas NDVI (tahun terakhir) di dalam tiap tutupan lahan
  //     kode gabungan = kode_tutupan * 10 + kelas_NDVI
  var kelasLast = composites[composites.length - 1].select('kelas');
  var combo = lcImg.multiply(10).add(kelasLast).rename('combo');
  var crossGroups = ee.Image.pixelArea().divide(1e4).addBands(combo).reduceRegion({
    reducer: ee.Reducer.sum().group({groupField: 1, groupName: 'combo'}),
    geometry: aoiGeom, scale: SCALE, maxPixels: 1e13, tileScale: 4
  }).get('groups');
  var crossDict = groupsToDict(crossGroups, 'combo', 'sum');

  var crossFC = ee.FeatureCollection(LC_KEYS.map(function (k) {
    var f = ee.Feature(null, {kelas: LC_NAMES[k]});
    CLASS_KEYS.forEach(function (ck, c) {
      var key = String(Number(k) * 10 + (c + 1));
      f = f.set(ck, ee.Number(crossDict.get(key, 0)));
    });
    return f;
  }));
  print('Luas kelas NDVI ' + last + ' per tutupan lahan (ha):', crossFC);

  var chartCross = ui.Chart.feature.byFeature({
      features: crossFC, xProperty: 'kelas', yProperties: CLASS_KEYS})
    .setChartType('BarChart')
    .setOptions({title: 'Komposisi Kelas NDVI ' + last + ' di Tiap Tutupan Lahan',
                 isStacked: 'percent', hAxis: {title: 'Persentase luas'},
                 colors: CLASS_COLORS.map(function (c) { return '#' + c; })});
  print(chartCross);

  Export.table.toDrive({collection: lcNdviFC, description: 'NDVI_per_TutupanLahan', fileFormat: 'CSV'});
  Export.table.toDrive({collection: crossFC, description: 'Tabulasi_NDVI_TutupanLahan_' + last, fileFormat: 'CSV'});
}

if (USE_KEC) {
  Export.table.toDrive({collection: kecStats, description: 'NDVI_per_Kecamatan', fileFormat: 'CSV',
                        selectors: ['KECAMATAN', 'LUAS_HA', 'delta_ndvi'].concat(ndviBands)});
}


/* ============================================================================
 * 8. LEGENDA DI LAYAR MAP
 * ==========================================================================*/
var legend = ui.Panel({style: {position: 'bottom-left', padding: '8px 12px'}});
legend.add(ui.Label('Kerapatan Vegetasi (NDVI)',
                    {fontWeight: 'bold', fontSize: '14px', margin: '0 0 6px 0'}));

var ranges = ['< 0.2', '0.2 - 0.4', '0.4 - 0.6', '> 0.6'];
function legendRow(color, text) {
  var box = ui.Label('', {backgroundColor: '#' + color, padding: '8px', margin: '0 6px 4px 0'});
  var lbl = ui.Label(text, {margin: '0 0 4px 0', fontSize: '12px'});
  return ui.Panel([box, lbl], ui.Panel.Layout.Flow('horizontal'));
}
for (var k = 0; k < 4; k++) {
  legend.add(legendRow(CLASS_COLORS[k], CLASS_NAMES[k] + ' (' + ranges[k] + ')'));
}

// Colorbar NDVI kontinu
legend.add(ui.Label('NDVI kontinu', {fontWeight: 'bold', margin: '8px 0 4px 0'}));
var colorBar = ui.Thumbnail({
  image: ee.Image.pixelLonLat().select(0),
  params: {bbox: [0, 0, 1, 0.1], dimensions: '150x10', format: 'png',
           min: 0, max: 1, palette: visNDVI.palette},
  style: {stretch: 'horizontal', margin: '0 0 2px 0', maxHeight: '20px'}
});
legend.add(colorBar);
legend.add(ui.Panel([
  ui.Label(String(visNDVI.min), {margin: '0', fontSize: '11px'}),
  ui.Label(String(visNDVI.max), {margin: '0 0 0 110px', fontSize: '11px'})
], ui.Panel.Layout.Flow('horizontal')));
Map.add(legend);

// Judul peta
Map.add(ui.Label('NDVI Kabupaten Cilacap ' + YEARS.join(', '),
                 {position: 'top-center', fontWeight: 'bold', fontSize: '16px'}));


/* ============================================================================
 * 9. EKSPOR (OPSIONAL) - jalankan dari tab "Tasks"
 * ==========================================================================*/
Export.table.toDrive({
  collection: areaFC,
  description: 'Luas_Kelas_NDVI_' + first + '_' + last,
  fileFormat: 'CSV'
});

YEARS.forEach(function (year, i) {
  Export.image.toDrive({
    image: composites[i].select(['NDVI', 'kelas']).toFloat(),
    description: 'NDVI_Kelas_' + year,
    region: aoiGeom,
    scale: SCALE,
    crs: 'EPSG:32749',          // UTM 49S (Cilacap ~108,8–109,5° BT)
    maxPixels: 1e13
  });
});
