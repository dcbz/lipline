"""Height of the independent shoreward rise beyond the trough in front of
the physical folding lip, plus local current direction. This identifies
the unwanted second wall in the actual simulated water, not in a shader."""
import sys,struct,json
from pathlib import Path
import numpy as np
r=Path(sys.argv[1]);out=[];angled="--angled-wall" in sys.argv
for p in sorted(r.glob('raw-*.bin')):
 b=p.read_bytes();nx,ny,nz,x0,y0,z0,ds=struct.unpack_from('<IIIffff',b)
 if len(b)!=28+nx*ny*nz:continue
 wet=np.frombuffer(b[28:],np.uint8).reshape(nz,ny,nx)>=128
 air=~wet;under=np.maximum.accumulate(wet,axis=1);above=np.maximum.accumulate(wet[:,::-1],axis=1)[:,::-1];pocket=air&under&above
 cross=wet[:,:-1,:]&air[:,1:,:]
 ground=y0+(np.argmax(cross,axis=1)+.5)*ds
 validGround=cross.any(axis=1)
 ap=pocket.sum(axis=1)*ds
 X=x0+np.arange(nx)*ds;Z=z0+np.arange(nz)*ds
 rows=[];front=[]
 for j in np.flatnonzero((Z>=-1)&(Z<=29 if angled else Z<=22)):
  i=np.flatnonzero((ap[j]>.75)&(X>-12)&(X<4))
  if not len(i):continue
  blocks=np.split(i,np.where(np.diff(i)>1)[0]+1);i=max(blocks,key=len)
  if len(i)*ds<.6:continue
  start=i[-1]+2;end=np.searchsorted(X,7.5)
  if angled:end=min(end,np.searchsorted(X,(Z[j]+6.)/.85-11.-.25))
  if end-start<5:continue
  valid=np.flatnonzero(validGround[j,start:end])
  if len(valid)<5:continue
  end=start+valid[-1]+1
  if not validGround[j,start:end].all():continue
  v=ground[j,start:end]
  k=int(np.argmin(v));opp=float(np.max(v[k:])-v[k])
  rows.append(opp)
  front.append((j,start+k))
 if rows:
  o={'t':int(p.stem.split('-')[-1])*.0625,'rows':len(rows),'medianOpposingRise':round(float(np.median(rows)),3),'p90OpposingRise':round(float(np.percentile(rows,90)),3),'wallRowsShare':round(float(np.mean(np.array(rows)>1.5)),3)}
  vp=r/('velocity-'+p.name[4:])
  if vp.exists() and vp.stat().st_size==20+nx*nz*10:
   v=np.frombuffer(vp.read_bytes()[20:],'<i2').reshape(nz,nx,5)*.001
   o['troughNegativeZShare']=round(float(np.mean([v[j,i,3]<-.3 for j,i in front])),3)
  out.append(o)
(r/'opposing-metrics.json').write_text(json.dumps(out,indent=2))
print(r,'rows',len(out),'mean median',round(np.mean([x['medianOpposingRise'] for x in out]),3) if out else None)
