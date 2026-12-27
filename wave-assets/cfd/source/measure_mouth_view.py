"""Directly sample visibility from body-sized air cavities to real open sky.
No reconstructed water geometry; all ray intersections and sky openings are
measured in the solver's original 3-D volume fraction field."""
import sys,struct,json
from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates
run=Path(sys.argv[1]);angled="--angled-wall" in sys.argv
results=[]
for path in sorted(run.glob('raw-*.bin')):
 raw=path.read_bytes();nx,ny,nz,x0,y0,z0,ds=struct.unpack_from('<IIIffff',raw)
 if len(raw)!=28+nx*ny*nz:continue
 data=np.frombuffer(raw[28:],np.uint8).reshape(nz,ny,nx)
 wet=data>=128
 under=np.maximum.accumulate(wet,axis=1)
 above=np.maximum.accumulate(wet[:,::-1,:],axis=1)[:,::-1,:]
 pocket=(~wet)&under&above
 span=pocket.sum(axis=1)*ds
 # sample only the rideable region, not a cavity in the outside sponge
 sx,sy=np.meshgrid(np.linspace(-.50,.90,17),np.linspace(-.09,.70,13))
 sx=sx.ravel();sy=sy.ravel()
 dist=np.arange(ds,12.01,ds)
 origin_count=0;visibility=[];closest=[]
 for k in range(max(1,round((-2-z0)/ds)),min(nz-1,round((25-z0)/ds)),max(1,round(1/ds))):
  valid=np.flatnonzero((span[k]>1.0)&(np.arange(nx)*ds+x0>-9)&(np.arange(nx)*ds+x0<7))
  if len(valid)<4:continue
  # Largest contiguous aperture in the physical cross section, instead
  # of a disconnected distant droplet. Use its central low riding line.
  blocks=np.split(valid,np.where(np.diff(valid)>1)[0]+1);block=max(blocks,key=len)
  if len(block)*ds<1.0:continue
  i=int(block[len(block)//2]);j0=np.flatnonzero(pocket[k,:,i])
  if len(j0)<4:continue
  yy=j0[0]+min(2.5,.42*len(j0));xx=i
  # Direct rays through the face, not a path allowed to curve around a wall.
  zs=np.broadcast_to(k+dist[None,:]/ds,(len(sx),len(dist)))
  ys=yy+sy[:,None]*dist[None,:]/ds
  xs=xx+sx[:,None]*dist[None,:]/ds
  coords=np.stack((zs,ys,xs))
  within=(zs<nz-1)&(ys>1)&(ys<ny-1)&(xs>1)&(xs<nx-1)
  if angled:within &= z0+zs*ds >= (-6.+.85*(x0+xs*ds+11.))
  clear=(map_coordinates(data,coords,order=1,mode='nearest')<128)&within
  no_block=np.logical_and.accumulate(clear,axis=1)
  sees_sky=(map_coordinates(above.astype(np.uint8),coords,order=0,mode='nearest')==0)&no_block
  # An opening counts only if the ray can progress downline several
  # metres and remain in open air. A tiny hole between spray droplets
  # should not be treated as a readable shoulder.
  open_sky=sees_sky & (dist[None,:]>=2)
  good=open_sky.any(axis=1)&no_block[:,-1]
  origin_count+=1
  visibility.append(float(good.mean()))
  if np.any(good):
   dd=dist[np.argmax(open_sky[good],axis=1)];closest.append(float(np.median(dd)))
 if origin_count:
  results.append({'frame':int(path.stem.split('-')[-1]),'time':int(path.stem.split('-')[-1])*.0625,'origins':origin_count,'directSkyShare':round(float(np.mean(visibility)),4),'medianOpenDistance':round(float(np.median(closest)),3) if closest else None,'noExitShare':round(float(np.mean(np.array(visibility)==0)),3)})
out=run/'mouth-metrics.json';out.write_text(json.dumps(results,indent=2))
if results:
 print(run,'frames',len(results),'mean view',round(np.mean([r['directSkyShare'] for r in results]),4),'max',max(results,key=lambda r:r['directSkyShare']),'median distance',np.nanmedian([r['medianOpenDistance'] if r['medianOpenDistance'] is not None else np.nan for r in results]))
