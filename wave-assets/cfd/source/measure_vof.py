"""Acceptance metrics on the represented mesh, not the initial conditions.
A candidate must fit a prone rider/camera within its actual open space,
and possess a continuous rising shoulder, not just high water."""
from pathlib import Path
import sys,json,numpy as np
from scipy.ndimage import label

for d in map(Path,sys.argv[1:]):
 if not (d/'manifest.json').exists():continue
 m=json.loads((d/'manifest.json').read_text());nx,nz=m['supportGrid'];dx=(m['bounds'][1]-m['bounds'][0])/(nx-1);dz=(m['bounds'][3]-m['bounds'][2])/(nz-1)
 print(d.name)
 results=[]
 for f in m['frames']:
  i=f['frame'];a=np.fromfile(d/f'aperture-{i:03d}.bin','<u2').reshape(nz,nx)*.001;h=np.fromfile(d/f'contact-{i:03d}.bin','<i2').reshape(nz,nx)*.001
  open_=a>=1.1
  # Exclude very thin gaps and detached isolated pockets.
  width=0.;longest=0;good=0
  for row in open_:
   c=0;w=0
   for v in row:
    c=c+1 if v else 0;w=max(w,c)
   width=max(width,w*dx);good+=w*dx>=1.25;longest=longest+1 if w*dx>=1.25 else 0
  n,counts=label(open_)[0:2];areas=np.bincount(n.ravel())[1:];area=float(areas.max()*dx*dz) if areas.size else 0.
  # One metre up a clean continuous shoulder, toward the crest.
  nstep=int(round(1./dx));rises=h[:,:-nstep]-h[:,nstep:]
  mask=(a[:,:-nstep]<.15)&(a[:,nstep:]<.15)&(rises>.85)&(rises<2.0)
  # Reject discontinuous support jumps across the roof.
  grad=-np.diff(h,axis=1)/dx
  for k in range(nstep):mask&=(grad[:,k:k+mask.shape[1]]<3)&(grad[:,k:k+mask.shape[1]]>-.25)
  shoulder=float(mask.any(axis=1).sum()*dz)
  r={'time':f['time'],'height':round(f['peak'][1],3),'aperture_m':round(a.max(),3),'open_width_m':round(width,3),'open_length_m':round(open_.any(1).sum()*dz,3),'rider_width_length_m':round(good*dz,3),'open_area_m2':round(area,3),'ramp_rows_m':round(shoulder,3)}
  results.append(r)
  if width>.3:print(r)
 best=max(results,key=lambda r:r['rider_width_length_m']*5+r['open_width_m']+.25*r['aperture_m'])
 print('BEST',best,'\n')
 (d/'metrics.json').write_text(json.dumps(results,indent=2))
