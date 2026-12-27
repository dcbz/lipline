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
double endtime = 7.0, dtout = .0625;
const double depth = 4.0, wallz = -6.0;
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
  double nx=group?(mode==1?.78:mode==2?.68:mode==3?.75:mode==4?.70:.70):(mode==4?.945:mode>=2?.92:.965);
  if(mode>=5)nx=group?(mode>=7?.62:.72):(mode==5?.92:mode>=7?.965:.96);
  if(mode>=9)nx=group?.62:.95;
  // The reflected group must run down the beach, not form a competing
  // shoreward-facing wall. Its incidence is much more normal to the
  // cross-shore wall; after reflection it retains +x and gains +z.
  if(mode>=10)nx=group?.28:.965;
  double nz=(mode>=5&&!group?1:-1)*sqrt(1-sq(nx));
  double tx=1.7,tz=-.2,tt=group?(mode==3?2.27:mode==4?2.35:2.15):(mode==4?3.1:mode>=2?2.85:2.65);
  if(mode>=5){tx=1.7;tz=1.0;tt=group?(mode>=7?2.05:2.35):(mode>=7?3.25:3.05);}
  double amp=group?(mode==2?1.22:mode==3?1.4:mode==4?1.27:1.55):(mode==2?2.38:mode==3?2.45:mode==4?2.65:2.55);
  if(mode>=5)amp=group?(mode>=7?1.75:1.47):(mode>=7?2.75:2.60);
  if(mode>=9)amp=group?1.65:2.75;
  if(mode>=10){amp=group?1.02:3.15;tt=group?2.45:3.65;tx=group?-2.5:1.7;}
  // Taper the incoming group across the crest: a compact peak and an
  // open shoulder, not a simultaneous long tube. The oblique reflection
  // retains its measured downline momentum.
  if(mode>=11){amp=group?1.00:3.35;tt=group?2.35:3.85;tx=group?-2.5:1.7;}
  for(int i=0;i<9;i++){
   double k=(group?.20:mode==4?.12:.16)+(group?.073:(mode==4?.034:mode>=2?.048:.056))*i;
   if(mode>=5)k=(group?.20:.16)+(group?.073:.050)*i;
   if(mode>=10)k=(group?.21:.145)+(group?.068:.045)*i;
   if(mode>=11)k=(group?.21:.125)+(group?.068:.041)*i;
   Mode m={k,sqrt(9.81*k*tanh(k*depth)),amp*wt[i]/sum,nx,nz,tt,tx,group?2*wallz-tz:tz,group?-4.5:-7.4,group?-4.8:2.0,group?(mode==4?7.0:mode>=2?6.0:4.6):(mode==4?10.5:mode>=2?9.0:6.0)};
   if(mode>=5){m.width=group?(mode>=7?6.8:5.3):(mode>=8?9.5:14.);m.cz=group?-4.8:(mode>=8?3.4:6.0);}
   if(mode>=9){m.width=group?8.5:25.5;m.cz=group?-4.8:11.5;}
   if(mode>=10){m.width=group?5.5:24.5;m.cx=group?-5.5:-7.4;m.cz=group?-4.8:11.5;}
   if(mode>=11){m.width=group?5.5:17.5;m.cz=group?-4.8:7.5;}
   modes[nm++]=m;
  }
 }
}
// Impermeable side wall at z=-6. Other edges are far from the focus;
// smooth velocity damping outside the interior avoids spurious return waves.
static double seabed(double x,double z){
 double span=mode==2?5.8:mode==3?5.2:mode==4?5.5:4.4;
 double tilt=mode==2?.09:mode==3?.30:mode==4?.12:.22;
 if(mode>=5){span=5.5;tilt=mode==5?-.12:mode>=8?-.34:mode>=7?-.43:-.30;}
 if(mode>=9){span=5.5;tilt=-.41;}
 if(mode>=10){span=4.8;tilt=-.40;}
 double shoal=mode>=9?1.20*exp(-sqr((z-24.)/3.8)):0;
 // Curved reef nose staggers the breaking front physically. The end
 // reef bulge shoals the remaining unbroken shoulder for a real ramp.
 double bend=mode>=11?-.85*tanh((z-7.)/5.):0.;
 if(mode>=11){span=5.0;tilt=-.43;shoal=2.0*exp(-sqr((z-24.)/4.2));}
 double q=clamp((x+tilt*z+span+shoal+bend)/span,0.,1.);
 double reef=((mode>=10?2.55:1.78)+(mode>=9?(mode>=10?.55:.48)*exp(-sqr((z-24.)/4.5)):mode>=7?.23*exp(-sqr((z-(mode>=8?10.:13.))/4.)):0.))*q*q*(3.-2.*q);
 return -depth+reef+.02;
}
u.n[embed]=dirichlet(0.);
u.t[embed]=neumann(0.);
u.r[embed]=neumann(0.);
int main(int argc,char**argv){
 if(argc>1)levelmax=atoi(argv[1]);if(argc>2)side_on=atoi(argv[2]);if(argc>3)mode=atoi(argv[3]);if(argc>4)endtime=atof(argv[4]);
 size(64.);origin(-24.,-depth,wallz);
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
  double d=max(max(0.,(fabs(x)-18.0)/7.),max(0.,(z-42.)/8.));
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
event frames(t=0; t+=.0625; t<=endtime){
 char name[64];int frame=(int)round(t/.0625);sprintf(name,"raw-%03d.bin",frame);FILE* fp=fopen(name,"wb");
 uint32_t dims[3]={97,45,151}; float meta[4]={-14.,-3.85,-5.85,.25};fwrite(dims,4,3,fp);fwrite(meta,4,4,fp);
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
