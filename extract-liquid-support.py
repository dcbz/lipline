"""Rasterize the actual, unified mesh's first upward surface, not a separate
heightfield. The exact same cross-crest transform as the runtime is used.
Each sample is the lowest upward-facing intersection of the connected
liquid surface, in metres above the fitted basal coordinate.
"""
import array, math, struct
from pathlib import Path
Q0,Q1,Z0,Z1,NQ,NZ=-4.14,9.06,-6.30,9.76,121,147
DQ=(Q1-Q0)/(NQ-1);DZ=(Z1-Z0)/(NZ-1)
def sm(a,b,x):
 t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)
def mapped(q,h,z):return q*(1-.61*sm(-.7,6.0,z)*sm(.06,.8,max(0,h)))
for frame in [0,2,4,6,7,8,9,10,12,16,24]:
 src=Path(f'wave-assets/union-{frame:02d}.bin').read_bytes()
 n,m=struct.unpack_from('<II',src);raw=array.array('h');raw.frombytes(src[8:8+6*n]);ix=array.array('H');ix.frombytes(src[8+6*n:])
 v=[(mapped(raw[i*3]/1000,raw[i*3+1]/1000,raw[i*3+2]/1000),max(0,raw[i*3+1]/1000),raw[i*3+2]/1000) for i in range(n)]
 support=[float('inf')]*(NQ*NZ)
 for i in range(0,m,3):
  a,b,c=(v[ix[i+j]] for j in range(3)); x,y,z=a; bx,by,bz=b;cx,cy,cz=c
  den=(bx-x)*(cz-z)-(bz-z)*(cx-x)
  if den>=-1e-8:continue # outward upward normal
  i0=max(0,math.ceil((min(x,bx,cx)-Q0)/DQ-1e-6));i1=min(NQ-1,math.floor((max(x,bx,cx)-Q0)/DQ+1e-6))
  j0=max(0,math.ceil((min(z,bz,cz)-Z0)/DZ-1e-6));j1=min(NZ-1,math.floor((max(z,bz,cz)-Z0)/DZ+1e-6))
  for j in range(j0,j1+1):
   zz=Z0+j*DZ
   for k in range(i0,i1+1):
    xx=Q0+k*DQ
    t=((xx-x)*(cz-z)-(zz-z)*(cx-x))/den;u=((bx-x)*(zz-z)-(bz-z)*(xx-x))/den
    if min(t,u,1-t-u)<-1e-5:continue
    yy=y+t*(by-y)+u*(cy-y);ind=j*NQ+k;support[ind]=min(support[ind],yy)
 missing=sum(not math.isfinite(x) for x in support)
 for _ in range(3):
  out=support[:]
  for j in range(NZ):
   for i in range(NQ):
    k=j*NQ+i
    if math.isfinite(support[k]):continue
    vals=[support[y*NQ+x] for x,y in [(i-1,j),(i+1,j),(i,j-1),(i,j+1)] if 0<=x<NQ and 0<=y<NZ and math.isfinite(support[y*NQ+x])]
    if vals:out[k]=sum(vals)/len(vals)
  support=out
 support=[v if math.isfinite(v) else 0 for v in support]
 b=array.array('h',(round(max(0,min(5.4,h))*1000) for h in support))
 Path(f'wave-assets/support-{frame:02d}.bin').write_bytes(b.tobytes())
 print(frame,'max',round(max(support),3),'missing',missing,'samples',len(support))
