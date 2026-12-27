import sys,struct,json
from pathlib import Path
import numpy as np
for case in sorted(Path(sys.argv[1]).iterdir()):
 if not case.is_dir():continue
 rows=[]
 for p in sorted(case.glob('section-*.bin')):
  b=p.read_bytes();nx,ny=struct.unpack_from('<II',b);x0,y0,ds=struct.unpack_from('<fff',b,8)
  if len(b)!=20+nx*ny:continue
  v=np.frombuffer(b[20:],np.uint8).reshape(ny,nx)>=128
  from scipy.ndimage import label
  liquid,n=label(v);counts=np.bincount(liquid.ravel());counts[0]=0;v=liquid==np.argmax(counts);air=~v
  under=np.maximum.accumulate(v,axis=0);above=np.maximum.accumulate(v[::-1],axis=0)[::-1];pocket=air&under&above;ap=pocket.sum(0)*ds
  # Largest actual contiguous cavity, not unrelated bubbles.
  ids=np.flatnonzero(ap>=.80)
  if len(ids):
   spans=np.split(ids,np.where(np.diff(ids)>1)[0]+1);g=max(spans,key=len);width=len(g)*ds
   x=x0+g.mean()*ds
   a=float(ap[g].max())
   top=y0+(np.where(v,np.arange(ny)[:,None],-1).max(0))*ds
   # Is it an open curling lip or a sealed bubble? Require a dry route to
   # the shoreward edge in the actual 2-D section.
   from scipy.ndimage import label
   la,n=label(air);labels=np.unique(la[:, -1]);labels=labels[labels>0]
   open_share=float(np.sum(pocket[:,g]&np.isin(la[:,g],labels))/max(1,pocket[:,g].sum()))
   # Independent opposing rise beyond the trough on actual water surface.
   rest=top[g[-1]+2:np.searchsorted(x0+np.arange(nx)*ds,9)]
   opp=float(rest[np.argmin(rest):].max()-rest.min()) if len(rest)>3 else None
   rows.append({'t':int(p.stem.split('-')[-1])*.0625,'width':width,'height':a,'x':round(float(x),2),'open':round(open_share,3),'opposing':opp})
 if rows:
  opens=[x for x in rows if x['open']>.5]
  best=max(opens or rows,key=lambda x:x['width']*x['height'])
  duration=sum(.0625 for x in opens if x['width']>=1.5 and x['height']>=1.5)
  print(case.name,'frames',len(list(case.glob('section-*'))),'best',best,'open duration',duration)
 else:print(case.name,'frames',len(list(case.glob('section-*'))),'no cavity')
 (case/'metrics.json').write_text(json.dumps(rows,indent=2))
