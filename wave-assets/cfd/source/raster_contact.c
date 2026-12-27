#include <stdint.h>
#include <math.h>
// Exact same barycentric raster math and epsilon as the reference exporter.
static int lb(const double* a,int n,double x){int lo=0,hi=n;while(lo<hi){int m=(lo+hi)/2;if(a[m]<x)lo=m+1;else hi=m;}return lo;}
void raster(const double* v,const int64_t* ix,int ntri,const double* xx,int nx,const double* zz,int nz,double* water,double* top,double* roof){
 for(int tri=0;tri<ntri;tri++){
  const double *a=v+3*ix[tri*3],*b=v+3*ix[tri*3+1],*c=v+3*ix[tri*3+2];
  const double abx=b[0]-a[0],aby=b[1]-a[1],abz=b[2]-a[2],acx=c[0]-a[0],acy=c[1]-a[1],acz=c[2]-a[2];
  const double den=abx*acz-abz*acx;if(fabs(den)<1e-10)continue;
  double minx=fmin(a[0],fmin(b[0],c[0])),maxx=fmax(a[0],fmax(b[0],c[0]));
  double minz=fmin(a[2],fmin(b[2],c[2])),maxz=fmax(a[2],fmax(b[2],c[2]));
  int i0=lb(xx,nx,minx-1e-8),i1=lb(xx,nx,maxx+1e-8),j0=lb(zz,nz,minz-1e-8),j1=lb(zz,nz,maxz+1e-8);
  for(int j=j0;j<j1;j++)for(int i=i0;i<i1;i++){
    double dx=xx[i]-a[0],dz=zz[j]-a[2],t=(dx*acz-dz*acx)/den,u=(abx*dz-abz*dx)/den;
    if(t< -1e-5||u< -1e-5||t+u>1+1e-5)continue;
    double y=a[1]+t*aby+u*acy;int k=j*nx+i;
    if(den<0){water[k]=fmin(water[k],y);top[k]=fmax(top[k],y);}else roof[k]=fmax(roof[k],y);
  }
 }
}
