"""Offline three-dimensional free-surface liquid bake (Eulerian level set).
A shaped incident swell and plunging jet initialize liquid volume, then
gravity, 3-D velocity advection, incompressibility pressure projection and
level-set transport determine the changing surface. No heightfield meshing
inside the overturning region. Render-only shell is extracted separately so
the browser can preserve the interactive solver's exact board contact.
"""
import json, struct, sys, time
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter, distance_transform_edt
import vtk
from vtk.util.numpy_support import numpy_to_vtk,vtk_to_numpy
from pathlib import Path

D=.18; NX,NY,NZ=96,46,88
X0,Y0,Z0=-8.64,-2.34,-6.48
X,Y,Z=np.meshgrid(X0+D*np.arange(NX),Y0+D*np.arange(NY),Z0+D*np.arange(NZ),indexing='ij')
X=X.astype('f');Y=Y.astype('f');Z=Z.astype('f')
I,J,K=np.indices(X.shape,dtype='f')
def sm(a,b,x):
    t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def ga(x):return np.exp(-x*x)
def crest(z):return -1.75-.29*z+.31*ga((z-1.3)/2.6)
Q=X-crest(Z); H=2.35+.73*ga((Z-1)/3.8)+.12*np.sin(Z*.94)
bed=-2.32+1.43*sm(-5,7,X)+.12*ga((Z-5)/3)
solid=Y<bed
floor=.14+H*ga((Q+.1)/3.25)*(1-sm(.05,2.15,Q))+1.56*ga((Q-5.05)/1.16)*ga((Z-3.9)/2.4)+.08*np.sin(Q*1.8+Z*.66)
cx=1.68; cy=.75+H*.43; rx=2.03;ry=H*.69
ux=(Q-cx)/rx;uy=(Y-cy)/ry;angle=np.arctan2(uy,ux)
end=-.59+.67*sm(-4,4,Z); begin=2.67
opening=sm(-5,-2.4,Z)*(1-sm(6,10,Z))
thick=(.26+.24*sm(end,end+.8,angle))*(.38+.62*opening)
ribbon=np.minimum(thick-np.abs(np.sqrt(ux*ux+uy*uy)-1)*np.minimum(rx,ry),np.minimum((angle-end)*1.6,(begin-angle)*1.6))
ribbon=np.minimum(ribbon,(opening-.02)*1.5)
phi=np.maximum(floor-Y,ribbon)
phi=np.minimum(phi,Y-bed)
# Smooth only the implicit volume, not the resulting triangles.
phi=gaussian_filter(phi,.62).astype('f')
# Correct conservative liquid volume after semi-Lagrangian interpolation.
# Grid air/solid cannot gain liquid; the level set is shifted only within
# available fluid cells, and its original total cell volume is preserved.
phi=np.minimum(phi,Y-bed);target=int(np.count_nonzero((phi>0)&~solid))
jet=sm(.5,H+.35,Y)*sm(-2,0,Q)
reflected=ga((Q-5.4)/1.6)*ga((Z-4)/3)
surge=ga((Q+.8)/3.5)
u=(.35+1.7*surge+2.3*jet-1.7*reflected).astype('f')
v=(.30*surge-2.1*jet*sm(1.4,3.5,Q)).astype('f')
w=(.16+.52*jet).astype('f')
for a in (u,v,w):a[solid]=0
def neighbors(a):
    return [np.roll(a,s,axis=ax) for ax in range(3) for s in (-1,1)]
def boundaries(a,b,c):
    a[0]=a[-1]=0;b[:,0]=b[:,-1]=0;c[:,:,0]=c[:,:,-1]=0
    for f in (a,b,c): f[solid]=0
def step(dt):
    global phi,u,v,w
    coords=[I-u*dt/D,J-v*dt/D,K-w*dt/D]
    u,v,w,phi=[map_coordinates(f,coords,order=1,mode='nearest',prefilter=False).astype('f') for f in (u,v,w,phi)]
    v-=9.81*dt
    boundaries(u,v,w)
    liquid=(phi>-.04)&~solid
    # Masked pressure Poisson solve, air = zero pressure; solid = no flux.
    a,b,c,d,e,f=neighbors(solid)
    count=(~a).astype('f')+(~b)+(~c)+(~d)+(~e)+(~f)
    div=(np.gradient(u,D,axis=0)+np.gradient(v,D,axis=1)+np.gradient(w,D,axis=2))*(D*D/dt)
    p=np.zeros_like(phi)
    for it in range(36):
        ps=neighbors(p)
        nxt=(ps[0]*(~a)+ps[1]*(~b)+ps[2]*(~c)+ps[3]*(~d)+ps[4]*(~e)+ps[5]*(~f)-div)/np.maximum(count,1)
        p=np.where(liquid,.76*nxt+.24*p,0).astype('f')
    u-=dt*np.gradient(p,D,axis=0);v-=dt*np.gradient(p,D,axis=1);w-=dt*np.gradient(p,D,axis=2)
    boundaries(u,v,w)
    for vel in (u,v,w):np.clip(vel,-8,8,out=vel)
    phi=np.minimum(phi,Y-bed)
    fluid=phi[~solid]
    threshold=np.partition(fluid,len(fluid)-target)[len(fluid)-target]
    phi=np.minimum(phi-threshold,Y-bed)
def mesh(field):
    image=vtk.vtkImageData();image.SetDimensions(NX,NY,NZ);image.SetOrigin(X0,Y0,Z0);image.SetSpacing(D,D,D)
    image.GetPointData().SetScalars(numpy_to_vtk(np.ascontiguousarray(field.transpose(2,1,0)).ravel(),deep=True))
    cf=vtk.vtkFlyingEdges3D();cf.SetInputData(image);cf.SetValue(0,0);cf.ComputeNormalsOff();cf.Update()
    smooth=vtk.vtkWindowedSincPolyDataFilter();smooth.SetInputConnection(cf.GetOutputPort());smooth.SetNumberOfIterations(12);smooth.SetPassBand(.10);smooth.BoundarySmoothingOff();smooth.FeatureEdgeSmoothingOff();smooth.NormalizeCoordinatesOn();smooth.Update()
    poly=smooth.GetOutput();pts=vtk_to_numpy(poly.GetPoints().GetData()).copy()
    ids=vtk_to_numpy(poly.GetPolys().GetConnectivityArray()).reshape(-1,3).copy()
    return pts,ids
def bake(n):
    field=gaussian_filter(phi,.55)
    # Derive lower (board support) crossing from the FULL volumetric field.
    # The first liquid-to-air transition in each column is the physical
    # floor; higher crossings are the overturning body and detached droplets.
    inside=field>=0;cross=inside[:,:-1,:]&~inside[:,1:,:]
    first=np.argmax(cross,axis=1);valid=np.any(cross,axis=1)
    ii,kk=np.indices((NX,NZ));a=field[ii,first,kk];b=field[ii,np.minimum(first+1,NY-1),kk]
    low=Y0+D*(first+np.clip(a/np.maximum(a-b,1e-5),0,1))
    # Keep analytic floor as fallback only in open edges where no crossing.
    low=np.where(valid,low,floor[:,0,:])
    pts,ids=mesh(field)
    px,py,pz=pts.T
    lower=map_coordinates(low,[(px-X0)/D,(pz-Z0)/D],order=1,mode='nearest',prefilter=False)
    q=px-crest(pz)
    # Store ALL upper surface triangles that exceed the lower surface.
    # Include triangles crossing the junction; the live seawater floor
    # will occupy its own volume and intersect the shell naturally.
    delta=py-lower
    use=(np.max(delta[ids],axis=1)>.105)&(np.min(q[ids],axis=1)>-1.05)&(np.max(q[ids],axis=1)<5.9)&(np.min(pz[ids],axis=1)>Z0+.25)&(np.max(pz[ids],axis=1)<Z0+D*(NZ-1)-.25)
    sel=ids[use];unique,inv=np.unique(sel,return_inverse=True)
    packed=np.stack([q[unique],delta[unique],pz[unique]],axis=1)
    # Binary float32 units in metres, 16-bit indices where possible.
    assert len(unique)<65535
    out=Path('wave-assets')/f'shell-{n:02d}.bin'
    with out.open('wb') as f:
        f.write(struct.pack('<II',len(unique),inv.size));f.write(np.rint(packed*1000).astype('<i2').tobytes());f.write(inv.astype('<u2').tobytes())
    # Full mesh for offline QA; not required by game.
    if n in (0,4,8,12):
        with (Path('wave-assets')/f'volume-{n:02d}.bin').open('wb') as f:
            f.write(struct.pack('<II',len(pts),ids.size));f.write(np.rint(pts*100).astype('<i2').tobytes());f.write(ids.astype('<u4').tobytes())
    print(n,len(pts),len(ids),len(unique),len(sel),round(float(field[field>0].size)*D**3,1),flush=True)
if __name__=='__main__':
    for n in range(13):
        if n:
            for _ in range(4):step(.015625)
        bake(n)
    Path('wave-assets/volume.json').write_text(json.dumps({"version":1,"frames":13,"dt":.0625,"units":"millimetres","type":"3D level-set free surface","resolution":[NX,NY,NZ],"cell":D}))
