/* Derived in part from Basilisk grid/tree-common.h adapt_wavelet.
   GPL-3.0; see COPYING.basilisk and https://basilisk.fr/.
   The adapted local-max-level callback and physical reef setup are LIPLINE changes. */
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
double endtime = 7.0, dtout = .0625, incidentAmpScale = 1.0, incidentBearingDeg = 15.2039, bankExtraSpan = 0.;
const double depth = 5.5, wallz = -6.0;
 // Three physical reef sections separated by deeper channels. Parameters
 // are only used to configure the tank, never the rendered or riding mesh.
 double channelDrop=.85, secondShoal=.85, farDelay=1.1, farWidth=30.;
 double channelZ=15.5, secondZ=25.5, endZ=35.;
 double channelWidth=3.8, toeSetback=1.15, bankWidth=4.6;
 double envelopeNotch=0., notchWidth=5.0, notchZ=34.;
 static double smoothstep(double x){x=clamp(x,0.,1.);return x*x*(3.-2.*x);}
 static double sectionDelay(double z){return farDelay*smoothstep((z-22.)/19.);}
 static double sectionDelayDerivative(double z){double a=clamp((z-22.)/19.,0.,1.);return farDelay*6.*a*(1.-a)/19.;}

typedef struct {double k,w,a,nx,nz,t,xf,zf,cx,cz,width;} Mode;
Mode modes[24]; int nm = 0;
static double sqr(double x){return x*x;}
// Curved directional wave packet: a smooth transverse group focus
// delay staggers the arrival of the physical swell along the reef.
// This is an initial-condition phase gradient, not a rendered lip.
static double focusDelay(Mode m,double x,double z){
  if(mode<15||(mode>=17&&mode<21)||m.nx<.4)return 0.;
  double cross=-m.nz*(x-m.cx)+m.nx*(z-m.cz);
  return (mode>=26?.45:mode>=25?1.5:mode>=22?1.7:mode>=21?2.35:mode>=16?3.4:1.95)*tanh(cross/(mode>=16?15.:13.)) + sectionDelay(z);
}
static double envelopeBase(Mode m,double x,double z){
  double localWidth=m.width+(farWidth-m.width)*smoothstep((z-22.)/14.);
  double across=(-m.nz*(x-m.cx)+m.nx*(z-m.cz))/localWidth;
  if(mode<12)return exp(-sqr(across));
  /* Localize each incident group in the direction of propagation too.
     The prior transverse-only envelope left an unrelated leading
     crest at the beach, creating a wall that met the peeling wave
     head-on. A finite initial wave packet travels into the empty flats. */
  bool side=m.nx<.4;
  double k0=side?.42:mode>=25?.23:mode>=23?.185:mode>=22?.17:.28,w0=sqrt(9.81*k0*tanh(k0*depth));
  double cg=w0/(2*k0)*(1+2*k0*depth/sinh(2*k0*depth));
  double along=m.nx*(x-m.xf)+m.nz*(z-m.zf)+cg*(m.t+focusDelay(m,x,z));
  if(mode>=13&&!side){
    // Keep energy in the main crest and its rear skirt while damping
    // the independent leading crest. The flat water ahead is not
    // filled with another incident group.
    if(mode>=25)return exp(-sqr(across)-sqr(max(0.,along-4.)/9.)-sqr(min(0.,along+4.)/15.));
    return exp(-sqr(across)-sqr(max(0.,along-(mode>=22?5.:3.5))/(mode>=22?12.:7.))-sqr(min(0.,along+5.)/(mode>=22?17.:13.)));
  }
  return exp(-sqr(across)-sqr(along/(side?6.3:9.5)));
}
static double envelope(Mode m,double x,double z){
  // Lower incident energy in the channel, retaining the same spectral
  // group and smooth directional arrival. Both eta and velocity use
  // this physical initial envelope; the solver determines breaking.
  return envelopeBase(m,x,z)*(1.-envelopeNotch*exp(-sqr((z-notchZ)/notchWidth)));
}
static double phase(Mode m,double x,double z){
  return m.k*(m.nx*(x-m.xf)+m.nz*(z-m.zf))+m.w*(m.t+focusDelay(m,x,z));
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
 double nx=m.nx,nz=m.nz;
 if(mode>=15&&(mode<17||mode>=21)&&m.nx>.4){
   double cross=-m.nz*(x-m.cx)+m.nx*(z-m.cz);
   double width=mode>=16?15.:13.,delay=mode>=26?.45:mode>=25?1.5:mode>=22?1.7:mode>=21?2.35:mode>=16?3.4:1.95;
   double d=delay/width/sq(cosh(cross/width))*m.w/m.k;
   nx=m.nx-m.nz*d;nz=m.nz+m.nx*d+sectionDelayDerivative(z)*m.w/m.k;
   double n=sqrt(sq(nx)+sq(nz));nx/=n;nz/=n;
 }
 v.x+=nx*hvel;v.z+=nz*hvel;v.y+=k*sinh(m.k*yy)*sin(p);}
 return v;
}
static void setup_modes(){
 double wt[9],sum=0;for(int i=0;i<9;i++){wt[i]=exp(-sqr((i-4.)/3.5));sum+=wt[i];}
 /* Wall runs offshore (parallel x). Side group approaches at negative z;
    the no-normal-flow wall will reflect its z component, not its x component.
    They are incident wave groups, not two auto-generated meshes. */
 for(int group=0;group<2;group++){
  if(group && (!side_on||mode>=17))continue;
  double nx=group?(mode==1?.78:mode==2?.68:mode==3?.75:mode==4?.70:.70):(mode==4?.945:mode>=2?.92:.965);
  if(mode>=5)nx=group?(mode>=7?.62:.72):(mode==5?.92:mode>=7?.965:.96);
  if(mode>=9)nx=group?.62:.95;
  // The reflected group must run down the beach, not form a competing
  // shoreward-facing wall. Its incidence is much more normal to the
  // cross-shore wall; after reflection it retains +x and gains +z.
  if(mode>=10)nx=group?.28:.965;
  if(mode>=12)nx=group?.10:.965;
  if(mode>=17)nx=mode>=19?.965:.82;
  double nz=(mode>=19?1:mode>=17?-1:(mode>=5&&!group?1:-1))*sqrt(1-sq(nx));
  if(mode>=26&&!group){double angle=incidentBearingDeg*3.141592653589793/180.;nx=cos(angle);nz=sin(angle);}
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
  if(mode>=12){amp=group?.78:3.35;tt=group?2.05:3.85;tx=group?-4.:1.7;if(group)tz=-3.5;}
  if(mode>=13){amp=group?.80:3.75;tt=group?2.05:3.65;}
  if(mode>=15){amp=group?.80:3.5;tt=group?2.05:3.7;}
  if(mode>=16){amp=group?1.0:3.25;tt=group?.90:3.7;tx=group?-6.5:1.7;}
  // One incident directional swell, no second synthetic packet. The
  // impermeable wall supplies the reflected component itself.
  if(mode>=17){amp=3.25;tt=2.8;tx=-.8;tz=-3.8;}
  if(mode>=19){amp=2.75;tt=3.45;tx=-1.;tz=2.;}
  if(mode>=21){amp=2.85;tt=3.5;tx=-1.;tz=2.;}
  // Nonbreaking longer swell: ak~0.35 offshore; the real reef creates
  // the steepness and depth-limited plunge rather than the initial state.
  if(mode>=22){amp=2.15;tt=3.2;tx=.0;tz=2.;}
  if(mode>=23){amp=2.45;tt=3.2;tx=.0;tz=2.;}
  // Chosen from actual 2-D fluid screen B: 3.625m open width,
  // 3.875m clear height and only .375m opposing trough rise.
  if(mode>=25){amp=3.2*incidentAmpScale;tt=3.2;tx=2.5;tz=2.;}
  for(int i=0;i<9;i++){
   double k=(group?.20:mode==4?.12:.16)+(group?.073:(mode==4?.034:mode>=2?.048:.056))*i;
   if(mode>=5)k=(group?.20:.16)+(group?.073:.050)*i;
   if(mode>=10)k=(group?.21:.145)+(group?.068:.045)*i;
   if(mode>=11)k=(group?.21:.125)+(group?.068:.041)*i;
   if(mode>=13)k=(group?.21:.13)+(group?.068:.043)*i;
   if(mode>=22)k=.075+.023*i;
   if(mode>=23)k=.085+.025*i;
   if(mode>=25)k=.23*(.5+.125*i);
   Mode m={k,sqrt(9.81*k*tanh(k*depth)),amp*wt[i]/sum,nx,nz,tt,tx,group?2*wallz-tz:tz,group?-4.5:-7.4,group?-4.8:2.0,group?(mode==4?7.0:mode>=2?6.0:4.6):(mode==4?10.5:mode>=2?9.0:6.0)};
   if(mode>=5){m.width=group?(mode>=7?6.8:5.3):(mode>=8?9.5:14.);m.cz=group?-4.8:(mode>=8?3.4:6.0);}
   if(mode>=9){m.width=group?8.5:25.5;m.cz=group?-4.8:11.5;}
   if(mode>=10){m.width=group?5.5:24.5;m.cx=group?-5.5:-7.4;m.cz=group?-4.8:11.5;}
   if(mode>=11){m.width=group?5.5:17.5;m.cz=group?-4.8:7.5;}
   if(mode>=12){m.width=group?6.0:17.5;m.cz=group?-3.:7.5;}
   if(mode>=15&&!group)m.width=18.5;
   if(mode>=16){m.width=group?6.8:22.;if(group)m.cx=-6.5;}
   if(mode>=17){m.width=16.;m.cx=-7.0;m.cz=2.5;}
   if(mode>=19){m.width=19.5;m.cx=-8.;m.cz=7.;}
   if(mode>=21){m.width=22.;m.cx=-8.;m.cz=8.;}
   if(mode>=22){m.width=20.;m.cx=-10.;m.cz=8.;}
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
 if(mode>=13){span=5.6-1.8*exp(-sqr((z-4.)/5.));tilt=-.43;shoal=2.6*exp(-sqr((z-19.)/3.5));}
 if(mode>=17){span=5.4;tilt=-.62;shoal=2.8*exp(-sqr((z-13.)/4.0));}
 if(mode>=19){span=6.6;tilt=-.37;shoal=2.8*exp(-sqr((z-20.)/4.0));}
 if(mode>=23){span=4.25;tilt=-.31;shoal=4.5*exp(-sqr((z-18.)/6.0));}
 if(mode>=25){span=4.0;tilt=-.23;shoal=4.8+1.0*exp(-sqr((z-22.)/4.5));bend=-.4*tanh((z-12.)/5.);}
  // Preserve the screened physical wavelength and stagger the reef,
  // rather than compressing the directional wave through a large phase
  // gradient. Farther downline remains deeper until the swell reaches it.
  if(mode>=26){span=4.0;tilt=-.39;shoal=5.4+1.1*exp(-sqr((z-17.)/5.0));bend=-.3*tanh((z-9.)/5.);}
 // Keep the screened reef toe fixed. A locally gentler submerged
 // bank lets the breaking crest overturn farther before lip impact.
 // The end shoulder and wall remain the original physical geometry.
 double toeSpan=span;
 if(mode>=26)span+=bankExtraSpan*exp(-sqr((z-18.5)/7.5));
 double channel=exp(-sqr((z-channelZ)/channelWidth));
 double second=exp(-sqr((z-secondZ)/bankWidth));
 double closeout=exp(-sqr((z-endZ)/4.2));
 // A deep shoulder/channel delays breaking; a second submerged bank
 // steepens the same shoreward swell before the terminal reef.
 double toeOffset=-toeSetback*channel+.95*second+1.3*closeout;
 double q=clamp((x+tilt*z+toeSpan+shoal+bend+toeOffset)/span,0.,1.);
 double reef=((mode>=25?3.8:mode>=23?4.15:mode>=19?3.35:mode>=10?2.55:1.78)+(mode>=13?.68*exp(-sqr((z-(mode>=23?18.:mode>=19?20.:mode>=17?13.:19.))/3.8)):mode>=9?(mode>=10?.55:.48)*exp(-sqr((z-24.)/4.5)):mode>=7?.23*exp(-sqr((z-(mode>=8?10.:13.))/4.)):0.))*q*q*(3.-2.*q);
 // A gently shoaling shore outside the playable break lets the
 // water wash ashore rather than reflect from a hard terminal wall.
 // Actual shallow reef knoll at the downline end section. A wave
 // shoals into this submerged bank and pitches from pressure and gravity;
 // no render-only ramp or board-specific force.
 if(mode==24){
   double knoll=3.85*exp(-sqr((x+3.4)/3.15)-sqr((z-22.0)/4.2));
   reef=.5*(reef+knoll+sqrt(sq(reef-knoll)+sq(.08)));
 }
 reef += (-channelDrop*channel+secondShoal*second+.85*closeout)*q*q*(3.-2.*q);
 // Flatten reef below the shoreward wet flats rather than grow above sea level.
 reef=min(reef,depth-.55);
 double beach=mode>=12?1.0*sq(clamp((x-5.5)/7.,0.,1.)):0.;
 return -depth+reef+beach+.02;
}
// Rigid coordinate rotation, not a distorted wave: the tank wall at
// local z=-6 is angled in beach coordinates. The incident packet reflects
// from its impermeable face, retaining shoreward/downline momentum.
// No second packet, no additional embedded-wall corners.
static const double wc=.7619393177594593,ws=.6476484200955404;
static double worldX(double x,double z){return -11.+wc*(x+11.)-ws*(z+6.);}
static double worldZ(double x,double z){return -6.+ws*(x+11.)+wc*(z+6.);}
static double tankX(double x,double z){return -11.+wc*(x+11.)+ws*(z+6.);}
static double tankZ(double x,double z){return -6.-ws*(x+11.)+wc*(z+6.);}
static double wallLine(double x){return -6.+.85*(x+11.);}
/* Local cap variation of Basilisk grid/tree-common.h adapt_wavelet,
   retains original adaptive 2:1 refinement/coarsening and conservation
   operations. The physical solver, input swell and reef are unchanged. */
trace
astats adapt_wavelet_local (scalar * slist,       // list of scalars
		      double * max,         // tolerance for each scalar
		      int maxlevel,         // maximum level of refinement
		      int minlevel = 1,     // minimum level of refinement
		      scalar * list = all)  // list of fields to update
{
  scalar * ilist = list;

  if (is_constant(cm)) {
    if (list == NULL || list == all)
      list = list_copy (all);
    boundary (list);
    restriction (slist);
  }
  else {
    if (list == NULL || list == all) {
      list = list_copy ({cm, fm});
      for (scalar s in all)
	list = list_add (list, s);
    }
    boundary (list);
    scalar * listr = list_concat (slist, {cm});
    restriction (listr);
    free (listr);
  }

  astats st = {0, 0};
  scalar * listc = NULL;
  for (scalar s in list)
    listc = list_add_depend (listc, s);

  // refinement
  if (minlevel < 1)
    minlevel = 1;
  tree->refined.n = 0;
  static const int refined = 1 << user, too_fine = 1 << (user + 1);
  foreach_cell() {
    if (is_active(cell)) {
      static const int too_coarse = 1 << (user + 2);
      if (is_leaf (cell)) {
	if (cell.flags & too_coarse) {
	  cell.flags &= ~too_coarse;
	  refine_cell (point, listc, refined, &tree->refined);
	  st.nf++;
	}
	continue;
      }
      else { // !is_leaf (cell)
	if (cell.flags & refined) {
	  // cell has already been refined, skip its children
	  cell.flags &= ~too_coarse;
	  continue;
	}
	// check whether the cell or any of its children is local
	bool local = is_local(cell);
	if (!local)
	  foreach_child()
	    if (is_local(cell)) {
	      local = true; break;
	    }
	if (local) {
          // Level 8 only near the playable incident/reflected wave and
          // air-water interface; the offshore tank remains level 7.
          double X=worldX(x,z), Z=worldZ(x,z);
          int localmax = maxlevel;
          // After the pitching section has run past z=24, track the
          // still-active shoulder with the fine mesh. Behind it, the
          // dissipating whitewater returns to the original tank level.
          // All fields continue evolving by the same equations.
          double shift=clamp((t-4.0)/2.1,0.,1.);
          if(X < -12.+6.*shift-Delta || X > 13.+Delta ||
             Z < 2.+18.*shift-Delta || Z > 33.+14.*shift+Delta ||
             y < -3.2+1.7*shift-Delta || y > 5.8-2.*shift+Delta)
            localmax = maxlevel-1;
          int i = 0;
	  static const int just_fine = 1 << (user + 3);
	  for (scalar s in slist) {
	    double emax = max[i++], sc[(1 << dimension)*s.block];
	    double * b = sc;
	    foreach_child()
	      foreach_blockf(s)
	        *b++ = s[];
	    s.prolongation (point, s);
	    b = sc;
	    foreach_child()
	      foreach_blockf(s) {
	        double e = fabs(*b - s[]);
		if (e > emax && level < localmax) {
		  cell.flags &= ~too_fine;
		  cell.flags |= too_coarse;
		}
		else if ((e <= emax/1.5 || level > localmax) &&
			 !(cell.flags & (too_coarse|just_fine))) {
		  if (level >= minlevel)
		    cell.flags |= too_fine;
		}
		else if (!(cell.flags & too_coarse)) {
		  cell.flags &= ~too_fine;
		  cell.flags |= just_fine;
		}
		s[] = *b++;
	      }
	  }
	  foreach_child() {
	    cell.flags &= ~just_fine;
	    if (!is_leaf(cell)) {
	      cell.flags &= ~too_coarse;
	      if (level >= localmax)
		cell.flags |= too_fine;
	    }
	    else if (!is_active(cell))
	      cell.flags &= ~too_coarse;
	  }
	}
      }
    }
    else // inactive cell
      continue;
  }
  mpi_boundary_refine (listc);

  // coarsening
  // the loop below is only necessary to ensure symmetry of 2:1 constraint
  for (int l = depth(); l >= 0; l--) {
    foreach_cell()
      if (!is_boundary(cell)) {
	if (level == l) {
	  if (!is_leaf(cell)) {
	    if (cell.flags & refined)
	      // cell was refined previously, unset the flag
	      cell.flags &= ~(refined|too_fine);
	    else if (cell.flags & too_fine) {
	      if (is_local(cell) && coarsen_cell (point, listc))
		st.nc++;
	      cell.flags &= ~too_fine; // do not coarsen parent
	    }
	  }
	  if (cell.flags & too_fine)
	    cell.flags &= ~too_fine;
	  else if (level > 0 && (aparent(0).flags & too_fine))
	    aparent(0).flags &= ~too_fine;
	  continue;
	}
	else if (is_leaf(cell))
	  continue;
      }
    mpi_boundary_coarsen (l, too_fine);
  }
  free (listc);

  mpi_all_reduce (st.nf, MPI_INT, MPI_SUM);
  mpi_all_reduce (st.nc, MPI_INT, MPI_SUM);
  if (st.nc || st.nf)
    mpi_boundary_update (list);

  if (list != ilist)
    free (list);

  return st;
}

static double solidLevel(double x,double y,double z){return y-seabed(worldX(x,z),worldZ(x,z));}
u.n[embed]=dirichlet(0.);
u.t[embed]=neumann(0.);
u.r[embed]=neumann(0.);
int main(int argc,char**argv){
 if(argc>1)levelmax=atoi(argv[1]);if(argc>2)side_on=atoi(argv[2]);if(argc>3)mode=atoi(argv[3]);if(argc>4)endtime=atof(argv[4]);if(argc>5)incidentAmpScale=atof(argv[5]);
 if(argc>6)incidentBearingDeg=atof(argv[6]);
 if(argc>7)bankExtraSpan=atof(argv[7]);
 if(argc>8)channelDrop=atof(argv[8]);if(argc>9)secondShoal=atof(argv[9]);if(argc>10)farDelay=atof(argv[10]);if(argc>11)farWidth=atof(argv[11]);
 fprintf(stderr,"sections channel %.3f second %.3f delay %.3f width %.3f\n",channelDrop,secondShoal,farDelay,farWidth);
 if(argc>12)channelZ=atof(argv[12]);if(argc>13)secondZ=atof(argv[13]);if(argc>14)endZ=atof(argv[14]);
 if(argc>15)channelWidth=atof(argv[15]);if(argc>16)toeSetback=atof(argv[16]);if(argc>17)bankWidth=atof(argv[17]);
 fprintf(stderr,"physical channel center %.2f width %.2f setback %.2f; second center %.2f width %.2f; end %.2f\n",channelZ,channelWidth,toeSetback,secondZ,bankWidth,endZ);
 if(argc>18)envelopeNotch=atof(argv[18]);if(argc>19)notchWidth=atof(argv[19]);if(argc>20)notchZ=atof(argv[20]);
 fprintf(stderr,"incident group notch %.3f width %.2f at z %.2f\n",envelopeNotch,notchWidth,notchZ);
 if(envelopeNotch<0||envelopeNotch>.65||notchWidth<2||bankExtraSpan<0.||bankExtraSpan>4.)return 2;
 fprintf(stderr,"physical bank extent %.3f\n",bankExtraSpan);
 if(incidentBearingDeg < -15 || incidentBearingDeg>30){fprintf(stderr,"bearing outside screened range\n");return 2;}
 if(incidentAmpScale<.90||incidentAmpScale>1.1){fprintf(stderr,"incident scale outside screened range\n");return 2;}
 fprintf(stderr,"physical offshore incident amplitude scale %.4f bearing %.3f degrees\n",incidentAmpScale,incidentBearingDeg);
 if(levelmax<=7)dtout=.125; size(72.);origin(-24.,-depth,wallz);
 rho1=1000.;rho2=1.2;mu1=1.e-3;mu2=1.8e-5;f.sigma=.072;
 G.y=-9.81;Z.y=0.;
 // Physical water and air. Pressure residual (m/s acceleration units).
 TOLERANCE=1.e-5;CFL=.4;DT=.025;
 init_grid(16);setup_modes();
 run();
}
event init(i=0){
 if (restore(file="restart")) { solid(cs,fs,solidLevel(x,y,z)); return 0; }
 event("properties");
 int refinementPass=0;
 do {
  solid(cs,fs,solidLevel(x,y,z));
  fraction(f,eta(worldX(x,z),worldZ(x,z))-y);
  foreach(){
   coord v=wavevelocity(worldX(x,z),y,worldZ(x,z));u.x[]=(wc*v.x+ws*v.z)*f[]*cs[];u.y[]=v.y*f[]*cs[];u.z[]=(-ws*v.x+wc*v.z)*f[]*cs[];
  }
 } while(adapt_wavelet_local({cs,f,u},{.015,.01,.13,.13,.13},levelmax,4).nf && ++refinementPass<10);
}
event adapt(i++){
 adapt_wavelet_local({cs,f,u},{.02,.014,.15,.15,.15},levelmax,4);
 solid(cs,fs,solidLevel(x,y,z));
}
event sponge(i++){
 // only the offshore, terminal and opposite-alongline outer strips;
 // the z=-6 rock wall is intentionally perfectly reflecting.
 foreach(){
  double X=worldX(x,z),Z=worldZ(x,z);
  double d=max(max(0.,(-X-24.)/7.),max(0.,(Z-49.)/8.));
  d=max(d,max(0.,(X-14.)/7.));
  d=max(d,max(max(0.,(x-40.)/7.),max(0.,(-x-19.)/5.)));
  double a=exp(-2.*d*d*dt);
  foreach_dimension() u.x[]*=a;
 }
}
event logfile(i+=10){
 double vol=0,peak=-99,ke=0,sideMom=0,sideVol=0;
 foreach(reduction(+:vol) reduction(max:peak) reduction(+:ke) reduction(+:sideMom) reduction(+:sideVol)){
  double X=worldX(x,z),Z=worldZ(x,z);
  vol+=f[]*dv()*cs[];if(f[]>.5 && y>peak && X>-9&&X<9&&Z<15&&Z>-5.5)peak=y;
  ke+=f[]*dv()*(sq(u.x[])+sq(u.y[])+sq(u.z[]));
  if(X>-9&&X<3&&z<-3.5){sideMom+=(ws*u.x[]+wc*u.z[])*f[]*dv();sideVol+=f[]*dv();}
 }
 fprintf(stderr,"i=%d t=%.5f cells=%ld volume=%.5g peak=%.3f KE=%.6g wall_vz=%.4f pressure=%d\n",i,t,grid->tn,vol,peak,ke/2.,sideMom/max(sideVol,.001),mgp.i);fflush(stderr);
}
event frames(t=0; t+=dtout; t<=endtime){
 char name[64];int frame=(int)round(t/dtout);sprintf(name,"raw-%03d.bin",frame);FILE* fp=fopen(name,"wb");
 uint32_t dims[3]={117,49,225}; float meta[4]={-14.,-3.85,-5.85,.25};fwrite(dims,4,3,fp);fwrite(meta,4,4,fp);
 uint8_t *volume=malloc(dims[0]*dims[1]*dims[2]);
 for(int k=0;k<dims[2];k++)for(int j=0;j<dims[1];j++)for(int i=0;i<dims[0];i++){
  double xx=meta[0]+i*meta[3],yy=meta[1]+j*meta[3],zz=meta[2]+k*meta[3];
  double X=tankX(xx,zz),Z=tankZ(xx,zz);
  double val=Z<wallz?0.:interpolate(f,X,yy,Z);uint8_t b=round(255*clamp(val,0.,1.));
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
  double X=tankX(xx,zz),Z=tankZ(xx,zz);
  double tx=Z<wallz?0.:interpolate(u.x,X,wetY,Z),tz=Z<wallz?0.:interpolate(u.z,X,wetY,Z);
  double ux=wc*tx-ws*tz,uz=ws*tx+wc*tz,uy=Z<wallz?0.:interpolate(u.y,X,wetY,Z),pressure=Z<wallz?0.:interpolate(p,X,wetY,Z);
  int16_t values[5]={round(1000*clamp(yy,-8.,8.)),round(1000*clamp(ux,-20.,20.)),round(1000*clamp(uy,-20.,20.)),round(1000*clamp(uz,-20.,20.)),round(clamp(pressure/10.,-32760.,32760.))};
  fwrite(values,2,5,fp);
 }
 fclose(fp);free(volume);
 if(frame%8==0){dump(file="restart.tmp");rename("restart.tmp","restart");}
}
event stop(t=endtime){return 1;}
