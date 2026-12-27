"""Bake adjacent-frame closest-surface displacement for temporal mesh playback.
No surface added; exact source mesh at each recorded time. Clamp displacement
near discontinuous topology, where interpolation cannot be unambiguous.
"""
import gzip,json,struct,sys
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree

src=Path(sys.argv[1]);out=Path(sys.argv[2]);f=gzip.open(src,'rb')
assert f.read(4)==b'CFD2'
meta=json.loads(f.read(struct.unpack('<I',f.read(4))[0]));frames=[]
for item in meta['frames']:
    b=f.read(struct.unpack('<I',f.read(4))[0])
    n,m=struct.unpack_from('<II',b)
    p=np.frombuffer(b,'<i2',n*3,8).reshape(-1,3).astype(np.float32)*(.001*meta.get('meshUnitMM',1))
    ix=np.frombuffer(b,'<u4',m,8+n*6).reshape(-1,3)
    normals=np.zeros_like(p)
    face=np.cross(p[ix[:,1]]-p[ix[:,0]],p[ix[:,2]]-p[ix[:,0]])
    for k in range(3): np.add.at(normals,ix[:,k],face)
    normals/=np.maximum(1e-6,np.linalg.norm(normals,axis=1,keepdims=True))
    frames.append((p,normals))
    for _ in range(6):f.read(struct.unpack('<I',f.read(4))[0])
def match(cur,other):
    p,n=cur;q,m=other
    ds,ii=cKDTree(q).query(p,k=8)
    w=np.maximum(0,(m[ii]*n[:,None]).sum(2))**2/np.maximum(.015,ds)**2
    # Project onto adjacent local planes, suppressing unreliable matches
    # across an opening or a newly detached droplet.
    weights=w/np.maximum(1e-8,w.sum(1,keepdims=True))
    vec=q[ii]-p[:,None]
    plane=(vec*m[ii]).sum(2)
    offset=(weights[:,:,None]*plane[:,:,None]*m[ii]).sum(1)
    d=np.linalg.norm(offset,axis=1)
    offset*=np.minimum(1,.23/np.maximum(1e-7,d))[:,None]
    offset*=np.clip((.50-ds[:,0])/.25,0,1)[:,None]
    return np.rint(offset*1000).astype('<i2')
with gzip.open(out,'wb',compresslevel=6) as fo:
    fo.write(b'MOT1'+struct.pack('<I',len(frames)))
    for i,cur in enumerate(frames):
        prev=match(cur,frames[i-1]) if i else np.zeros(cur[0].shape,dtype="<i2")
        nxt=match(cur,frames[i+1]) if i+1<len(frames) else np.zeros(cur[0].shape,dtype="<i2")
        fo.write(struct.pack('<II',meta['frames'][i]['frame'],len(cur[0])))
        fo.write(prev.tobytes());fo.write(nxt.tobytes())
print(out,out.stat().st_size,len(frames),'frames')
