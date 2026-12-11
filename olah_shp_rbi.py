import shapefile, os, sys, collections
from shapely.geometry import shape, mapping
from shapely.ops import unary_union, transform
from shapely import make_valid, force_2d
import pyproj
d=sys.argv[1]; out=sys.argv[2]
utm=pyproj.Transformer.from_crs(4326,32749,always_xy=True).transform
PRJ='GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]'
def geoms(name):
    r=shapefile.Reader(d+name)
    for sr in r.iterShapeRecords():
        if not sr.shape.points: continue
        g=make_valid(force_2d(shape(sr.shape.__geo_interface__)))
        g=g.buffer(0) if g.geom_type not in('Polygon','MultiPolygon') else g
        yield g, sr.record.as_dict()
def write(path, fields, rows):
    w=shapefile.Writer(path, shapeType=shapefile.POLYGON, encoding='utf-8')
    for f in fields: w.field(*f)
    for g,attrs in rows:
        polys=[g] if g.geom_type=='Polygon' else [p for p in getattr(g,'geoms',[]) if p.geom_type=='Polygon']
        if not polys: continue
        w.shape(shapefile.Shape._from_geojson(mapping(g if g.geom_type in ('Polygon','MultiPolygon') else unary_union(polys))) if False else None) if False else None
        parts=[]
        for p in polys:
            parts.append(list(p.exterior.coords)[::-1] if p.exterior.is_ccw else list(p.exterior.coords))
            for i in p.interiors:
                c=list(i.coords); parts.append(c if i.is_ccw else c[::-1])
        w.poly(parts); w.record(*attrs)
    w.close(); open(path+'.prj','w').write(PRJ); open(path+'.cpg','w').write('UTF-8')
def km2(g): return transform(utm,g).area/1e6
# desa
desa=[(g,r) for g,r in geoms('ADMINISTRASIDESA_AR_25K') if r['WADMKK']=='Kabupaten Cilacap']
desa=[(g.buffer(0),r) for g,r in desa]
for _,r in desa:
    if r['WADMKC']=='Candrungmangu': r['WADMKC']='Gandrungmangu'
print('desa',len(desa),'kec',len(set(r['WADMKC'] for _,r in desa)))
write(out+'Batas_Desa_Cilacap',[('DESA','C',60),('KECAMATAN','C',40),('KABUPATEN','C',40),('LUAS_HA','N',14,2)],
      [(g,[r['NAMOBJ'],r['WADMKC'],'Cilacap',round(km2(g)*100,2)]) for g,r in desa])
kab=unary_union([g for g,_ in desa]).buffer(0)
print('kab km2',round(km2(kab),1), kab.geom_type, len(getattr(kab,'geoms',[kab])))
write(out+'Batas_Kab_Cilacap',[('KABUPATEN','C',40),('PROVINSI','C',40),('LUAS_HA','N',14,2)],[(kab,['Cilacap','Jawa Tengah',round(km2(kab)*100,2)])])
# kecamatan
kec=collections.defaultdict(list)
for g,r in desa: kec[r['WADMKC']].append(g)
write(out+'Batas_Kec_Cilacap',[('KECAMATAN','C',40),('LUAS_HA','N',14,2)],[(unary_union(v).buffer(0),[k,round(km2(unary_union(v))*100,2)]) for k,v in sorted(kec.items())])
print('kec',len(kec))
# tutupan lahan
LC=[('PEMUKIMAN_AR_25K',1,'Permukiman'),('BANGUNAN_AR_25K',1,'Permukiman'),('AGRISAWAH_AR_25K',2,'Sawah'),
    ('AGRILADANG_AR_25K',3,'Tegalan/Ladang'),('AGRIKEBUN_AR_25K',4,'Perkebunan/Kebun'),('AGRITANAMCAMPUR_AR_25K',4,'Perkebunan/Kebun'),
    ('NONAGRIHUTANKERING_AR_25K',5,'Hutan'),('NONAGRIHUTANBASAH_AR_25K',6,'Hutan Mangrove'),
    ('NONAGRISEMAKBELUKAR_AR_25K',7,'Semak Belukar'),('NONAGRIALANG_AR_25K',8,'Padang Rumput/Alang'),
    ('PASIR_AR_25K',9,'Lahan Terbuka/Pasir'),('PESISIR_AR_25K',9,'Lahan Terbuka/Pasir'),
    ('EMPANG_AR_25K',10,'Tambak/Empang'),('GARAM_AR_25K',10,'Tambak/Empang'),('DANAU_AR_25K',11,'Badan Air'),('SUNGAI_AR_25K',11,'Badan Air')]
from shapely.prepared import prep
pk=prep(kab); rows=[]; area=collections.Counter(); dates=collections.Counter()
for lay,kode,nama in LC:
    for g,r in geoms(lay):
        if not pk.intersects(g): continue
        c=g.intersection(kab)
        if c.is_empty: continue
        if c.geom_type=='GeometryCollection': c=unary_union([p for p in c.geoms if p.geom_type in('Polygon','MultiPolygon')])
        if c.is_empty or c.geom_type not in('Polygon','MultiPolygon'): continue
        a=km2(c); area[nama]+=a
        dates[str(r.get('AQDATE',''))[:4]]+=1
        rows.append((c,[kode,nama,round(a*100,2)]))
write(out+'Tutupan_Lahan_RBI_Cilacap',[('KODE','N',3,0),('KELAS','C',30),('LUAS_HA','N',14,2)],rows)
tot=sum(area.values())
for k,v in area.most_common(): print(f'{k:22s} {v:9.1f} km2 {v/km2(kab)*100:5.1f}%')
print('total LC',round(tot,1),'kab',round(km2(kab),1)); print('AQDATE years',dates.most_common(8))
