/* LIPLINE numerical wave tank using Basilisk's published two-phase
   momentum-conserving Navier-Stokes and PLIC-VOF solver. SI units.
   Original test geometry. No shaped barrel or reflected wave at t=0. */
#include "grid/octree.h"
#include "embed.h"
#include "navier-stokes/centered.h"
#include "two-phase.h"
#include "navier-stokes/conserving.h"
#include "reduced.h"
#include "tension.h"
#include <stdint.h>

int levelmax = 7, side_on = 1, mode = 0;
double endtime = 3.5, dtout = .125;
const double depth = 3.25, wallz = -6.0;
typedef struct {double k,w,a,nx,nz,t,xf,zf,cx,cz,width;} Mode;
Mode modes[24]; int nm = 0;
static double sqr(double x){return x*x;}
static double envelope(Mode m,double x,double z){
  return exp(-sqr((-m.nz*(x-m.cx)+m.nx*(z-m.cz))/m.width));
}
static double phase(Mode m,double x,double z){
  return m.k*(m.nx*(x-m.xf)+m.nz*(z-m.zf))+m.w*m.t;
}
static double eta(double x,double z){
 double e=0;for(int i=0;i<nm;i++){Mode m=modes[i];e+=m.a*envelope(m,x,z)*cos(phase(m,x,z));}return e;
}
static coord wavevelocity(double x,double y,double z){
 double h=eta(x,z);
 double yy=clamp((y+depth)/max(.6,depth+h),0.,1.)*depth;
 coord v={0.,0.,0.};
 for(int i=0;i<nm;i++){Mode m=modes[i];double p=phase(m,x,z);
 double k=m.a*envelope(m,x,z)*9.81*m.k/m.w/cosh(m.k*depth);
 double hvel=k*cosh(m.k*yy)*cos(p);
 v.x+=m.nx*hvel;v.z+=m.nz*hvel;v.y+=k*sinh(m.k*yy)*sin(p);}
 return v;
}
static void setup_modes(){
 double wt[9],sum=0;for(int i=0;i<9;i++){wt[i]=exp(-sqr((i-4.)/3.5));sum+=wt[i];}
 /* Wall runs offshore (parallel x). Side group approaches at negative z;
    the no-normal-flow wall will reflect its z component, not its x component.
    They are incident wave groups, not two auto-generated meshes. */
 for(int group=0;group<2;group++){
  if(group && !side_on)continue;
  double nx=group?(mode==1?.78:.70):.965;
  double nz=-sqrt(1-sq(nx));
  double tx=1.7,tz=-.2,tt=group?2.15:2.65;
  double amp=group?1.55:2.55;
  for(int i=0;i<9;i++){
   double k=(group?.20:.16)+(group?.073:.056)*i;
   Mode m={k,sqrt(9.81*k*tanh(k*depth)),amp*wt[i]/sum,nx,nz,tt,tx,group?2*wallz-tz:tz,group?-4.5:-7.4,group?-4.8:2.0,group?4.6:6.0};
   modes[nm++]=m;
  }
 }
}
// Impermeable side wall at z=-6. Other edges are far from the focus;
// smooth velocity damping outside the interior avoids spurious return waves.
static double seabed(double x,double z){
 double q=clamp((x+.22*z+4.4)/4.4,0.,1.);
 double reef=1.78*q*q*(3.-2.*q);
 return -depth+reef+.02;
}
u.n[embed]=dirichlet(0.);
u.t[embed]=neumann(0.);
u.r[embed]=neumann(0.);
int main(int argc,char**argv){
 if(argc>1)levelmax=atoi(argv[1]);if(argc>2)side_on=atoi(argv[2]);if(argc>3)mode=atoi(argv[3]);if(argc>4)endtime=atof(argv[4]);
 size(24.);origin(-12.,-depth,wallz);
 rho1=1000.;rho2=1.2;mu1=1.e-3;mu2=1.8e-5;f.sigma=.072;
 G.y=-9.81;Z.y=0.;
 // Physical water and air. Pressure residual (m/s acceleration units).
 TOLERANCE=1.e-5;CFL=.4;DT=.025;
 init_grid(16);setup_modes();
 run();
}
event init(i=0){
 if (restore(file="restart")) { solid(cs,fs,y-seabed(x,z)); return 0; }
 event("properties");
 int refinementPass=0;
 do {
  solid(cs,fs,y-seabed(x,z));
  fraction(f,eta(x,z)-y);
  foreach(){
   coord v=wavevelocity(x,y,z);u.x[]=v.x*f[]*cs[];u.y[]=v.y*f[]*cs[];u.z[]=v.z*f[]*cs[];
  }
 } while(adapt_wavelet({cs,f,u},{.015,.01,.13,.13,.13},levelmax,4).nf && ++refinementPass<10);
}
event adapt(i++){
 adapt_wavelet({cs,f,u},{.02,.014,.15,.15,.15},levelmax,4);
 solid(cs,fs,y-seabed(x,z));
}
event sponge(i++){
 // only the offshore, terminal and opposite-alongline outer strips;
 // the z=-6 rock wall is intentionally perfectly reflecting.
 foreach(){
  double d=max(max(0.,(fabs(x)-9.0)/3.),max(0.,(z-14.)/4.));
  double a=exp(-2.*d*d*dt);
  foreach_dimension() u.x[]*=a;
 }
}
event logfile(i+=10){
 double vol=0,peak=-99,ke=0,sideMom=0,sideVol=0;
 foreach(reduction(+:vol) reduction(max:peak) reduction(+:ke) reduction(+:sideMom) reduction(+:sideVol)){
  vol+=f[]*dv()*cs[];if(f[]>.5 && y>peak && x>-9&&x<9&&z<10&&z>-5.5)peak=y;
  ke+=f[]*dv()*(sq(u.x[])+sq(u.y[])+sq(u.z[]));
  if(x>-7&&x<3&&z<-2.5){sideMom+=u.z[]*f[]*dv();sideVol+=f[]*dv();}
 }
 fprintf(stderr,"i=%d t=%.5f cells=%ld volume=%.5g peak=%.3f KE=%.6g wall_vz=%.4f pressure=%d\n",i,t,grid->tn,vol,peak,ke/2.,sideMom/max(sideVol,.001),mgp.i);fflush(stderr);
}
event frames(t=0; t+=.03125; t<=endtime){
 char name[64];int frame=(int)round(t/.03125);sprintf(name,"raw-%03d.bin",frame);FILE* fp=fopen(name,"wb");
 uint32_t dims[3]={113,48,97}; float meta[4]={-10.5,-3.1,-5.85,.1875};fwrite(dims,4,3,fp);fwrite(meta,4,4,fp);
 uint8_t *volume=malloc(dims[0]*dims[1]*dims[2]);
 for(int k=0;k<dims[2];k++)for(int j=0;j<dims[1];j++)for(int i=0;i<dims[0];i++){
  double xx=meta[0]+i*meta[3],yy=meta[1]+j*meta[3],zz=meta[2]+k*meta[3];
  double val=interpolate(f,xx,yy,zz);uint8_t b=round(255*clamp(val,0.,1.));
  volume[(k*dims[1]+j)*dims[0]+i]=b;
 }
 fwrite(volume,1,dims[0]*dims[1]*dims[2],fp);fclose(fp);
 sprintf(name,"velocity-%03d.bin",frame);fp=fopen(name,"wb");uint32_t d2[2]={dims[0],dims[2]};float m2[3]={meta[0],meta[2],meta[3]};fwrite(d2,4,2,fp);fwrite(m2,4,3,fp);
 for(int k=0;k<dims[2];k++)for(int i=0;i<dims[0];i++){
  double xx=meta[0]+i*meta[3],zz=meta[2]+k*meta[3];int j0=0;
  while(j0<dims[1]-1&&meta[1]+j0*meta[3]<seabed(xx,zz)+.15)j0++;
  bool entered=false;double yy=seabed(xx,zz)+.20,prev=0.;
  for(int j=j0;j<dims[1];j++){
   double a=volume[(k*dims[1]+j)*dims[0]+i]/255.;
   if(a>=.5)entered=true;
   if(entered&&a<.5){yy=meta[1]+(j-1+clamp((prev-.5)/max(.0001,prev-a),0.,1.))*meta[3];break;}prev=a;
  }
  double wetY=max(seabed(xx,zz)+.10,yy-.22);
  double ux=interpolate(u.x,xx,wetY,zz),uy=interpolate(u.y,xx,wetY,zz),uz=interpolate(u.z,xx,wetY,zz),pressure=interpolate(p,xx,wetY,zz);
  int16_t values[5]={round(1000*clamp(yy,-8.,8.)),round(1000*clamp(ux,-20.,20.)),round(1000*clamp(uy,-20.,20.)),round(1000*clamp(uz,-20.,20.)),round(clamp(pressure/10.,-32760.,32760.))};
  fwrite(values,2,5,fp);
 }
 fclose(fp);free(volume);
 if(frame%8==0){dump(file="restart.tmp");rename("restart.tmp","restart");}
}
event stop(t=endtime){return 1;}
