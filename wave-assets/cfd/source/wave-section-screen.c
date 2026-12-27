/* Two-dimensional physical cross-section calibration for LIPLINE.
   Same two-phase PLIC solver as the 3-D wave tank. Screen only genuine
   breaking tubes over a reef before committing to a 3-D run. */
#include "grid/quadtree.h"
#include "embed.h"
#include "navier-stokes/centered.h"
#include "two-phase.h"
#include "navier-stokes/conserving.h"
#include "reduced.h"
#include "tension.h"
#include <stdint.h>
double depth=5.5,amp=2.8,k0=.23,reef=3.8,span=4.0,focus=3.2,offset=2.5,endtime=6.0;
int levelmax=9;
double k[9],w[9],ampl[9],cg;
static double sqr(double a){return a*a;}
static double envelope(double x) {
 double along=x-offset+cg*focus;
 return exp(-sqr(max(0.,along-4.)/9.)-sqr(min(0.,along+4.)/15.));
}
static double eta(double x) {double e=0;for(int i=0;i<9;i++)e+=ampl[i]*envelope(x)*cos(k[i]*(x-offset)+w[i]*focus);return e+.09*e*e;}
static coord velocity0(double x,double y) {
 double h=eta(x),yy=clamp((y+depth)/max(.6,depth+h),0.,1.)*depth;
 coord v={0,0};for(int i=0;i<9;i++){double p=k[i]*(x-offset)+w[i]*focus,g=ampl[i]*envelope(x)*9.81*k[i]/w[i]/cosh(k[i]*depth);
 v.x+=g*cosh(k[i]*yy)*cos(p);v.y+=g*sinh(k[i]*yy)*sin(p);}return v;
}
static double bedDepth(double x) {
 double q=clamp((x+span+2.5)/span,0.,1.);
 return -depth+reef*q*q*(3.-2.*q)+.8*sq(clamp((x-7.)/6.,0.,1.))+.02;
}
u.n[embed]=dirichlet(0.);
u.t[embed]=neumann(0.);
int main(int argc,char**argv){
 if(argc>1)amp=atof(argv[1]);if(argc>2)k0=atof(argv[2]);if(argc>3)reef=atof(argv[3]);if(argc>4)span=atof(argv[4]);if(argc>5)levelmax=atoi(argv[5]);if(argc>6)depth=atof(argv[6]);
 size(64.);origin(-26.,-depth);rho1=1000;rho2=1.2;mu1=1.e-3;mu2=1.8e-5;f.sigma=.072;G.y=-9.81;Z.y=0.;TOLERANCE=1.e-5;CFL=.4;DT=.025;
 double norm=0;for(int i=0;i<9;i++)norm+=exp(-sqr((i-4.)/3.5));for(int i=0;i<9;i++){k[i]=k0*(.50+.125*i);w[i]=sqrt(9.81*k[i]*tanh(k[i]*depth));ampl[i]=amp*exp(-sqr((i-4.)/3.5))/norm;}
 double ww=sqrt(9.81*k0*tanh(k0*depth));cg=ww/(2*k0)*(1+2*k0*depth/sinh(2*k0*depth));init_grid(64);run();
}
event init(i=0){
 event("properties");int n=0;do{
 solid(cs,fs,y-bedDepth(x));fraction(f,eta(x)-y);foreach(){coord v=velocity0(x,y);u.x[]=v.x*f[]*cs[];u.y[]=v.y*f[]*cs[];}
 }while(adapt_wavelet({cs,f,u},{.01,.01,.08,.08},levelmax,5).nf&&++n<12);
}
event adapt(i++){adapt_wavelet({cs,f,u},{.015,.012,.10,.10},levelmax,5);solid(cs,fs,y-bedDepth(x));}
event sponge(i++){foreach(){double d=max(0.,(-x-21.)/5.);d=max(d,max(0.,(x-12.)/8.));double a=exp(-2*d*d*dt);foreach_dimension()u.x[]*=a;}}
event frames(t=0;t+=.0625;t<=endtime){char name[64];sprintf(name,"section-%03d.bin",(int)round(t/.0625));FILE*fp=fopen(name,"wb");uint32_t dims[2]={241,105};float meta[3]={-17.,-5.5,.125};fwrite(dims,4,2,fp);fwrite(meta,4,3,fp);
for(int j=0;j<dims[1];j++)for(int i=0;i<dims[0];i++){double xx=meta[0]+i*meta[2],yy=meta[1]+j*meta[2];uint8_t b=round(255*clamp(interpolate(f,xx,yy),0.,1.));fwrite(&b,1,1,fp);}fclose(fp);fprintf(stderr,"%.4f %d\n",t,grid->tn);}
event stop(t=endtime){return 1;}
