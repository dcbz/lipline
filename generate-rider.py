import numpy as np, json, base64, math, sys
from pathlib import Path
D=Path(sys.argv[1]);out=Path(sys.argv[2])
verts=[];faces=[];groups=[];group=''
for line in (D/'base.obj').open():
 if line.startswith('v '):verts.append(list(map(float,line.split()[1:4])))
 elif line.startswith('g '):group=line.split()[1]
 elif line.startswith('f ') and group in ['body','helper-l-eye','helper-r-eye']:
  ids=[int(x.split('/')[0])-1 for x in line.split()[1:]]
  for i in range(1,len(ids)-1):faces.append([ids[0],ids[i],ids[i+1]]);groups.append(group)
orig=np.array(verts,dtype=np.float64);v=orig.copy()
for file,factor in [('male.target',.97),('athletic.target',.98)]:
 for line in (D/file).open():
  if line.startswith('#') or not line.strip():continue
  a=line.split()
  if len(a)==4:v[int(a[0])]+=factor*np.array(list(map(float,a[1:4])))
delta=v-orig
rig=json.load((D/'rig.json').open());gr=json.load((D/'groups.json').open());weights=json.load((D/'weights.json').open())['weights']
def obj2local(x):
 x=np.array(x)
 return np.stack([x[...,0]*.105,-x[...,2]*.105+.205,x[...,1]*.105-.305],axis=-1)
def rig2local(x):
 return np.array(x)*1.05+[0,.205,-.305]
def endpoint(k,end):
 e=rig[k][end];p=np.array(e['default_position'])
 if e['strategy']=='CUBE' and e.get('cube_name') in gr:
  ids=[i for a,b in gr[e['cube_name']] for i in range(a,b+1)]
 elif e.get('vertex_indices'):ids=e['vertex_indices']
 else:ids=[]
 if ids:
  d=delta[np.array(ids)].mean(0);p+=np.array([d[0],-d[2],d[1]])*.1
 return rig2local(p)
names=['pelvis','spine_01','spine_02','spine_03','neck_01','head','clavicle_l','upperarm_l','lowerarm_l','hand_l','thigh_l','calf_l','foot_l','clavicle_r','upperarm_r','lowerarm_r','hand_r','thigh_r','calf_r','foot_r']
names += [f'{digit}_{seg:02d}_{side}' for side in ['l','r'] for digit in ['thumb','index','middle','ring','pinky'] for seg in [1,2,3]]
def mapbone(k):
 if k in names:return k
 if k=='Root':return 'pelvis'
 if k.startswith('ball_'):return 'foot_'+k[-1]
 if k[-2:] in ['_l','_r']:return 'hand_'+k[-1]
 return 'pelvis'
boneInfo=[{'name':n,'head':endpoint(n,'head').tolist(),'tail':endpoint(n,'tail').tolist()} for n in names]
N=len(v);bw=np.zeros((N,len(names)),np.float32)
for k,arr in weights.items():
 j=names.index(mapbone(k))
 for i,w in arr:
  if i<N:bw[i,j]+=w
# Mesh includes official body only and optional fitting eyes; no helper
# genital/rig/clothes meshes. Covered anatomy all wears opaque neoprene.
mask=np.unique(np.array(faces).ravel());mapping=np.zeros(N,dtype=np.int32);mapping[mask]=np.arange(len(mask))
F=np.array(faces,dtype=np.int32);idx=mapping[F]
pos=obj2local(v[mask]);w=bw[mask];eyeL=np.zeros(len(mask),bool);eyeR=np.zeros(len(mask),bool)
for f,g in zip(idx,groups):
 if g=='helper-l-eye':eyeL[f]=1
 if g=='helper-r-eye':eyeR[f]=1
eye=eyeL|eyeR
w[eye]=0;w[eye,names.index('head')]=1
# Bone weights from official MPFB, consolidated to a fixed mobile rig.
no=w.sum(1)<1e-6;w[no,names.index('pelvis')]=1
sort=np.argsort(w,axis=1)[:,-4:][:,::-1]
ws=np.take_along_axis(w,sort,axis=1);ws/=ws.sum(1,keepdims=True)
quant=np.floor(ws*255+.5).astype(np.int16);quant[:,0]+=255-quant.sum(1)
quant=np.clip(quant,0,255).astype(np.uint8)
# Vertex clothing regions: short-sleeve wetsuit, shorts, neoprene fin socks.
x,y,z=pos.T
def group(*n):return w[:,[names.index(k) for k in n]].sum(1)
torso=group('pelvis','spine_01','spine_02','spine_03','clavicle_l','clavicle_r')
def along(n):
 b=boneInfo[names.index(n)];a=np.array(b['head']);d=np.array(b['tail'])-a
 return np.clip(((pos-a)@d)/(d@d),0,1)
arms=np.maximum(group('upperarm_l')*(along('upperarm_l')<.62),group('upperarm_r')*(along('upperarm_r')<.62))
short=np.maximum(group('thigh_l')*(along('thigh_l')<.52),group('thigh_r')*(along('thigh_r')<.52))
sock=group('foot_l','foot_r')
cloth=np.clip(short+sock,0,1)
# Entire pelvis covered, remove precise anatomical detail within garment.
cloth=np.maximum(cloth,((z>-.52)&(z<-.10)&(np.abs(x)<.27)).astype(float))
cloth=(cloth>.42).astype(float)
# Local smooth shorts/wetsuit shell for covered areas, preserving seams.
edgeA=np.concatenate((idx[:,0],idx[:,1],idx[:,2],idx[:,1],idx[:,2],idx[:,0]))
edgeB=np.concatenate((idx[:,1],idx[:,2],idx[:,0],idx[:,0],idx[:,1],idx[:,2]))
cnt=np.bincount(edgeA,minlength=len(pos));cnt=np.maximum(cnt,1)
covered=cloth>.5
for _ in range(5):
 avg=np.zeros_like(pos)
 for dim in range(3):avg[:,dim]=np.bincount(edgeA,weights=pos[edgeB,dim],minlength=len(pos))/cnt
 pos[covered]=pos[covered]*.62+avg[covered]*.38
# Wetsuit is charcoal with turquoise side panels, subtle seam/light variation.
rng=np.random.default_rng(159)
tone=.95+.06*np.sin(z*37+x*32)+rng.random(len(pos))*.04
skin=np.tile(np.array([.76,.49,.33]),(len(pos),1))*tone[:,None]
skin*=np.where(y[:,None]>.23,1.05,.97)
suit=np.tile(np.array([.12,.155,.185]),(len(pos),1))*tone[:,None]
panel=(np.abs(x)>.105)&(z>-.17)&(z<.28)&(y>.15)&(torso>.45)
suit[panel]=np.array([.10,.15,.18])*tone[panel,None]
# Seam detail following suit boundaries and long back zipper, not a solid mannequin.
seam=(abs(x)<.012)&(z>-.17)&(z<.31)&(y>.24)&covered
suit[seam]=np.array([.26,.30,.32])
shorts=(z<-.15)&covered;suit[shorts]*=.84
col=skin*(1-cloth[:,None])+suit*cloth[:,None]
# Fitted short dark hair on the anatomical scalp, not a separate helmet.
yy=v[mask,1];zz=v[mask,2]
hair=(yy>7.05+(np.clip(zz,0,1.6)*.38))&(group('head')>.60)&(~eye)
hairtone=.65+.32*(.5+.5*np.sin(x*180+z*58))+.10*rng.random(len(pos))
col[hair]=np.array([.15,.096,.058])*hairtone[hair,None]
# A subtle mottled scalp/skin and eye detail for a close camera.
col[eye]=[.87,.85,.78]
# eye helper's forward-facing extreme coloured brown; rest is sclera.
for e in [eyeL,eyeR]:
 if np.any(e):
  yy0=pos[e,1];ids=np.where(e)[0];pupil=ids[yy0<np.percentile(yy0,11)]
  col[pupil]=[.18,.12,.08]
# Create a volumetric cloth shell by normal offset where covered.
normal=np.zeros_like(pos);tris=pos[idx];norm=np.cross(tris[:,1]-tris[:,0],tris[:,2]-tris[:,0])
for i in range(3):np.add.at(normal,idx[:,i],norm)
normal/=np.maximum(1e-8,np.linalg.norm(normal,axis=1,keepdims=True))
# A separate tailored boardshort silhouette, not painted-on neoprene:
# rounded waist/hips, subtle loose hem, and a smaller tapered fin sock.
shortShell=covered&(z>-.62)&(z<-.09)
hem=np.exp(-((z+.475)/.060)**2)
offset=np.where(shortShell,.009+.006*hem,.0035)
# Smooth athletic scapula, trapezius and latissimus volume. Use the
# actual dorsal surface and skin weights to keep the joint centres and
# underlying skeleton intact (dimensions are metres in board space).
def smooth(a,b,x):
 u=np.clip((x-a)/(b-a),0,1);return u*u*(3-2*u)
dorsal=smooth(.202,.285,y)*(1-smooth(.18,.237,np.abs(x)))*smooth(-.12,-.02,z)*(1-smooth(.29,.38,z))*(1-cloth)
lat=np.exp(-((np.abs(x)-.114)/.063)**2-((z-.055)/.13)**2)
trap=np.exp(-((np.abs(x)-.063)/.060)**2-((z-.239)/.086)**2)
scap=np.exp(-((np.abs(x)-.112)/.042)**2-((z-.172)/.078)**2)
spine=np.exp(-(x/.020)**2)*smooth(-.07,.02,z)*(1-smooth(.25,.32,z))
pos[:,1]+=dorsal*(.011*lat+.009*trap+.007*scap-.0055*spine)
# Small real drape folds on the shorts' outer thighs. The opaque
# garment stays continuous over the pelvis and around both hems.
fold=np.sin(z*86+np.abs(x)*34)*np.exp(-((z+.31)/.16)**2)
offset+=np.where(shortShell,.0027*fold*smooth(.075,.19,np.abs(x)),0.)
pos[covered]+=normal[covered]*offset[covered,None]
pos[hair]+=normal[hair]*(.004+.004*np.sin(pos[hair,0]*155+pos[hair,2]*45)**2)[:,None]
def enc(a,dtype):return base64.b64encode(np.asarray(a,dtype=dtype).tobytes()).decode()
asset={'count':len(pos),'boneInfo':boneInfo,'position':enc(pos,'<f4'),'index':enc(idx.ravel(),'<u2'),'color':enc(np.clip(col*255,0,255),'u1'),'indices':enc(sort,'u1'),'weights':enc(quant,'u1')}
out.write_text('// CC0 MakeHuman anatomical mesh, macro targets and MPFB game weights, transformed and fitted with opaque boardshorts for LIPLINE. See HUMAN-ASSETS.md.\nglobalThis.LipHumanAsset='+json.dumps(asset,separators=(',',':'))+';\n')
print('vertices',len(pos),'triangles',len(idx),'bones',len(names),'covered',covered.sum(),'hair',hair.sum(),'asset bytes',out.stat().st_size)
