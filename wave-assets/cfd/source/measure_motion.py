import gzip,struct,json,numpy as np
from scipy.spatial import cKDTree
f=gzip.open('wave-assets/cfd/bank.cfd.gz','rb');f.read(4);meta=json.loads(f.read(struct.unpack('<I',f.read(4))[0]));frames=[]
m=gzip.open('wave-assets/cfd/bank-motion.gz','rb');m.read(8)
for item in meta['frames']:
    b=f.read(struct.unpack('<I',f.read(4))[0]);n,ixn=struct.unpack_from('<II',b);p=np.frombuffer(b,'<i2',n*3,8).reshape(-1,3).astype(np.float32)*.001
    ix=np.frombuffer(b,'<u4',ixn,8+n*6).reshape(-1,3);normal=np.zeros_like(p)
    face=np.cross(p[ix[:,1]]-p[ix[:,0]],p[ix[:,2]]-p[ix[:,0]])
    for k in range(3):np.add.at(normal,ix[:,k],face)
    normal/=np.maximum(1e-6,np.linalg.norm(normal,axis=1,keepdims=True))
    assert struct.unpack('<II',m.read(8))==(item['frame'],n)
    prev=np.frombuffer(m.read(n*6),'<i2').reshape(-1,3)*.001;nxt=np.frombuffer(m.read(n*6),'<i2').reshape(-1,3)*.001
    frames.append((p,normal,prev,nxt))
    for _ in range(6):f.read(struct.unpack('<I',f.read(4))[0])
def residual(p,q,m,mask):
    d,i=cKDTree(q).query(p[mask])
    return abs(((p[mask]-q[i])*m[i]).sum(1))
old=[];new=[]
for i,(a,b) in enumerate(zip(frames,frames[1:])):
    if .7<meta['frames'][i]['time']<2.25:
        p,n,_,d=a;q,m,e,_=b;mask=(p[:,1]>.1)&(abs(p[:,0])<6)&(p[:,2]>-4.8)&(p[:,2]<9.7)
        old.extend(residual(p,q,m,mask));new.extend(residual(p+d*.5,q+e*.5,m,mask))
print('measured point-to-plane residual at frame swap (raw m), before/after: mean',np.mean(old),np.mean(new),'p95',np.quantile(old,.95),np.quantile(new,.95))
