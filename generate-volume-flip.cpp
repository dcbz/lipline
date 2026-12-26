// Offline 3-D liquid bake: FLIP/PIC, staggered MAC grid, free-surface
// pressure projection, gravity, volumetric particle reconstruction.
// Original LIPLINE asset; no purchased or external meshes.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <vector>
#include <unordered_map>
using namespace std;
struct V{float x,y,z;V operator+(V b)const{return{x+b.x,y+b.y,z+b.z};} V operator-(V b)const{return{x-b.x,y-b.y,z-b.z};} V operator*(float a)const{return{x*a,y*a,z*a};}};
struct P{V p,v;};
constexpr float D=.22f, X0=-8.8f,Y0=-2.64f,Z0=-6.6f,DT=.0125f;
constexpr int NX=80,NY=45,NZ=84;
constexpr float G=9.81f;
inline float clamp(float x,float a=0,float b=1){return min(b,max(a,x));}
inline float sm(float a,float b,float x){float t=clamp((x-a)/(b-a));return t*t*(3-2*t);}
inline float ga(float d){return expf(-d*d);}
inline float sq(float x){return x*x;}
inline float lerp(float a,float b,float t){return a+(b-a)*t;}
float rnd(){static uint32_t s=23814723;s^=s<<13;s^=s>>17;s^=s<<5;return (s&0xffffff)/16777216.f;}
struct Grid {
 int nx,ny,nz; V shift; vector<float> a,w,old;
 Grid(int x,int y,int z,V sh):nx(x),ny(y),nz(z),shift(sh),a(x*y*z),w(x*y*z),old(x*y*z){}
 int id(int i,int j,int k)const{return (k*ny+j)*nx+i;}
 bool ok(int i,int j,int k)const{return i>=0&&i<nx&&j>=0&&j<ny&&k>=0&&k<nz;}
 float get(const vector<float>&v,int x,int y,int z)const{return v[id(max(0,min(nx-1,x)),max(0,min(ny-1,y)),max(0,min(nz-1,z)))];}
 V coord(V p)const{return{(p.x-X0)/D-shift.x,(p.y-Y0)/D-shift.y,(p.z-Z0)/D-shift.z};}
 void splat(V p,float val){V q=coord(p);int i=floorf(q.x),j=floorf(q.y),k=floorf(q.z);float x=q.x-i,y=q.y-j,z=q.z-k;
 for(int a0=0;a0<2;a0++)for(int b=0;b<2;b++)for(int c=0;c<2;c++)if(ok(i+a0,j+b,k+c)){
 float wt=(a0?x:1-x)*(b?y:1-y)*(c?z:1-z);int n=id(i+a0,j+b,k+c);a[n]+=val*wt;w[n]+=wt;}}
 float sample(V p,const vector<float>&data)const{V q=coord(p);int i=floorf(q.x),j=floorf(q.y),k=floorf(q.z);float x=q.x-i,y=q.y-j,z=q.z-k,s=0;
 for(int a0=0;a0<2;a0++)for(int b=0;b<2;b++)for(int c=0;c<2;c++)s+=get(data,i+a0,j+b,k+c)*(a0?x:1-x)*(b?y:1-y)*(c?z:1-z);return s;}
 void reset(){fill(a.begin(),a.end(),0);fill(w.begin(),w.end(),0);}
 void extrapolate(int steps){vector<float>b=a,v=w;for(int it=0;it<steps;it++){
 for(int k=0;k<nz;k++)for(int j=0;j<ny;j++)for(int i=0;i<nx;i++){int n=id(i,j,k);if(w[n]>.0001)continue;float s=0,c=0;
 for(auto d:array<array<int,3>,6>{{{{-1,0,0}},{{1,0,0}},{{0,-1,0}},{{0,1,0}},{{0,0,-1}},{{0,0,1}}}}){int l=i+d[0],m=j+d[1],o=k+d[2];if(ok(l,m,o)){int h=id(l,m,o);if(w[h]>.0001){s+=a[h];c++;}}}
 if(c){b[n]=s/c;v[n]=1;}}a.swap(b);w.swap(v);b=a;v=w;}}
 void norm(){for(size_t n=0;n<a.size();n++)if(w[n]>.0001)a[n]/=w[n];extrapolate(3);}
};
Grid U(NX+1,NY,NZ,{0,.5,.5}),W(NX,NY+1,NZ,{.5,0,.5}), T(NX,NY,NZ+1,{.5,.5,0});
vector<P> particles;vector<uint8_t> liquid(NX*NY*NZ),solid(NX*NY*NZ);
vector<float> pressure(NX*NY*NZ),divg(NX*NY*NZ);
int cell(int i,int j,int k){return (k*NY+j)*NX+i;}
bool inside(int i,int j,int k){return i>=0&&i<NX&&j>=0&&j<NY&&k>=0&&k<NZ;}
bool isSolid(int i,int j,int k){return !inside(i,j,k)||solid[cell(i,j,k)];}
bool isLiquid(int i,int j,int k){return inside(i,j,k)&&liquid[cell(i,j,k)]&&!solid[cell(i,j,k)];}
float bed(float x,float z){return -2.32f+1.43f*sm(-5,7,x)+.12f*ga((z-5)/3);}
float crest(float z){return -1.75f-.29f*z+.31f*ga((z-1.3f)/2.6f);}
float waveH(float z){return 2.35f+.73f*ga((z-1.0f)/3.8f)+.12f*sinf(z*.94f);}
float waveFloor(float q,float z){
 float h=waveH(z); float rear=ga((q+.1)/3.25f),face=1-sm(.05,2.15,q);
 float ramp=1.56f*ga((q-5.05f)/1.16f)*ga((z-3.9f)/2.4f);
 return .14f+h*rear*face+ramp+.08f*sinf(q*1.8f+z*.66f);
}
bool initial(V p){
 float q=p.x-crest(p.z),h=waveH(p.z),f=waveFloor(q,p.z);
 if(p.y<f)return true;
 // A volumetric, rounded C-section liquid sheet. Its size and plunge
 // change down the crest, so it ends in an open peeling shoulder.
 // This is the INITIAL liquid volume; subsequent motion is solved.
 float opening=sm(-5,-2.4,p.z)*(1-sm(6.0,10.0,p.z));
 float travel=sm(-4,4,p.z);
 if(opening<.015)return false;
 float cx=1.68f,cy=.75f+h*.43f,rx=2.03f,ry=h*.69f;
 // angle starts on the steep back face, arcs overhead, falls toward flats.
 float ux=(q-cx)/rx,uy=(p.y-cy)/ry,ang=atan2f(uy,ux);
 float end=-.59f+.67f*travel,begin=2.67f;
 if(ang<end||ang>begin)return false;
 float radial=sqrtf(ux*ux+uy*uy);
 float thick=(.26f+.24f*sm(end,end+.8f,ang))*(.38f+.62f*opening);
 float dist=fabsf(radial-1)*min(rx,ry);
 return dist<thick && p.y>bed(p.x,p.z);
}
void init(){
 for(int k=0;k<NZ;k++)for(int j=0;j<NY;j++)for(int i=0;i<NX;i++){
 V c={X0+(i+.5f)*D,Y0+(j+.5f)*D,Z0+(k+.5f)*D};int n=cell(i,j,k);
 solid[n]=c.y<bed(c.x,c.z);if(solid[n])continue;
 for(int a=0;a<2;a++)for(int b=0;b<2;b++)for(int d=0;d<2;d++){
 V p={X0+(i+(a+.18f+.64f*rnd())*.5f)*D,Y0+(j+(b+.18f+.64f*rnd())*.5f)*D,Z0+(k+(d+.18f+.64f*rnd())*.5f)*D};
 if(p.y<bed(p.x,p.z)+.04f||!initial(p))continue;
 float q=p.x-crest(p.z),h=waveH(p.z),jet=sm(.5,h+.35f,p.y)*sm(-2,0,q);
 float reflected=ga((q-5.4f)/1.6f)*ga((p.z-4)/3.0f);
 float surge=ga((q+.8f)/3.5f);
 V v={.35f+1.7f*surge+2.3f*jet-1.7f*reflected, .30f*surge-2.1f*jet*sm(1.4,3.5,q),.16f+.52f*jet};
 particles.push_back({p,v});
 }}
 cerr<<"particles "<<particles.size()<<" cells "<<NX*NY*NZ<<"\n";
}
void boundaries(){
 for(int k=0;k<NZ;k++)for(int j=0;j<NY;j++)for(int i=0;i<=NX;i++)if(isSolid(i-1,j,k)||isSolid(i,j,k))U.a[U.id(i,j,k)]=0;
 for(int k=0;k<NZ;k++)for(int j=0;j<=NY;j++)for(int i=0;i<NX;i++)if(isSolid(i,j-1,k)||isSolid(i,j,k))W.a[W.id(i,j,k)]=0;
 for(int k=0;k<=NZ;k++)for(int j=0;j<NY;j++)for(int i=0;i<NX;i++)if(isSolid(i,j,k-1)||isSolid(i,j,k))T.a[T.id(i,j,k)]=0;
}
void solve(){
 U.reset();W.reset();T.reset();fill(liquid.begin(),liquid.end(),0);
 for(auto &p:particles){U.splat(p.p,p.v.x);W.splat(p.p,p.v.y);T.splat(p.p,p.v.z);int i=(p.p.x-X0)/D,j=(p.p.y-Y0)/D,k=(p.p.z-Z0)/D;if(inside(i,j,k))liquid[cell(i,j,k)]=1;}
 U.norm();W.norm();T.norm();boundaries();U.old=U.a;W.old=W.a;T.old=T.a;
 for(size_t i=0;i<W.a.size();i++)if(W.w[i]>.0001)W.a[i]-=G*DT;
 boundaries();fill(pressure.begin(),pressure.end(),0);
 for(int k=0;k<NZ;k++)for(int j=0;j<NY;j++)for(int i=0;i<NX;i++){int n=cell(i,j,k);if(!isLiquid(i,j,k))continue;
 divg[n]=(U.a[U.id(i+1,j,k)]-U.a[U.id(i,j,k)]+W.a[W.id(i,j+1,k)]-W.a[W.id(i,j,k)]+T.a[T.id(i,j,k+1)]-T.a[T.id(i,j,k)])*D/DT;}
 // Red-black Gauss-Seidel; free-surface air is zero gauge pressure.
 const array<array<int,3>,6> dir={{{-1,0,0},{1,0,0},{0,-1,0},{0,1,0},{0,0,-1},{0,0,1}}};
 for(int it=0;it<28;it++)for(int color=0;color<2;color++)for(int k=0;k<NZ;k++)for(int j=0;j<NY;j++)for(int i=(color+j+k)&1;i<NX;i+=2){
 if(!isLiquid(i,j,k))continue;float sum=0;int count=0,n=cell(i,j,k);for(auto d:dir){int a=i+d[0],b=j+d[1],c=k+d[2];if(isSolid(a,b,c))continue;count++;if(isLiquid(a,b,c))sum+=pressure[cell(a,b,c)];}
 if(count)pressure[n]=(sum-divg[n])/count;}
 auto pval=[](int i,int j,int k){return isLiquid(i,j,k)?pressure[cell(i,j,k)]:0.f;};
 for(int k=0;k<NZ;k++)for(int j=0;j<NY;j++)for(int i=1;i<NX;i++)if(!isSolid(i-1,j,k)&&!isSolid(i,j,k)&&(isLiquid(i-1,j,k)||isLiquid(i,j,k)))U.a[U.id(i,j,k)]-=DT/D*(pval(i,j,k)-pval(i-1,j,k));
 for(int k=0;k<NZ;k++)for(int j=1;j<NY;j++)for(int i=0;i<NX;i++)if(!isSolid(i,j-1,k)&&!isSolid(i,j,k)&&(isLiquid(i,j-1,k)||isLiquid(i,j,k)))W.a[W.id(i,j,k)]-=DT/D*(pval(i,j,k)-pval(i,j-1,k));
 for(int k=1;k<NZ;k++)for(int j=0;j<NY;j++)for(int i=0;i<NX;i++)if(!isSolid(i,j,k-1)&&!isSolid(i,j,k)&&(isLiquid(i,j,k-1)||isLiquid(i,j,k)))T.a[T.id(i,j,k)]-=DT/D*(pval(i,j,k)-pval(i,j,k-1));
 boundaries();
 auto vel=[](V p,bool old){return V{U.sample(p,old?U.old:U.a),W.sample(p,old?W.old:W.a),T.sample(p,old?T.old:T.a)};};
 for(auto &p:particles){
 V now=vel(p.p,false),prev=vel(p.p,true),flip=p.v+now-prev;
 p.v=flip*.90f+now*.10f;float mag=sqrtf(sq(p.v.x)+sq(p.v.y)+sq(p.v.z));if(mag>10)p.v=p.v*(10/mag);
 V mid=p.p+now*(DT*.5f);p.p=p.p+vel(mid,false)*DT;
 p.p.x=clamp(p.p.x,X0+.08f,X0+NX*D-.08f);p.p.z=clamp(p.p.z,Z0+.08f,Z0+NZ*D-.08f);p.p.y=clamp(p.p.y,bed(p.p.x,p.p.z)+.07f,Y0+NY*D-.08f);
 if(p.p.y<bed(p.p.x,p.p.z)+.08f)p.v.y=max(0.f,p.v.y);
 }
}
// Reconstruct liquid as an implicit surface from the particle volume, not
// a single-valued heightfield. March tetrahedra with edge vertex reuse.
struct Mesh{vector<V> p;vector<uint32_t> ix;unordered_map<uint64_t,uint32_t> edge;};
void bake(int frame){
 Grid den(NX+1,NY+1,NZ+1,{0,0,0});for(auto &p:particles)den.splat(p.p,1);
 // Gentle spatial filter keeps the sheet coherent but retains holes and drops.
 vector<float> b=den.a;for(int k=1;k<NZ;k++)for(int j=1;j<NY;j++)for(int i=1;i<NX;i++){int n=den.id(i,j,k);b[n]=.60f*den.a[n]+.0666667f*(den.a[den.id(i-1,j,k)]+den.a[den.id(i+1,j,k)]+den.a[den.id(i,j-1,k)]+den.a[den.id(i,j+1,k)]+den.a[den.id(i,j,k-1)]+den.a[den.id(i,j,k+1)]);}den.a.swap(b);
 Mesh m;const float iso=2.65f;
 const int tet[6][4]={{0,5,1,6},{0,1,2,6},{0,2,3,6},{0,3,7,6},{0,7,4,6},{0,4,5,6}};
 const int off[8][3]={{0,0,0},{1,0,0},{1,1,0},{0,1,0},{0,0,1},{1,0,1},{1,1,1},{0,1,1}};
 auto vert=[&](int a,int b,V pa,V pb,float sa,float sb){uint64_t key=(uint64_t(min(a,b))<<32)|uint32_t(max(a,b));auto it=m.edge.find(key);if(it!=m.edge.end())return it->second;float u=clamp((iso-sa)/(sb-sa));uint32_t n=m.p.size();m.p.push_back(pa+(pb-pa)*u);m.edge[key]=n;return n;};
 for(int k=0;k<NZ;k++)for(int j=0;j<NY;j++)for(int i=0;i<NX;i++){
 int ids[8];V pos[8];float s[8];int insideCount=0;
 for(int a=0;a<8;a++){int x=i+off[a][0],y=j+off[a][1],z=k+off[a][2];ids[a]=den.id(x,y,z);pos[a]={X0+x*D,Y0+y*D,Z0+z*D};s[a]=den.a[ids[a]];insideCount+=s[a]>iso;}
 if(insideCount==0||insideCount==8)continue;
 for(auto &t:tet){int in[4],out[4],ni=0,no=0;for(int a:t){if(s[a]>iso)in[ni++]=a;else out[no++]=a;}if(!ni||!no)continue;
 auto edge=[&](int a,int b){return vert(ids[a],ids[b],pos[a],pos[b],s[a],s[b]);};
 auto tri=[&](uint32_t a,uint32_t b,uint32_t c,V normal){V v=m.p[b]-m.p[a],w=m.p[c]-m.p[a];V n={v.y*w.z-v.z*w.y,v.z*w.x-v.x*w.z,v.x*w.y-v.y*w.x};if(n.x*normal.x+n.y*normal.y+n.z*normal.z<0)swap(b,c);m.ix.insert(m.ix.end(),{a,b,c});};
 V nin={0,0,0},nout={0,0,0};for(int a=0;a<ni;a++)nin=nin+pos[in[a]]*(1.f/ni);for(int a=0;a<no;a++)nout=nout+pos[out[a]]*(1.f/no);V n=nout-nin;
 if(ni==1)tri(edge(in[0],out[0]),edge(in[0],out[1]),edge(in[0],out[2]),n);
 else if(ni==3)tri(edge(out[0],in[0]),edge(out[0],in[1]),edge(out[0],in[2]),n);
 else{auto a=edge(in[0],out[0]),b=edge(in[0],out[1]),c=edge(in[1],out[0]),d=edge(in[1],out[1]);tri(a,b,c,n);tri(c,b,d,n);}
 }}
 char name[100];snprintf(name,sizeof(name),"wave-assets/volume-%02d.bin",frame);ofstream f(name,ios::binary);uint32_t vc=m.p.size(),ic=m.ix.size();f.write((char*)&vc,4);f.write((char*)&ic,4);
 // World metres encoded in centimetres; compact enough for web use.
 for(V a:m.p){int16_t q[3]={(int16_t)lround(a.x*100),(int16_t)lround(a.y*100),(int16_t)lround(a.z*100)};f.write((char*)q,6);}f.write((char*)m.ix.data(),ic*4);
 cerr<<"frame "<<frame<<" verts "<<vc<<" tris "<<ic/3<<"\n";
}
int main(int argc,char**argv){int frames=argc>1?atoi(argv[1]):13;init();bake(0);for(int f=1;f<frames;f++){for(int i=0;i<5;i++)solve();bake(f);}return 0;}
