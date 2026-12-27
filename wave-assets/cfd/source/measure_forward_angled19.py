"""Measure physical forward-connected air cavities; do not treat every
roof/lower intersection as a visible barrel exit. A monotone downline
3-D connectivity test uses the real volume fractions, eroded by one
voxel for a body-sized passage. This is diagnostic, not shape editing.
"""
import numpy as np,struct,json,sys
from pathlib import Path
from scipy.ndimage import label,binary_erosion,binary_dilation
run=Path(sys.argv[1]);baked=Path(sys.argv[2]);m=json.loads((baked/'manifest.json').read_text())
nx,nz=m['supportGrid'];x0,x1,z0,z1=m['bounds'];xx,zz=np.meshgrid(np.linspace(x0,x1,nx),np.linspace(z0,z1,nz));dx=(x1-x0)/(nx-1);dz=(z1-z0)/(nz-1)
results=[]
for item in m['frames']:
 i=item['frame'];p=run/f'raw-{i:03d}.bin';q=baked/f'aperture-{i:03d}.bin';out=baked/f'forward-{i:03d}.bin'
 a=np.fromfile(q,'<u2').reshape(nz,nx)*.001;h=np.fromfile(baked/f'contact-{i:03d}.bin','<i2').reshape(nz,nx)*.001
 if out.exists():mask=np.fromfile(out,np.uint8).reshape(nz,nx)>0
 else:
  raw=p.read_bytes();gx,gy,gz,rx,ry,rz,ds=struct.unpack_from('<IIIffff',raw);v=np.frombuffer(raw[28:],np.uint8).reshape(gz,gy,gx);air=v<128
  wx=rx+np.arange(gx)*ds;wz=rz+np.arange(gz)*ds
  air &= (wz[:,None,None]>=(-6.+.85*(wx[None,None,:]+11.)))
  domain=binary_erosion(air,structure=np.ones((3,3,3),bool),border_value=1)
  reach=np.zeros_like(air);nxt=np.zeros((gy,gx),bool)
  for k in reversed(range(gz)):
   l,n=label(domain[k]);seeds=np.unique(np.r_[l[-1,:].ravel(),l[:,0].ravel(),l[:,-1].ravel(),l[nxt].ravel()]);seeds=seeds[seeds>0];nxt=np.isin(l,seeds);reach[k]=nxt
  reach=binary_dilation(reach,structure=np.ones((3,3,3),bool))&air
  ii=np.clip(np.rint((xx-rx)/ds).astype(int),0,gx-1);jj=np.clip(np.rint((h+a*.5-ry)/ds).astype(int),0,gy-1);kk=np.clip(np.rint((zz-rz)/ds).astype(int),0,gz-1)
  mask=reach[kk,jj,ii]&(a>.35)
  out.write_bytes((mask.astype(np.uint8)*255).tobytes())
 good=(a>=1.1)&mask
 area=float(good.sum()*dx*dz)
 widths=good.sum(1)*dx;runz=0.;longest=0.
 for w in widths:runz=runz+dz if w>=1.25 else 0.;longest=max(longest,runz)
 results.append(dict(t=item['time'],openArea=round(area,3),maxWidth=round(float(widths.max()),3),continuous=round(longest,3),frac=round(float(good.sum()/max(1,(a>=1.1).sum())),3)))
best=max(results,key=lambda r:r['openArea'])
duration=sum(b['t']-a['t'] for a,b in zip(results,results[1:]) if min(a['continuous'],b['continuous'])>=2)
print(run,'best forward open',best,'duration >=2m',round(duration,3))
(baked/'forward-metrics.json').write_text(json.dumps(results,indent=2))
