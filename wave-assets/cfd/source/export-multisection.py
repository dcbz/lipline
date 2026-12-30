"""Convert actual CFD volume fractions to a connected surface and exact
board support raster. No analytic ridge, separate ramp, lip deformation,
or estimated board height. The renderer and contacts use the same mesh."""
import numpy as np, vtk, struct, json, argparse, ctypes as C
from vtk.util.numpy_support import numpy_to_vtk,vtk_to_numpy
from pathlib import Path
parser=argparse.ArgumentParser()
parser.add_argument('run');parser.add_argument('out')
parser.add_argument('--start',type=int,default=0);parser.add_argument('--stop',type=int,default=20);parser.add_argument('--step',type=float,default=.125);parser.add_argument('--adaptive32',action='store_true');parser.add_argument('--resume',action='store_true')
args=parser.parse_args();run=Path(args.run);out=Path(args.out);out.mkdir(parents=True,exist_ok=True)
# A regular contact raster in global tank coordinates. Bottom-most
# upward crossing remains usable when the lip overhangs it.
X0,X1,Z0,Z1=-13.5,13.5,-5.6,49.25
NX,NZ=181,367
xx=np.linspace(X0,X1,NX);zz=np.linspace(Z0,Z1,NZ)
def extract(path):
 data=path.read_bytes();nx,ny,nz=struct.unpack_from('<III',data);x0,y0,z0,ds=struct.unpack_from('<ffff',data,12)
 a=np.frombuffer(data[28:],np.uint8).copy()
 img=vtk.vtkImageData();img.SetDimensions(nx,ny,nz);img.SetOrigin(x0,y0,z0);img.SetSpacing(ds,ds,ds);img.GetPointData().SetScalars(numpy_to_vtk(a,deep=True))
 iso=vtk.vtkFlyingEdges3D();iso.SetInputData(img);iso.SetValue(0,127.5);iso.Update()
 # Remove small detached droplets only from the support geometry, not
 # from the underlying CFD dataset. The largest body is the water surface.
 conn=vtk.vtkPolyDataConnectivityFilter();conn.SetInputConnection(iso.GetOutputPort());conn.SetExtractionModeToLargestRegion();conn.Update()
 clip=vtk.vtkBox();clip.SetBounds(X0,X1,-3.85,8.10,Z0,Z1)
 sm=vtk.vtkWindowedSincPolyDataFilter();sm.SetInputConnection(conn.GetOutputPort());sm.SetNumberOfIterations(6);sm.SetPassBand(.18);sm.BoundarySmoothingOff();sm.NormalizeCoordinatesOn()
 cut=vtk.vtkClipPolyData();cut.SetInputConnection(sm.GetOutputPort());cut.SetClipFunction(clip);cut.InsideOutOn()
 cleaner=vtk.vtkCleanPolyData();cleaner.SetInputConnection(cut.GetOutputPort())
 tris=vtk.vtkTriangleFilter();tris.SetInputConnection(cleaner.GetOutputPort());tris.Update();p=tris.GetOutput()
 v=vtk_to_numpy(p.GetPoints().GetData()).copy();ix=vtk_to_numpy(p.GetPolys().GetConnectivityArray()).reshape(-1,3).copy()
 # Most visible water faces should point up. VTK contour orientation
 # can depend on scalar order; use the median normal as a global check.
 n=np.cross(v[ix[:,1]]-v[ix[:,0]],v[ix[:,2]]-v[ix[:,0]])
 if np.sum(n[:,1])<0:ix[:,[1,2]]=ix[:,[2,1]]
 # Quantize FIRST, then sample this exact represented mesh.
 vi=np.rint(v*500).astype('<i2');v=vi.astype(np.float64)/500
 water=np.full((NZ,NX),np.inf);top=np.full((NZ,NX),-np.inf);roof=np.full((NZ,NX),-np.inf)
 # Compiled exact barycentric raster, same double-precision math.
 def ptr(a):return C.c_void_p(a.ctypes.data)
 raster=C.CDLL(str(Path(__file__).resolve().with_name("raster_contact.so"))).raster
 raster.argtypes=[C.c_void_p,C.c_void_p,C.c_int,C.c_void_p,C.c_int,C.c_void_p,C.c_int,C.c_void_p,C.c_void_p,C.c_void_p]
 vv=np.ascontiguousarray(v,dtype=np.float64);ii=np.ascontiguousarray(ix,dtype=np.int64)
 raster(ptr(vv),ptr(ii),len(ix),ptr(xx),NX,ptr(zz),NZ,ptr(water),ptr(top),ptr(roof))
 from scipy.ndimage import distance_transform_edt
 missing=~np.isfinite(water)
 X,Z=np.meshgrid(xx,zz)
 rock=Z<(-6.+.85*(X+11.))+.40
 if (missing&~rock)[1:-1,1:-1].any():
  issue=(missing&~rock).copy();issue[[0,-1],:]=False;issue[:,[0,-1]]=False
  print("Missing outside rock",issue.sum(),"x",X[issue].min(),X[issue].max(),"z",Z[issue].min(),Z[issue].max(),flush=True)
  raise RuntimeError("Interior support raster has holes outside rock wall")
 if missing.any():
  indices=distance_transform_edt(missing,return_distances=False,return_indices=True)
  water[missing]=water[tuple(indices[:,missing])]
  top[missing]=top[tuple(indices[:,missing])]
 clear=np.where(np.isfinite(roof)&(roof>water),roof-water,0)
 # Crest and side slopes are derived, not supplied by the game.
 high=np.max(v[:,1]);peak=np.argmax(v[:,1]);peakpos=v[peak].tolist()
 print(path.name,'vertices',len(v),'triangles',len(ix),'height',round(high,3),'peak',peakpos,'support gaps',missing.sum(),'air aperture',round(clear.max(),3),flush=True)
 mesh=struct.pack('<II',len(v),ix.size)+vi.tobytes()+ix.astype('<u4').tobytes()
 support=np.rint(np.clip(water,-5,10)*1000).astype('<i2')
 clearance=np.rint(np.clip(clear,0,10)*1000).astype('<u2')
 # Local volumetric fill distinguishes thick water from aerated, thin
 # sheets/spouts. This only shades the surface; never edits the CFD shape.
 from scipy.ndimage import gaussian_filter,map_coordinates,label,find_objects
 # a was reused by the triangle loop, so read original field explicitly.
 volume=np.frombuffer(data[28:],np.uint8).reshape(nz,ny,nx).astype(np.float32)/255.
 fill=gaussian_filter(volume,sigma=max(.8,.32/ds),mode='nearest')
 coords=np.vstack(((v[:,2]-z0)/ds,(v[:,1]-y0)/ds,(v[:,0]-x0)/ds))
 occupancy=map_coordinates(fill,coords,order=1,mode='nearest')
 aeration=np.rint(np.clip((.47-occupancy)/.32,0,1)*255).astype(np.uint8)
 # Distinct simulated water components above the local interface become
 # visual seeds for whitewater/spray, never an invented solid second wave.
 labels,nlabels=label(volume>.5)
 counts=np.bincount(labels.ravel());counts[0]=0
 main=int(np.argmax(counts));drops=[]
 for i,sl in enumerate(find_objects(labels),1):
  if i==main or sl is None or counts[i]>70:continue
  zz0,yy0,xx0=np.nonzero(labels[sl]==i)
  x=x0+(xx0.mean()+sl[2].start)*ds;y=y0+(yy0.mean()+sl[1].start)*ds;z=z0+(zz0.mean()+sl[0].start)*ds
  if not(X0<x<X1 and Z0<z<Z1):continue
  ix0=int(np.clip(round((x-X0)/(X1-X0)*(NX-1)),0,NX-1));iz0=int(np.clip(round((z-Z0)/(Z1-Z0)*(NZ-1)),0,NZ-1))
  if y<water[iz0,ix0]+.12:continue
  radius=(counts[i]*ds**3*3/(4*np.pi))**(1/3)
  drops.append((x,y,z,radius))
 droplets=np.rint(np.array(drops,dtype=np.float32).reshape(-1,4)*500).astype('<i2')
 return mesh,support,clearance,np.rint(top*1000).astype('<i2'),aeration,droplets,{'verts':len(v),'tris':len(ix),'peak':peakpos,'aperture':round(float(clear.max()),3),'support_gaps':int(missing.sum())}
records=json.loads((out/'manifest.json').read_text())['frames'] if args.resume and (out/'manifest.json').exists() else []
done={r['frame'] for r in records}
for frame in range(args.start,args.stop+1):
 if frame in done:continue
 if args.adaptive32 and not (.85<=frame*args.step<=2.15 or frame%2==0):continue
 path=run/f'raw-{frame:03d}.bin'
 if not path.exists():continue
 m,s,c,top,aeration,droplets,r=extract(path)
 (out/f'mesh-{frame:03d}.bin').write_bytes(m);(out/f'contact-{frame:03d}.bin').write_bytes(s.tobytes());(out/f'aperture-{frame:03d}.bin').write_bytes(c.tobytes())
 (out/f'top-{frame:03d}.bin').write_bytes(top.tobytes())
 (out/f'aeration-{frame:03d}.bin').write_bytes(aeration.tobytes());(out/f'droplets-{frame:03d}.bin').write_bytes(droplets.tobytes())
 records.append({'frame':frame,'time':frame*args.step,**r})
 records.sort(key=lambda x:x['frame'])
 (out/'manifest.tmp').write_text(json.dumps({'bounds':[X0,X1,Z0,Z1],'supportGrid':[NX,NZ],'step':args.step,'trackIncident':True,'meshUnitMM':2,'wall':{'rawX0':-11.,'rawZ0':-6.,'slope':.85},'frames':records},indent=2))
 (out/'manifest.tmp').replace(out/'manifest.json')
