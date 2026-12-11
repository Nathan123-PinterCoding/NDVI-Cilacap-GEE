import csv, sys, matplotlib
matplotlib.use('Agg'); import matplotlib.pyplot as plt, numpy as np
D=sys.argv[1]; O=sys.argv[2]
plt.rcParams.update({'font.size':9,'axes.spines.top':False,'axes.spines.right':False})
f=lambda x: float(x.replace(',','')) if x else np.nan
rd=lambda n: list(csv.DictReader(open(D+n)))
ks=['Sangat_Rendah','Rendah','Sedang','Tinggi']; nm=['Sangat Rendah (<0,2)','Rendah (0,2–0,4)','Sedang (0,4–0,6)','Tinggi (>0,6)']
cc=['#d7191c','#fdae61','#a6d96a','#1a9641']
L=rd('3475513c-ee-chart.csv'); yrs=[r['tahun'] for r in L]
M=rd('8f36bf7b-ee-chart__2_.csv')
# Fig A: luas kelas + tren
fig,ax=plt.subplots(1,2,figsize=(9,3.3),dpi=200,gridspec_kw={'width_ratios':[1.6,1]})
x=np.arange(3); w=0.2
for i,k in enumerate(ks):
    v=[f(r[k])/1000 for r in L]; b=ax[0].bar(x+(i-1.5)*w,v,w,color=cc[i],label=nm[i])
    for xi,vi in zip(x+(i-1.5)*w,v): ax[0].text(xi,vi+2,f'{vi:.1f}',ha='center',fontsize=6.5)
ax[0].set_xticks(x,yrs); ax[0].set_ylabel('Luas (ribu ha)'); ax[0].set_title('(a) Luas kelas kerapatan vegetasi',fontsize=10)
ax[0].legend(fontsize=7,frameon=False,loc='upper center',ncol=4,bbox_to_anchor=(0.5,-0.1),columnspacing=0.8,handlelength=1.2); ax[0].set_ylim(0,200)
mv=[f(r['ndvi_mean']) for r in M]
ax[1].plot(yrs,mv,'o-',color='#1a9641',lw=2)
for xi,vi in zip(yrs,mv): ax[1].text(xi,vi+0.003,f'{vi:.3f}',ha='center',fontsize=8)
ax[1].set_ylim(0.65,0.72); ax[1].set_ylabel('NDVI rata-rata'); ax[1].set_title('(b) Tren rata-rata NDVI',fontsize=10)
plt.tight_layout(); plt.savefig(O+'gbr_luas_tren.png'); plt.close()
# Fig B: kecamatan
K=rd('3d558cda-ee-chart__4_.csv')
DD={r['KECAMATAN']:f(r['delta_ndvi']) for r in rd('cfa75f78-ee-chart__5_.csv')}
K=sorted(K,key=lambda r: DD[r['KECAMATAN']])
names=[r['KECAMATAN'] for r in K]; d=[DD[n] for n in names]
fig,ax=plt.subplots(1,2,figsize=(9,4.6),dpi=200,sharey=True)
y=np.arange(len(K))
for j,(yr,col) in enumerate([('2016','#c2e699'),('2020','#78c679'),('2024','#238443')]):
    ax[0].barh(y+(j-1)*0.27,[f(r['ndvi_'+yr]) for r in K],0.27,color=col,label=yr)
ax[0].set_yticks(y,names,fontsize=7.5); ax[0].set_xlim(0.45,0.85); ax[0].set_xlabel('NDVI rata-rata'); ax[0].legend(fontsize=7,frameon=False,loc='lower right')
ax[0].set_title('(a) NDVI rata-rata per kecamatan',fontsize=10)
ax[1].barh(y,d,color=['#b2182b' if v<0 else '#1b7837' for v in d])
for yi,v in zip(y,d): ax[1].text(v+(0.003 if v>=0 else -0.003),yi,f'{v:+.3f}',va='center',ha='left' if v>=0 else 'right',fontsize=6.5)
ax[1].axvline(0,color='k',lw=.6); ax[1].set_xlim(-0.16,0.06); ax[1].set_xlabel('ΔNDVI 2016–2024'); ax[1].set_title('(b) Perubahan NDVI per kecamatan',fontsize=10)
plt.tight_layout(); plt.savefig(O+'gbr_kecamatan.png'); plt.close()
# Fig C: LC
C=rd('d2d2a368-ee-chart__6_.csv'); X=rd('440bc3e6-ee-chart__7_.csv')
order=sorted(range(len(C)),key=lambda i:-f(C[i]['ndvi_2024']))
fig,ax=plt.subplots(1,2,figsize=(9,3.6),dpi=200)
lab=[C[i]['kelas'] for i in order]; y=np.arange(len(lab))
for j,(yr,col) in enumerate([('2016','#c2e699'),('2020','#78c679'),('2024','#238443')]):
    ax[0].barh(y+(j-1)*0.27,[f(C[i]['ndvi_'+yr]) for i in order],0.27,color=col,label=yr)
ax[0].set_yticks(y,lab,fontsize=7.5); ax[0].invert_yaxis(); ax[0].axvline(0,color='k',lw=.5); ax[0].set_xlabel('NDVI rata-rata'); ax[0].legend(fontsize=7,frameon=False,loc='lower right')
ax[0].set_title('(a) NDVI per tutupan lahan RBI',fontsize=10)
Xd={r['kelas']:r for r in X}; left=np.zeros(len(lab))
for i,k in enumerate(ks):
    tot=np.array([sum(f(Xd[l][kk]) for kk in ks) for l in lab]); v=np.array([f(Xd[l][k]) for l in lab])/tot*100
    ax[1].barh(y,v,left=left,color=cc[i],label=nm[i]); left+=v
ax[1].set_yticks(y,lab,fontsize=7.5); ax[1].invert_yaxis(); ax[1].set_xlim(0,100); ax[1].set_xlabel('% luas tutupan lahan')
ax[1].set_title('(b) Komposisi kelas NDVI 2024 per tutupan lahan',fontsize=10)
ax[1].legend(fontsize=6.5,frameon=False,loc='upper center',bbox_to_anchor=(0.4,-0.18),ncol=2)
plt.tight_layout(); plt.savefig(O+'gbr_tutupan_lahan.png'); plt.close()
