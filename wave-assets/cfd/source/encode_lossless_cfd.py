from pathlib import Path
import numpy as np,struct,gzip,sys,zlib,json,time
u32=lambda x:struct.pack('<I',x)
def blocks(path):
 b=gzip.decompress(Path(path).read_bytes())
 assert b[:4]==b'CFD2'
 n=struct.unpack_from('<I',b,4)[0];m=json.loads(b[8:8+n]);off=8+n;out=[]
 for f in m['frames']:
  frame=[]
  for j in range(7):
   length=struct.unpack_from('<I',b,off)[0];off+=4;frame.append(b[off:off+length]);off+=length
  out.append(frame)
 assert off==len(b)
 return b,m,out
def shuffle(a):
 return np.ascontiguousarray(a.view(np.uint8).reshape(-1,a.dtype.itemsize).T).tobytes()
def delta(a,cols=1):
 x=a.reshape(-1,cols);p=np.zeros_like(x);p[1:]=x[:-1];return (x-p).reshape(-1)
def transformed(block,j,prev,mode):
 if mode=='raw':return block
 if j==0:
  n,m=struct.unpack_from('<II',block);p=np.frombuffer(block,'<u2',n*3,8);ix=np.frombuffer(block,'<u4',m,8+n*6)
  if mode=='shuffle':return block[:8]+shuffle(p)+shuffle(ix)
  if mode=='delta':return block[:8]+shuffle(delta(p,3))+shuffle(delta(ix))
 if j==3:
  h=block[:20];v=np.frombuffer(block,'<u2',offset=20);last=np.frombuffer(prev,'<u2',offset=20) if prev and len(prev)==len(block) else None
  if mode=='shuffle':return h+shuffle(v)
  if mode=='spatial':return h+shuffle(delta(v,5))
  if mode=='temporal':return h+shuffle(v-last if last is not None else v)
  if mode=='spatiotemporal':return h+shuffle(delta(v-last if last is not None else v,5))
 if j in [1,2,4,6]:
  v=np.frombuffer(block,'<u2')
  if mode=='shuffle':return shuffle(v)
  if mode=='spatial':return shuffle(delta(v,4 if j==6 else 1))
  if mode=='temporal':
   prior=np.frombuffer(prev,'<u2') if prev and len(prev)==len(block) else None
   return shuffle(v-prior if prior is not None else v)
  if mode=='spatiotemporal':
   prior=np.frombuffer(prev,'<u2') if prev and len(prev)==len(block) else None
   return shuffle(delta(v-prior if prior is not None else v,4 if j==6 else 1))
 raise ValueError((mode,j))
def gsize(arr):
 c=zlib.compressobj(6,zlib.DEFLATED,31);n=0
 for b in arr:n+=len(c.compress(b))
 return n+len(c.flush())
path=sys.argv[1];b,m,fs=blocks(path);mode_list=[]
for j in range(7):
 modes=['raw'] if j==5 else ['raw','shuffle','delta'] if j==0 else ['raw','shuffle','spatial','temporal','spatiotemporal'] if j!=6 else ['raw','shuffle','spatial']
 sizes={}
 for mode in modes:
  sizes[mode]=gsize(transformed(f[j],j,fs[i-1][j] if i else None,mode) for i,f in enumerate(fs))
 mode=min(sizes,key=sizes.get);mode_list.append(mode);print(j,sizes,'chosen',mode,flush=True)
m['losslessCodec']=mode_list
manifest=json.dumps(m,separators=(',',':')).encode();parts=[b'CFD3',u32(len(manifest)),manifest]
for i,f in enumerate(fs):
 for j,mode in enumerate(mode_list):
  x=transformed(f[j],j,fs[i-1][j] if i else None,mode);assert len(x)==len(f[j]);parts.extend([u32(len(x)),x])
out=gzip.compress(b''.join(parts),compresslevel=6)
dest=path.replace('.cfd.gz','.cfd3.gz');Path(dest).write_bytes(out)
print('TOTAL',path,Path(path).stat().st_size,len(out),'ratio',len(out)/Path(path).stat().st_size,'modes',mode_list,flush=True)
