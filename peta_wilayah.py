import shapefile, sys, matplotlib
matplotlib.use('Agg'); import matplotlib.pyplot as plt
from matplotlib.patches import Polygon as P, Patch
from matplotlib.collections import PatchCollection
d=sys.argv[1]; out=sys.argv[2]
COL={1:'#e31a1c',2:'#ffff73',3:'#fdbf6f',4:'#b2df8a',5:'#1a7a1a',6:'#00a884',7:'#a6d96a',8:'#d9f0a3',9:'#f5deb3',10:'#80b1d3',11:'#1f78b4'}
NM={}
fig,ax=plt.subplots(1,2,figsize=(14,6.2),dpi=160)
def draw(a,path,colorfn,lw=0.2,ec='k'):
    r=shapefile.Reader(path); ps=[];cs=[]
    for sr in r.iterShapeRecords():
        pts=sr.shape.points; parts=list(sr.shape.parts)+[len(pts)]
        for i in range(len(parts)-1):
            ps.append(P(pts[parts[i]:parts[i+1]],closed=True)); cs.append(colorfn(sr.record))
    a.add_collection(PatchCollection(ps,facecolor=cs,edgecolor=ec,linewidth=lw))
    return r
import colorsys,random
random.seed(3); kc={}
def kcol(rec):
    k=rec[0]
    if k not in kc: kc[k]=colorsys.hsv_to_rgb(random.random(),0.35,0.95)
    return kc[k]
r=draw(ax[0],d+'Batas_Kec_Cilacap',kcol,0.6)
for sr in r.iterShapeRecords():
    xs=[p[0] for p in sr.shape.points]; ys=[p[1] for p in sr.shape.points]
    # label at bbox center of largest part approx
    bx=sr.shape.bbox; ax[0].text((bx[0]+bx[2])/2,(bx[1]+bx[3])/2,sr.record[0],fontsize=5.5,ha='center',va='center')
ax[0].set_title('Wilayah Studi: 24 Kecamatan Kab. Cilacap',fontsize=11)
def lcol(rec):
    NM[rec[0]]=rec[1]; return COL[rec[0]]
draw(ax[1],d+'Tutupan_Lahan_RBI_Cilacap',lcol,0)
draw(ax[1],d+'Batas_Kab_Cilacap',lambda r:(0,0,0,0),0.6)
ax[1].set_title('Tutupan Lahan RBI 1:25.000 (BIG)',fontsize=11)
ax[1].legend(handles=[Patch(color=COL[k],label=NM[k]) for k in sorted(NM)],loc='lower left',fontsize=7,frameon=True)
for a in ax:
    a.set_xlim(108.53,109.42); a.set_ylim(-7.82,-7.12); a.set_aspect('equal')
    a.tick_params(labelsize=7); a.set_xlabel('Bujur (°BT)',fontsize=8); a.set_ylabel('Lintang',fontsize=8); a.grid(alpha=.3,lw=.3)
plt.tight_layout(); plt.savefig(out)
