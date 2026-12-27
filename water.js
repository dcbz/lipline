// A plunging wave cross-section built as a connected rounded spline.
// The crest turns over, its underside rejoins the physical riding face,
// and everything outside the crest band is the actual solved heightfield.
// A local breaking closure, evaluated along the advancing, measured crest.
// Keep the solved face unchanged; only the sub-grid overturning lip is filtered.
function plungeControls(sea,z,time){
  const clamp=Surf.clamp,ss=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
  const l=sea.lip(z),cx=l.x,h=l.h;
  const wedge=l.wedge,reach=l.reach;
  const strength=ss(.17,.64,l.b)*ss(.65,1.35,h);
  const bank=Math.max(ss(-17.0,-9.7,cx),wedge*.84,l.closeout*.88);
  // Collapse the projecting lip as its own aerated roller grows.
  const broken=sea.terminalFoam(cx+2.4,z);
  const end=(1-ss(8.3,13.2,cx))*(1-l.endFoam*.82)*(1-broken*.96);
  const alpha0=strength*bank*end*ss(1.30,2.45,reach);
  const plunge=ss(-8.5,-.6,cx)*(1-ss(8.8,13,cx));
  const collapse=Math.max(ss(-6.3,-.8,cx),l.closeout*.95);
  const targetR=clamp(Math.max(reach*1.12+.43*plunge,3.98+.40*strength+.26*wedge),2.85,5.42);
  const crown=1.59+.47*wedge+.18*l.closeout+.10*Math.sin(z*.43-time*.78);
  const available=h+crown*.56-(sea.height(cx+targetR,z)-sea.launchRamp(cx+targetR,z,cx).side);
  // The hollow stage holds its crown overhead. Do not spend the
  // collapse drop budget while the reflected peak is opening; a
  // plunging lip drops steeply only behind the running mouth and on
  // the terminal bank. The actual solved face stays unchanged.
  const drop=clamp(Math.min(.24+.35*strength*bank+.22*wedge+1.65*collapse*collapse+.22*l.closeout,available*.76),.22,2.45);
  // Clearance is measured under the middle of the projecting roof,
  // not the dropping tip alone; the tip may descend without extinguishing the barrel.
  const room=available-drop*.82;
  const alpha=alpha0*ss(.02,.52,room);
  return {l,cx,h,wedge,reach,plunge,targetR,crown,drop,alpha,w:ss(.055,.81,alpha)};
}
// A compact spatial low-pass along the crest approximates the connected
// sheet of water. It suppresses tiny isolated curl spikes without changing
// the underlying reef, reflected packet, rider surface or launch mechanics.
// Cache samples per physical frame so the fine water and impact grids share
// the same crest profile instead of evaluating their own independent filters.
const peelProfiles=new WeakMap();
function peelProfile(sea,time){
  let p=peelProfiles.get(sea);
  if(p&&p.t===sea.time&&p.acc===sea.acc&&p.time===time)return p;
  const cache=new Map(),filteredCache=new Map(),step=.40;
  p={t:sea.time,acc:sea.acc,time,sample(i){
    if(!cache.has(i))cache.set(i,plungeControls(sea,i*step,time));
    return cache.get(i);
  },filteredCache,step};
  peelProfiles.set(sea,p);return p;
}
function makePlungingSection(sea,z,time){
  const clamp=Surf.clamp,ss=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
  const c=plungeControls(sea,z,time),{l,cx,h,plunge,drop}=c;
  const profile=peelProfile(sea,time),u=z/profile.step,i=Math.floor(u),f=u-i;
  // Sample a smoothly tapered, crest-following kernel at world-fixed rows.
  // A detached or different crest receives negligible weight.
  const weights=[1,2,3,5,8,10,12,14,12,10,8,5,3,2,1];
  function filtered(k){
    if(profile.filteredCache.has(k))return profile.filteredCache.get(k);
    const centre=profile.sample(k);let sum=0,a=0,w=0,r=0,crown=0,wedge=0;
    for(let j=-7;j<=7;j++){
      const p=profile.sample(k+j);
      const coherent=1-ss(.72,2.9,Math.abs(p.cx-centre.cx)-Math.abs(j)*profile.step*.85);
      const weight=weights[j+7]*coherent;
      sum+=weight;a+=weight*p.alpha;w+=weight*p.w;r+=weight*p.targetR;crown+=weight*p.crown;wedge+=weight*p.wedge;
    }
    const result=[a/sum,w/sum,r/sum,crown/sum,wedge/sum];
    profile.filteredCache.set(k,result);return result;
  }
  const left=filtered(i),right=filtered(i+1),blend=k=>left[k]+(right[k]-left[k])*f;
  const alpha=blend(0),w=blend(1),targetR=blend(2),crown=blend(3),wedge=blend(4),reach=c.reach;
  const join=1.05,leftQ=-2.65,crestQ=-.60,tipQ=.63,endQ=join;
  const base=x=>sea.height(cx+x,z);
  const rampCrown=sea.launchRamp(cx+5.25,z,cx).side;
  const R=tipQ+(targetR-tipQ)*w;
  // A plunging wave has an airborne, rounded lip nose with a lower
  // shoreward edge. The lip climbs into the crown, then falls toward
  // the actual local floor behind the peeling mouth. Keep the high
  // arch near the trim line while shaping the far side as a round arc.
  const falling=ss(-7.8,-1.0,cx);
  const maxGap=2.20-1.45*falling;
  const nominalTip=h+crown*.68+.64*rampCrown*ss(3.1,5.15,R)-drop*(.60+.40*w);
  const tipFold=Math.max(0,nominalTip-base(R)-maxGap)*w;
  const crestX=crestQ*(1-w);
  const curling=R>join+.08;
  // The three branches always share endpoints. While R is less than join
  // they are monotone forward; when R exceeds join, the underside reverses.
  // At every overlapping x: floor <= underside <= upper. No self-crossing.
  const upper=x=>{
    const y0=base(x),t=clamp(Math.max(0,x)/Math.max(.63,R));
    // A softly rounded lip cap joins the upper and lower skins with a
    // vertical tangent instead of a thin folded knife edge.
    const tipCap=.51*Math.sqrt(Math.max(0,1-t))*ss(.58,.92,t);
    const crownY=h+crown*(.68+.72*Math.sin(Math.PI*t))+.64*rampCrown*ss(3.1,5.15,x)-drop*(.60+.40*w)*ss(.60,1,t)-tipFold*ss(.55,1,t)+tipCap;
    const desired=x<0?y0+crown*.5*ss(-1.6,0,x):Math.max(crownY,y0+.24);
    return y0+(desired-y0)*w;
  };
  function lowerSkin(x,f){
    const lo=base(x),hi=upper(x);
    // Continuous elliptical back wall and rounded overhanging nose.
    const ellipse=Math.sqrt(Math.max(0,f*(2-f)))*(.90+.10*f);
    const roundTip=1-.38*Math.sqrt(Math.max(0,1-f));
    const blend=ss(.50,.88,f),hollow=ellipse+(roundTip-ellipse)*blend;
    const separation=f+(hollow-f)*w;
    return Math.max(lo,lo+(hi-lo)*separation-.45*w*Math.sqrt(Math.max(0,f*(1-f))));
  }
  // A hollow wave is a true C-shaped profile, not two monotone
  // branches that meet at a knife-edge V. The inside skin turns briefly
  // offshore from its floor junction, rises vertically and arcs back
  // shoreward over the rider. Use two tangent-matched cubic segments,
  // blended out for spilling (non-overturned) sections.
  const roundness=ss(.46,.93,w)*ss(1.25,2.65,R-join);
  const minX=join-Math.min(.84,.29*Math.max(0,R-join));
  const floorJ=base(join),slope=(base(join+.12)-base(join-.12))/.24;
  const wallY=Math.max(base(minX)+.12,Math.min(upper(minX)-.24,floorJ+.88+.28*w));
  const tipY=upper(R),shoulderX=R-Math.min(.58,.19*Math.max(.1,R-join));
  const cubic=(a,b,c,d,u)=>{
    const v=1-u;return a*v*v*v+3*b*v*v*u+3*c*v*u*u+d*u*u*u;
  };
  function interior(t){
    // t=0 is the falling tip; t=1 rejoins the actual solved face.
    const tw=t+(.5-.5*Math.cos(Math.PI*t)-t)*w,x0=R+(join-R)*tw;
    const y0=lowerSkin(x0,1-tw);
    if(roundness<.0001)return {x:x0,y:y0};
    const u=1-t;
    let x,y;
    if(u<.28){
      const k=u/.28;
      // First tangent follows the shared physical face; the inside wall
      // goes offshore before turning vertically at the back of the tube.
      x=cubic(join,join-.38,minX,minX,k);
      y=cubic(floorJ,floorJ-Math.min(.1,slope)*.38,wallY-.34,wallY,k);
    }else{
      const k=1-Math.pow(1-(u-.28)/.72,1.32);
      // The apex wraps overhead and comes down at the thick lip tip.
      x=cubic(minX,minX,shoulderX,R,k);
      y=cubic(wallY,wallY+1.84*w,tipY+1.21*w,tipY,k);
    }
    // The submerged face is unchanged. Keep the new inside branch under
    // the top skin, with enough thickness to survive polygon sampling.
    const clearance=(.29+.13*falling)*Math.sqrt(Math.max(0,1-u))*ss(0,.22,u);
    y=Math.min(upper(x)-clearance,Math.max(base(x),y));
    const bx=x0+(x-x0)*roundness,by=y0+(y-y0)*roundness;
    // Clamp blended heights at the blended location as well.
    return {x:bx,y:Math.max(base(bx),Math.min(upper(bx),by))};
  }
  const centre=interior(.36),pocketX=centre.x,pocketFloor=base(pocketX),pocketRoof=centre.y;
  function point(q,y0){
    if(q<=leftQ||q>=endQ||w<.0001)return {x:cx+q,y:y0};
    if(q<=crestQ){
      const t=(q-leftQ)/(crestQ-leftQ),x=leftQ+(crestX-leftQ)*t;
      return {x:cx+x,y:upper(x)};
    }
    if(q<=tipQ){
      const t=(q-crestQ)/(tipQ-crestQ),tw=t+(Math.sin(Math.PI*.5*t)-t)*w;
      const x=crestX+(R-crestX)*tw;
      return {x:cx+x,y:upper(x)};
    }
    const t=(q-tipQ)/(endQ-tipQ),p=interior(t);
    return {x:cx+p.x,y:p.y};
  }
  let front=cx+join,top=h;
  front=Math.max(front,cx+R);
  for(let k=0;k<=22;k++)top=Math.max(top,upper(crestX+(R-crestX)*k/22));
  return {l,cx,h,alpha,front,top,wedge,reach,point,join,R,curling,plunge,drop,collapse:Math.max(ss(-6.3,-.8,cx),l.closeout*.95),falling,pocketX:cx+pocketX,pocketFloor,pocketRoof,pocketWidth:Math.max(0,R-join)};
}
// The falling stream and the impact plume share the same tip, landing
// point, and local breaking age. The face remains the solved surface.
function lipImpact(sea,section,z){
  const clamp=Surf.clamp,ss=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
  const tip=section.point(.63,sea.height(section.cx+.63,z));
  const gap=Math.max(0,tip.y-sea.height(tip.x,z));
  const hitX=tip.x+.45+.25*Math.sqrt(gap);
  const hitY=sea.height(hitX,z)+.10;
  const fallGap=Math.max(0,tip.y-hitY);
  // The local crest has already pitched behind the leading shoulder
  // even while its air pocket remains open. Water falls on that rear
  // edge continuously; it does not wait for the whole barrel to close.
  const pitchAge=ss(-9.2,-3.9,section.cx);
  const fallAge=Math.max(section.falling,section.collapse*.88,pitchAge*.83);
  // The incoming sidewash can lift the landing surface into the lip.
  // Use its real fall distance, not the lower water under the lip nose:
  // a short collision aerates the ramp crest without producing a
  // giant false impact cloud over its entire launchable face.
  const landedRamp=sea.launchRamp(hitX,z,section.cx);
  const fallEnergy=Math.max(ss(.12,1.12,fallGap),.85*section.falling*(1-.62*ss(.45,1.4,landedRamp.side)));
  const rampEnergy=ss(.40,1.30,sea.launchRamp(section.cx+6.35,z,section.cx).side)*(1-section.collapse*.85);
  // The active reflected shoulder redirects the jet shoreward. Divert
  // the dense whitewater off the bank so the wet approach remains
  // distinct from the genuinely collapsed sections.
  const power=section.alpha*ss(.32,.76,section.alpha)*(.11+.89*ss(.06,.74,fallAge))*fallEnergy*(1-.57*rampEnergy);
  return {tip,hitX,hitY,gap,power,rampEnergy};
}
function buildWater(scene, mobile, volumeFrames=null) {
  const stride=2,flowW=Math.ceil(Surf.N/stride),flowH=Math.ceil(Surf.M/stride);
  const flowData=new Uint8Array(flowW*flowH*4);
  const currentMap=new THREE.DataTexture(flowData,flowW,flowH,THREE.RGBAFormat);
  currentMap.magFilter=currentMap.minFilter=THREE.LinearFilter;
  currentMap.wrapS=currentMap.wrapT=THREE.ClampToEdgeWrapping;
  currentMap.generateMipmaps=false;currentMap.needsUpdate=true;
  let previousSea=null,lastFlow=-1;
  const encode=v=>Math.round(255*Surf.clamp(.5+v/12));
  function updateFlow(sea){
    if(previousSea===sea&&lastFlow===sea.time)return;
    previousSea=sea;lastFlow=sea.time;
    for(let j=0;j<flowH;j++)for(let i=0;i<flowW;i++){
      const k=Math.min(Surf.M-1,j*stride)*Surf.N+Math.min(Surf.N-1,i*stride),q=4*(j*flowW+i);
      const d=Math.max(.3,sea.depth[k]);
      flowData[q]=encode((sea.main.u[k]+sea.side.u[k])/d);
      flowData[q+1]=encode((sea.main.v[k]+sea.side.v[k])/d);
      flowData[q+2]=Math.round(255*Surf.clamp(Math.max(0,-sea.side.u[k]/d)/3));
      flowData[q+3]=Math.round(255*Surf.clamp(sea.foam[k]));
    }
    currentMap.needsUpdate=true;
  }
  const shader = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      time: { value: 0 },
      rider: { value: new THREE.Vector3() },
      travel: { value: 0 },
      wakeSlope:{value:0},
      wake: { value: 1 },
      flowMap: {value:currentMap},
      flowBounds:{value:new THREE.Vector4(Surf.X0,Surf.Z0,1/(Surf.DX*stride*flowW),1/(Surf.DX*stride*flowH))},
      flowTexel:{value:new THREE.Vector2(.5/flowW,.5/flowH)},
      patchMode:{value:0},patchBounds:{value:new THREE.Vector4()},

    },
    vertexShader: `
 attribute vec2 surf, flowUV; attribute float inner,ground,crestQ;varying float vQ;
 varying vec2 vSurf, vFlow; varying float vInner,vGround;
 varying vec3 p,n;
 void main(){
 p=position; n=normal; vQ=crestQ; vSurf=surf; vFlow=flowUV;vInner=inner;vGround=ground;
 gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
 }`,
    fragmentShader: `
 uniform float time,travel,wake,wakeSlope,patchMode;uniform vec4 patchBounds;varying float vQ;
 uniform sampler2D flowMap;uniform vec4 flowBounds;uniform vec2 flowTexel;
 uniform vec3 rider;
 varying vec3 p,n;
 varying vec2 vSurf, vFlow; varying float vInner,vGround;
 float hash(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*.1031);
 p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
 float brush(vec2 p){
 vec2 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
 }
 // Analytic gradient of a tile-free value noise; the gradients are
 // used as actual tangential micro-normal slopes rather than painted stripes.
 vec3 noiseGrad(vec2 p){
   vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f),du=6.*f*(1.-f);
   float a=hash(i),b=hash(i+vec2(1,0)),c=hash(i+vec2(0,1)),d=hash(i+1.);
   return vec3(mix(mix(a,b,u.x),mix(c,d,u.x),u.y),
     du.x*mix(b-a,d-c,u.y),du.y*mix(c-a,d-b,u.x));
 }
 vec3 skyReflection(vec3 ray){
   float h=max(0.,ray.y);
   vec3 c=mix(vec3(.70,.80,.87),vec3(.145,.38,.70),sqrt(h));
   vec2 q=ray.xz/max(.12,h+.10)*vec2(1.5,2.1);
   float clouds=brush(q)*.67+brush(q*3.2)*.23+brush(q*8.1)*.10;
   return mix(c,vec3(.94,.96,.98),smoothstep(.55,.74,clouds)*smoothstep(.04,.24,h)*.83);
 }
 void main(){
 bool inPatch=vQ>patchBounds.x&&vQ<patchBounds.y&&-p.z>patchBounds.z&&-p.z<patchBounds.w;
 // The old floor is removed wherever the complete isosurface replaces
 // it, while the replacement is clipped at the exact same seam.
 if((patchMode>.5&&inPatch)||(patchMode<-.5&&!inPatch))discard;
 vec3 eye=normalize(cameraPosition-p),raw=normalize(n),norm=raw;
 if(dot(norm,eye)<0.)norm=-norm;
 float d=length(cameraPosition-p);
 float nearFade=1.-smoothstep(12.,48.,d),fineFade=1.-smoothstep(4.,23.,d);
 // vFlow.x is real accumulated distance around the curling cross section.
 // This keeps fine ripples equally sized on the flats, face and lip.
 vec2 flowCoord=(vec2(p.x,-p.z)-flowBounds.xy)*flowBounds.zw+flowTexel;
 vec4 current=texture2D(flowMap,flowCoord);
 vec2 velocity=(current.rg-.5)*12.;
 // The shallow-water current transports across and along the face.
 // Add the local overturning component in curved arc coordinates, so
 // the detail follows the crest into the falling lip. Sidewash naturally
 // reverses or turns the texture direction through the wedge.
 vec2 advection=velocity+vec2(.32+vSurf.y*1.38,.16);
 advection=clamp(advection,vec2(-4.),vec2(5.));
 float phase=fract(time*.71),phase2=fract(phase+.5);
 float blendFlow=abs(phase*2.-1.);
 vec2 uv=vFlow-advection*phase*1.12;
 vec2 uv2=vFlow-advection*phase2*1.12+vec2(.61,.37);
 vec2 warp=vec2(brush(uv*vec2(.44,.31)),brush(uv*vec2(.37,.47)+19.))-0.5;
 vec2 flow=uv+warp*(.46+.37*current.b);vec2 flow2=uv2+warp*(.46+.37*current.b);
 vec3 wide=mix(noiseGrad(flow*vec2(.74,1.10)),noiseGrad(flow2*vec2(.74,1.10)),blendFlow);
 vec3 mid=mix(noiseGrad(flow*vec2(2.5,3.5)+warp*1.2),noiseGrad(flow2*vec2(2.5,3.5)+warp*1.2),blendFlow);
 vec3 small=mix(noiseGrad(flow*vec2(7.2,9.4)+warp*1.7),noiseGrad(flow2*vec2(7.2,9.4)+warp*1.7),blendFlow);
 vec3 cap=noiseGrad(vFlow*vec2(17.,20.)+small.x*.56);
 // Slope perturbations use a basis attached to the actual curved surface;
 // the old world-X/Z perturbation was ineffective on the vertical face.
 vec3 tangent=normalize(cross(vec3(0.,0.,1.),norm)+vec3(.0001,0.,0.));
 vec3 across=normalize(cross(norm,tangent));
 vec2 slope=.115*wide.yz+.17*mid.yz*nearFade+.095*small.yz*nearFade+.055*cap.yz*fineFade;
 vec3 N=normalize(norm+tangent*slope.x+across*slope.y);
 vec3 sun=normalize(vec3(.62,.34,-.76));
 vec3 reflected=reflect(-eye,N);
 float ndv=max(.0,dot(N,eye));
 float fres=.0204+.9796*pow(1.-ndv,5.);
 // Absorbing blue water, with sunlit turquoise transmission through the
 // thinning crest and a little back-lit subsurface scattering.
 float crest=smoothstep(.25,3.7,p.y),wall=1.-abs(norm.y);
 float translucency=clamp(crest*.58+wall*.32+vSurf.y*.42,0.,1.);
 float lightThrough=smoothstep(-.55,.6,dot(-N,sun));
 vec3 deep=vec3(.006,.075,.14),blue=vec3(.009,.255,.39),teal=vec3(.012,.66,.62);
 vec3 water=mix(deep,blue,.48+.22*wide.x+.15*mid.x);
 water=mix(water,teal,translucency*(.50+.32*lightThrough+.12*mid.x));
 water*=.76+.27*wide.x+.20*mid.x+.13*small.x*nearFade;
 water*=mix(.73,1.12,smoothstep(-.65,.80,raw.y));
 // World-space microstructure supplements curved flow coordinates so
 // the view very close to a vertical face cannot stretch all detail
 // into long parallel bands. Fade with distance to preserve mobile cost.
 vec3 orient=pow(abs(norm),vec3(3.0));
 orient/=max(.001,orient.x+orient.y+orient.z);
 float mottling=.5,micro=.5;
 if(nearFade>.04) mottling=brush(p.zy*3.6+vec2(time*.39,-time*.73))*orient.x+
   brush(p.xz*3.6+vec2(-time*.53,time*.24))*orient.y+
   brush(p.xy*3.6+vec2(-time*.74,time*.37))*orient.z;
 if(fineFade>.10) micro=brush(p.zy*13.8+vec2(time*.93,-time*1.2))*orient.x+
   brush(p.xz*13.8+vec2(-time*.82,time*.6))*orient.y+
   brush(p.xy*13.8+vec2(-time*.71,time*.83))*orient.z;
 water*=1.+nearFade*(.34*(mottling-.48)+.23*(micro-.48))*translucency;
 water+=vec3(.013,.067,.059)*smoothstep(.49,.86,mottling)*nearFade*translucency;
 // Irregular glistening filaments in the pitching body follow its curved
 // surface; the high-frequency breakup softens into the distance.
 float filament=smoothstep(.63,.88,mid.x*.44+small.x*.38+micro*.18);
 water+=vec3(.016,.095,.092)*filament*nearFade*translucency;
 float enclosure=clamp(vInner,0.,1.);
 // Inside a hollow, the glancing reflection sees the opposite green
 // wall rather than a reflected white sky. Reduce this glare inside
 // while retaining bright lip tips and outside water.
 vec3 interiorReflection=mix(vec3(.025,.22,.29),vec3(.040,.43,.39),.38+.45*mottling);
 vec3 reflectedLight=mix(skyReflection(reflected),interiorReflection,enclosure*.92);
 vec3 color=mix(water,reflectedLight,.027+.59*fres);
 // Rough microfacets give broken reflected sunlight and narrow flecks;
 // a small broad lobe still survives on the distant shoulder.
 float ndl=max(0.,dot(N,sun));
 vec3 halfDir=normalize(eye+sun);
 float ndh=max(0.,dot(N,halfDir)),glint=max(0.,dot(reflected,sun));
 float rough=.085+.13*small.x;
 float a2=rough*rough*rough*rough;
 float denom=ndh*ndh*(a2-1.)+1.;
 float spec=a2/max(.00004,3.14159*denom*denom);
 float sunF=.0204+.9796*pow(1.-max(0.,dot(eye,halfDir)),5.);
 float glitter=clamp(spec*sunF*ndl*.86,0.,1.6);
 color+=vec3(1.,.81,.52)*(glitter+.16*pow(glint,18.)*(.58+.42*small.x))*(1.-.90*enclosure);
 color+=vec3(.03,.095,.12)*smoothstep(.61,.94,mid.x)*nearFade*translucency;
 // Turbulent mixed-in air, with unmelted foam granules and dark pores.
 // Sparse foam leaves fractured streaks. Dense foam is almost solid milk,
 // not a glowing Voronoi / caustic pattern stretched across the whole face.
 vec3 rel=p-rider;
 float back=rel.z;
 float rail=abs(abs(rel.x+back*travel)-.265-max(back,0.)*.34);
 // Board wake belongs on the contacted riding face, not the
 // folded roof or the distant opposite wall. Track the actual local
 // board slope and taper the short rail wake in three dimensions.
 float wakeHeight=abs(rel.y+back*wakeSlope);
 float wakeFoam=wake*vGround*smoothstep(-.28,.14,back)*(1.-smoothstep(1.5,3.4,back))*
   exp(-rail*6.)*(1.-smoothstep(.25,.65,wakeHeight));
 float froth=clamp(vSurf.x+wakeFoam*1.05+.92*clamp((p.x-13.35)*.85,0.,1.),0.,1.9);
 if(froth>.055){
 vec2 fuv=uv*.96+vec2(.13,.29);vec2 fuv2=uv2*.96+vec2(.13,.29);
 vec2 fwarp=vec2(brush(fuv*2.4),brush(fuv*2.1+13.))-.5;
 fuv+=fwarp*.23;
 float foamPatch=mix(mix(brush(fuv*3.9),brush(fuv2*3.9),blendFlow),mottling,.22),clump=mix(mix(brush(fuv*12.6+foamPatch*.6),brush(fuv2*12.6+foamPatch*.6),blendFlow),micro,.26);
 float bubbles=brush(fuv*31.+clump*.5),grain=brush(fuv*78.);
 float aeration=clamp(froth+.46*(foamPatch-.5)+.34*(clump-.5)+.16*(bubbles-.5),0.,2.);
 float foam=smoothstep(.19,.74,aeration);
 float pores=smoothstep(.55,.82,clump*.62+bubbles*.38);
 foam*=1.-pores*.55*(1.-smoothstep(.66,1.21,froth));
 float light=smoothstep(.17,.84,.42*foamPatch+.27*clump+.20*bubbles+.11*grain+.16*froth);
 vec3 whitewater=mix(vec3(.21,.40,.52),vec3(.99,.995,1.),light);
 whitewater=mix(whitewater,vec3(.99,1.,1.),smoothstep(.72,1.8,froth)*.29);
 // Bright fine bubbles and shadowed pockets break up large opaque foam.
 whitewater+=vec3(.13,.14,.14)*(grain-.45)*fineFade;
 whitewater*=.84+.16*smoothstep(-.55,.85,norm.y);
 color=mix(color,whitewater,foam);
 }
 color*=1.-.18*wake*exp(-rel.x*rel.x*5.-rel.z*rel.z*1.9);
 color=mix(color,vec3(.69,.82,.90),1.-exp(-.000041*d*d));
 gl_FragColor=vec4(pow(max(color,vec3(0.)),vec3(2.2)),1.);
 }`,
  });
  function grid(nx, nz) {
    const g = new THREE.BufferGeometry(),
      idx = [];
    const pos = new THREE.BufferAttribute(new Float32Array(nx * nz * 3), 3),
      s = new THREE.BufferAttribute(new Float32Array(nx * nz * 2), 2),
      flowUV = new THREE.BufferAttribute(new Float32Array(nx*nz*2),2),
      inner = new THREE.BufferAttribute(new Float32Array(nx*nz),1),ground=new THREE.BufferAttribute(new Float32Array(nx*nz),1),crestQ=new THREE.BufferAttribute(new Float32Array(nx*nz),1);
    for (let i = 0; i < nz - 1; i++)
      for (let j = 0; j < nx - 1; j++) {
        const k = i * nx + j;
        idx.push(k, k + 1, k + nx, k + nx, k + 1, k + nx + 1);
      }
    g.setAttribute('position', pos);
    g.setAttribute('surf', s);g.setAttribute('flowUV',flowUV);g.setAttribute('inner',inner);g.setAttribute('ground',ground);g.setAttribute('crestQ',crestQ);
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, shader);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return {
      pos, mesh,
      s, flowUV,inner,ground,crestQ,
      nx,
      nz,
      refresh() {
        pos.needsUpdate = s.needsUpdate = flowUV.needsUpdate = inner.needsUpdate = ground.needsUpdate = crestQ.needsUpdate = true;
        g.computeVertexNormals();
      },
    };
  }
  if(volumeFrames?.kind==='cfd')return buildCFDWater(scene,mobile,volumeFrames,shader);
  const face=grid(mobile?137:193,mobile?144:205),spray=[],sections=[];
  const volume=volumeFrames?.kind==='union'&&typeof UnifiedWave!=='undefined'?UnifiedWave.create(scene,shader,volumeFrames.frames):volumeFrames&&typeof VolumeWave!=='undefined'?VolumeWave.create(scene,shader,volumeFrames):null;
  // A separate plunging jet. A heightfield can't represent an aerated
  // curtain falling through air; this skin bridges lip to impact only in
  // sections actually breaking, leaving the advancing tube mouth clear.
  const jetRows=mobile?100:148,jetCols=14,jetGeo=new THREE.BufferGeometry();
  const jetPos=new THREE.BufferAttribute(new Float32Array(jetRows*jetCols*3),3);
  const jetData=new THREE.BufferAttribute(new Float32Array(jetRows*jetCols*2),2);
  const jetIdx=[];
  for(let j=0;j<jetRows-1;j++)for(let i=0;i<jetCols-1;i++){
    const k=j*jetCols+i;jetIdx.push(k,k+1,k+jetCols,k+jetCols,k+1,k+jetCols+1);
  }
  jetGeo.setAttribute('position',jetPos);jetGeo.setAttribute('jetData',jetData);jetGeo.setIndex(jetIdx);
  // The thin falling lip is real water, not an isolated glass slab.
  // Render the connected ballistic trajectory as a ragged aerated sheet
  // that disappears into its impact plume. The leading open shoulder is
  // entirely clear and the camera can never be covered by a near quad.
  const jetMat=new THREE.ShaderMaterial({side:THREE.DoubleSide,transparent:true,depthWrite:false,
    uniforms:{time:{value:0},rider:{value:new THREE.Vector3()},visibility:{value:1}},
    vertexShader:`attribute vec2 jetData;varying vec2 vJet;varying vec3 wp;varying float distanceToLens;
      void main(){vJet=jetData;wp=position;vec4 q=viewMatrix*vec4(position,1.);
        distanceToLens=-q.z;gl_Position=projectionMatrix*q;}`,
    fragmentShader:`uniform float time,visibility;uniform vec3 rider;varying vec2 vJet;varying vec3 wp;varying float distanceToLens;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      void main(){
        float t=vJet.y,power=smoothstep(.15,.65,vJet.x);
        if(power<.03||distanceToLens<.78)discard;
        // Broken vertical streamers flow down the falling front, not
        // horizontal stripes painted across a transparent curtain.
        vec2 uv=vec2(wp.z*5.8,wp.y*2.6+time*7.5);
        float lobes=noise(uv*.7),ribbons=noise(uv*vec2(2.6,1.25)),fine=noise(uv*vec2(6.8,6.4));
        float coverage=smoothstep(.20,.65,lobes*.52+ribbons*.32+fine*.16+power*.32);
        float edge=smoothstep(.07,.34+.06*lobes,t)*(1.-smoothstep(.84,1.,t));
        float aeration=smoothstep(.07,.85,t)*.69+smoothstep(.34,.86,ribbons)*.31;
        vec3 color=mix(vec3(.035,.40,.43),vec3(.94,.985,1.),clamp(aeration+.18*power,0.,1.));
        color*=.87+.23*fine;
        float a=power*coverage*edge*(.26+.42*t)*smoothstep(.78,2.3,distanceToLens);
        vec3 ray=rider-cameraPosition;float along=dot(wp-cameraPosition,ray)/max(.01,dot(ray,ray));
        float nearPlayer=1.-smoothstep(.22,1.05,length(wp-cameraPosition-ray*clamp(along,0.,1.)));
        a*=1.-visibility*.86*nearPlayer*smoothstep(-.01,.12,along)*(1.-smoothstep(.97,1.28,along));
        if(a<.04)discard;gl_FragColor=vec4(pow(max(color,vec3(0.)),vec3(2.2)),a);
      }`
  });
  const jetMesh=new THREE.Mesh(jetGeo,jetMat);
  jetMesh.frustumCulled=false;jetMesh.renderOrder=2;face.mesh.add(jetMesh);
  // Entrained air: tightly packed overlapping, expanding billows at the
  // impact line. Separate from fine ballistic spray and the falling jet.
  // Camera-facing quads avoid the small hardware point-size limit.
  const cloudPerRow=mobile?24:30,impactPerRow=Math.ceil(cloudPerRow*.60),cloudCount=jetRows*cloudPerRow;
  const cloudGeo=new THREE.InstancedBufferGeometry();
  cloudGeo.userData={cloudPerRow,impactPerRow};
  cloudGeo.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));
  cloudGeo.setIndex([0,1,2,2,1,3]);
  const cloudCenter=new THREE.InstancedBufferAttribute(new Float32Array(cloudCount*3),3);
  const cloudStyle=new THREE.InstancedBufferAttribute(new Float32Array(cloudCount*4),4);
  cloudGeo.setAttribute('center',cloudCenter);cloudGeo.setAttribute('puff',cloudStyle);cloudGeo.instanceCount=cloudCount;
  const cloudMat=new THREE.ShaderMaterial({side:THREE.DoubleSide,transparent:true,depthWrite:false,
    uniforms:{rider:{value:new THREE.Vector3()},visibility:{value:1}},
    vertexShader:`attribute vec3 center;attribute vec4 puff;uniform vec3 rider;uniform float visibility;varying vec2 vPuffUV;varying float alpha,seed;
      void main(){
        vec4 view=viewMatrix*vec4(center,1.);
        vPuffUV=position.xy;seed=puff.w;alpha=clamp(puff.z,0.,1.)*smoothstep(.90,2.35,-view.z);
        vec3 ray=rider-cameraPosition;float along=dot(center-cameraPosition,ray)/max(.01,dot(ray,ray));
        float d=length(center-cameraPosition-ray*clamp(along,0.,1.));
        float mask=(1.-smoothstep(.45,1.35,d))*smoothstep(-.02,.10,along)*(1.-smoothstep(.9,1.30,along));
        alpha*=1.-visibility*.91*mask;
        if(alpha<.025){gl_Position=vec4(2.,2.,2.,1.);return;}
        view.xy+=position.xy*min(puff.xy,vec2(max(.07,-view.z*.23)));
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`varying vec2 vPuffUV;varying float alpha,seed;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){
        if(alpha<.025)discard;
        vec2 p=vPuffUV;float n=noise(p*5.+seed*11.),f=noise(p*17.+seed*23.);
        float grit=noise(p*47.+seed*31.);
        float dist=length(p)+.23*(n-.5)+.12*(f-.5)+.035*(grit-.5);
        float body=1.-smoothstep(.34,.96,dist);
        float a=alpha*body*(.85+.17*f+.12*grit);
        if(a<.025)discard;
        // Approximate the curved, light-scattering surface of a dense
        // billow rather than coloring a flat white card.
        vec3 normal=normalize(vec3(p.x,p.y,sqrt(max(.03,1.-dot(p,p)))));
        float light=clamp(.52+.35*normal.y+.19*normal.x+.23*n,0.,1.);
        float cavity=smoothstep(.16,.65,n*.65+f*.35);
        vec3 water=mix(vec3(.46,.63,.74),vec3(1.06,1.07,1.07),.18+.61*light+.21*cavity);
        water+=.15*(f-.5)+.12*(grit-.5);
        gl_FragColor=vec4(pow(max(water,vec3(0.)),vec3(2.2)),a);
      }`
  });
  const cloudMesh=new THREE.Mesh(cloudGeo,cloudMat);cloudMesh.frustumCulled=false;cloudMesh.renderOrder=3;face.mesh.add(cloudMesh);


  const smooth=(a,b,x)=>{const t=Surf.clamp((x-a)/(b-a));return t*t*(3-2*t);};
  const update=(r,time)=>{
    const sea=r.sea;updateFlow(sea);
    shader.uniforms.time.value=time;jetMat.uniforms.time.value=time;
    const visibility=r.crash?0:1-sea.terminalFoam(r.x,r.z);
    for(const m of [jetMat,cloudMat]){m.uniforms.rider.value.set(r.x,r.y+.30,-r.z);m.uniforms.visibility.value=visibility;}
    shader.uniforms.rider.value.set(r.x,r.y,-r.z);
    shader.uniforms.travel.value=r.vx/Math.max(4,r.speed);
    const local=sea.sample(r.x,r.z);shader.uniforms.wakeSlope.value=Surf.clamp((local.sx*r.vx+local.sz*r.vz)/Math.max(4,Math.abs(r.vz)),-1.6,1.6);
    shader.uniforms.wake.value=r.air||r.crash?0:r.phase==='paddle'?.16:1;
    const {pos,s,flowUV,inner,ground,crestQ,nx,nz}=face;
    const start=r.z-(r.wide?27:12);
    spray.length=0;sections.length=0;
    if(volume)spray.push(...volume.update(r,time));
    for(let j=0;j<nz;j++){
      const v=j/(nz-1),z=start+v*(r.wide?68:41)+v**6*150;
      const section=makePlungingSection(sea,z,time),{l,cx,h,alpha,front,top,wedge}=section;
      sections.push({z,front,top,alpha,cx,pocketX:section.pocketX,pocketFloor:section.pocketFloor,pocketRoof:section.pocketRoof,pocketWidth:section.pocketWidth});
      const impact=volume?.impactAt(z,sea,section)||lipImpact(sea,section,z),tip=impact.tip;
      const ramp=sea.launchRamp(cx+6.35,z,cx);
      const centralLo=Math.max(-112,Math.min(5,cx-6.5));
      const centralHi=Math.min(14.7,Math.max(centralLo+2,cx+10.0));
      const rear=smooth(5,18,sea.time*9.36-z+2);
      let arc=-140,previousX=-140,previousY=0;
      for(let i=0;i<nx;i++){
        const u=i/(nx-1),k=j*nx+i;
        let x;
        if(u<.24)x=-140+(centralLo+140)*(1-(1-u/.24)**2.1);
        else if(u<.86){
          const a=(u-.24)/.62;
          const knots=[centralLo,Math.max(centralLo,Math.min(centralHi,cx-2.65)),Math.max(centralLo,Math.min(centralHi,cx-.60)),Math.max(centralLo,Math.min(centralHi,cx+.63)),Math.max(centralLo,Math.min(centralHi,cx+section.join)),centralHi];
          const v=a*5,i=Math.min(4,Math.floor(v)),f=v-i;
          // Allocate fixed cross-section resolution to the turn and the
          // returning underside instead of stretching triangles down the crest.
          x=knots[i]+(knots[i+1]-knots[i])*f;
        }
        else x=centralHi+(15-centralHi)*(u-.86)/.14;
        const q=x-cx,base=volume?.finish?sea.heightUnderVolume(x,z):sea.height(x,z),p=volume?{x,y:base}:section.point(q,base);
        const spilling=Math.max(alpha,smooth(-11,-4,cx)*l.b*.62)*(1-smooth(10,14,cx));
        const lipBand=Math.exp(-((p.x-tip.x)**2+(p.y-tip.y)**2)/.15)*spilling;
        const roller=spilling*(rear+.37*wedge+.77*l.closeout)*Math.exp(-(((q-section.R-1.4)/2.15)**2))*smooth(section.R-.55,section.R+.25,q);
        const impactX=impact.hitX-cx;
        const jet=impact.power;
        const impactShape=Math.exp(-(((q-impactX)/1.18)**2))*smooth(section.R+.02,section.R+.55,q);
        const spread=smooth(section.R-.3,section.R+.8,q)*(1-smooth(section.R+3.6,section.R+8.6,q));
        const flatImpact=jet*(1.62*impactShape+.84*spread);
        const physical=sea.at(sea.foam,x,z)*(1-.98*alpha*smooth(-2.8,-1.1,q)*(1-smooth(section.R+.10,section.R+1.5,q))),sideH=sea.at(sea.side.h,x,z);
        const reflected=sea.at(sea.side.u,x,z)<-.38;
        const crossFoam=reflected?smooth(.52,1.16,sideH)*.43:0;
        const terminal=sea.terminalFoam(p.x,z);
        // Keep the steep, active reflected kicker readable as wet water.
        // The impact plume rises in the adjacent flats; the kicker's
        // crown may fleck with foam but its loaded ramp face is not a
        // featureless white mound. No suppression on terminal closeout.
        const wetRamp=smooth(.3,1.05,ramp.side)*smooth(5.14,5.88,q)*(1-smooth(7.20,7.82,q))*(1-l.closeout);
        const foamReduction=1-.69*wetRamp;
        const foamRaw=Math.min(1.9,terminal*1.85+(physical*1.05+roller*.90+flatImpact*1.45+crossFoam)*foamReduction+lipBand*1.10+l.endFoam*1.55*Math.max(Math.exp(-(((q-3.8)/6.4)**2)),.63*smooth(-35,-18,x)));
        const rampCap=.22+.29*Math.exp(-(((q-(ramp.peak||6.35))/.24)**2));
        const foam=foamRaw*(1-wetRamp)+Math.min(foamRaw,rampCap)*wetRamp;
        const glass=1-alpha*.70*Math.exp(-((q/2)**2));
        const chop=glass*(.022*Math.sin(x*3.1+z*1.4-time*4.1)+.014*Math.sin(z*4.4-time*5+x));
        // Lip impact displaces aerated water into a low, lumpy shoreward roller.
        const lump=.52+.19*Math.sin(z*1.8+q*2.2-time*5.1)+.12*Math.sin(z*4.1-q*3.2+time*7.4)+.07*Math.cos(z*7+q*4-time*9);
        const heave=roller*.10*Math.sin(z*5.4+q*7-time*8)+jet*(impactShape*(.15+.50*lump)+spread*.09*lump);
        // The impact roller is visual height displacement, not solved
        // fluid. Under a planing board, preserve the actual contact surface
        // so the added whitewater mesh cannot bury the player and fins.
        // The raised roller and all foam/particles remain beyond the wake.
        const contact=r.air||r.crash||q<section.join?1:
          1-.94*Math.exp(-(((p.x-r.x)/.83)**2)-(((z-r.z+.40)/1.28)**2));
        const drawY=p.y+(chop+heave)*contact;
        pos.setXYZ(k,p.x,drawY,-z);crestQ.setX(k,q);
        s.setXY(k,foam,alpha*Math.exp(-(((q-.3)/1.5)**2)));
        // Mask both sides of the return and its tangent-matched join;
        // leave the top of the pitching nose sunlit.
        inner.setX(k,alpha*smooth(.66,.92,q)*(1-smooth(section.join+1.3,section.join+4.5,q)));
        ground.setX(k,1-alpha*(1-smooth(section.join+.015,section.join+.16,q)));
        if(i)arc+=Math.hypot(p.x-previousX,drawY-previousY);
        previousX=p.x;previousY=drawY;
        flowUV.setXY(k,arc,z);
      }
      if(!volume&&z<r.z+38&&z>r.z-13&&alpha>.34){
        for(const q of [.43,.63,.83]){
          const p=section.point(q,sea.height(cx+q,z));spray.push([p.x,p.y,-z,alpha,q]);
        }
      }
      if(alpha>.30&&z<r.z+35&&z>r.z-13){
        const jet=impact.power;
        if(jet>.16)for(const dx of [.3,.85,1.6]){
          const x=impact.hitX+dx;
          spray.push([x,sea.height(x,z)+.16,-z,jet,2.4]);
          spray.push([x,sea.height(x,z)+.26,-z,jet,2.6]);
        }
      }
      if(sea.terminalWall&&z<r.z+38&&z>r.z-12){
        const band=sea.terminalFoam(0,z);
        if(band>.20)for(let x=-18;x<14;x+=1.8){
          const strength=sea.terminalFoam(x,z);
          if(strength>.25)spray.push([x,sea.height(x,z)+.17,-z,strength,2.6]);
        }
      }
      if(l.endFoam>.40&&z<r.z+45&&z>r.z-12){
        for(const q of [2,4.5,7]){const x=cx+q;spray.push([x,sea.height(x,z)+.15,-z,l.endFoam,1.2]);}
      }
    }
    if(r.crash&&r.wipeBoard&&r.crash<.75){
      // A compact burst around the impact point follows the body and the
      // ejected board, then the existing ballistic spray carries it away.
      const power=1-r.crash/.75;
      for(let k=0;k<14;k++){
        const th=k*Math.PI*2/14,x=r.x+.55*Math.cos(th),z=r.z+.50*Math.sin(th);
        spray.push([x,sea.height(x,z)+.12,-z,power,2.6]);
      }
    }
    // Sample the falling trajectory from the actual curled lip to the
    // whitewater band, then populate it with aerated packets.
    for(let j=0;j<jetRows;j++){
      const rowStep=50/(jetRows-1);
      const z=Math.floor((r.z-12)/rowStep)*rowStep+j*rowStep,section=makePlungingSection(sea,z,time);
      const {cx,R,alpha,wedge,l}=section,impact=volume?.impactAt(z,sea,section)||lipImpact(sea,section,z);
      const {tip,hitX,hitY,gap}=impact,strength=impact.power;
      const mass=smooth(.15,.83,strength);
      const flicker=.74+.26*Math.sin(z*2.3-time*4.2);
      // Dense confluence of aerated water in the pressure zone where the
      // jet reaches the flat. Phase each lobe independently, so it swells,
      // rises, expands and falls away; the leading mouth stays transparent.
      for(let i=0;i<cloudPerRow;i++){
        const k=j*cloudPerRow+i,seed=Math.sin((Math.floor(z*3.2)+31)*17.31+i*19.17)*.5+.5;
        const phase=((time*(.65+seed*.40)+i*.618+z*.177)%1+1)%1;
        const lift=Math.sin(Math.PI*phase);
        const power=mass*(.78+.22*flicker);
        // After the closeout the plume fills the ENTIRE riding corridor,
        // not just a transparent ribbon parallel to the old crest. The
        // billows are bound to the actual raised terminal whitewater.
        const terminal=sea.terminalFoam(0,z);
        const crashBurst=r.crash&&r.wipeBoard?Math.max(0,1-r.crash/1.25)*Math.exp(-(((z-r.z)/1.25)**2)):0;
        if(crashBurst>.18){
          const phase2=((r.crash*1.7+i*.173)%1),up=Math.sin(Math.PI*phase2);
          const x=Math.max(r.x+.25,cx+R+.24)+(i%5)*.35+phase2*.55;
          // The falling lip and the body make a concentrated, opaque
          // burst rather than a transparent particle ribbon.
          const baseY=sea.height(x,z);
          const y=baseY+.12+crashBurst*(.55+1.9*up)+((i%4===0)?Math.max(0,tip.y-baseY-.55)*crashBurst:0);
          const radius=(.24+.35*seed+.27*phase2)*crashBurst;
          cloudCenter.setXYZ(k,x,y,-z+.15*Math.sin(i*7.1));
          cloudStyle.setXYZW(k,radius*1.09,radius*(.75+.56*up),Math.min(1,crashBurst*1.3),seed);
          continue;
        }
        if(terminal>.32){
          const x=-20+(i+.5)/cloudPerRow*34+.35*Math.sin(z*2+i*1.7);
          const p=sea.terminalFoam(x,z),y=sea.height(x,z)+.08+p*(.15+.55*lift);
          const radius=(.42+.31*seed+.24*phase)*p;
          cloudCenter.setXYZ(k,x,y,-z+.16*Math.sin(i*4.6+time*4));
          cloudStyle.setXYZW(k,radius*1.27,radius*(.70+.52*lift),p*(.57+.43*lift),seed);
          continue;
        }
        if(i>=impactPerRow){
          // A succession of aerated packets falling from the actual lip
          // toward the impact line. This has depth and ragged edges; the
          // old connected alpha sheet appeared as a detached glass shard.
          const f=((i-impactPerRow+phase)/(cloudPerRow-impactPerRow));
          const x=tip.x+(hitX-tip.x)*f+.07*Math.sin(z*13+f*14-time*12);
          const y=tip.y+(hitY-tip.y)*f*f;
          const radius=(.13+.13*seed+.09*f)*(.64+.65*power);
          const opacity=power*(.42+.17*seed)*smooth(.17,.36,f)*(1-smooth(.90,1.,f));
          cloudCenter.setXYZ(k,x,y,-z+(seed-.5)*.55);
          cloudStyle.setXYZW(k,radius*.83,radius*1.52,opacity,seed);
          continue;
        }
        const tier=i%3; // contiguous white core, rising burst, diffuse mist
        const dx=.05+seed*.24+phase*(.34+tier*.38+seed*.38)+impact.rampEnergy*.65;
        const x=hitX+dx+(i%4-1.5)*.14;
        const y=sea.height(x,z)+.06+power*(.12+tier*.25+(.16+tier*.55)*lift*(.60+.40*seed));
        const radius=(.30+.18*seed+.18*phase)*(.78+.88*power)*(tier===2?.88:1);
        const opacity=power*(tier===0?1.12:tier===1?.96:.38)*(.81+.19*lift)*smooth(.022,.11,phase)*(1-smooth(.85,1,phase));
        cloudCenter.setXYZ(k,x,y,-z+(seed-.5)*.58+phase*(.14+tier*.16));
        cloudStyle.setXYZW(k,radius*(tier===0?1.32:1),radius*(tier===0?.64:1.12+.42*seed),opacity,seed);
      }

      for(let i=0;i<jetCols;i++){
        const t=i/(jetCols-1),index=j*jetCols+i,
          y=tip.y+(hitY-tip.y)*t*t+.07*Math.sin(z*6.2+t*10-time*9)*Math.sin(Math.PI*t),
          x=tip.x+(hitX-tip.x)*t+.18*Math.sin(z*7.2+t*8-time*10)*Math.sin(t*Math.PI);
        jetPos.setXYZ(index,x,y,-z+.06*Math.sin(z*6.4+t*8));
        jetData.setXY(index,strength*flicker,t);
      }
    }
    jetPos.needsUpdate=jetData.needsUpdate=cloudCenter.needsUpdate=cloudStyle.needsUpdate=true;
    face.refresh();
    if(volume?.finish)volume.finish(face);
    return spray;
  };
  // Query the same triangulated surface used for drawing. Only visit the
  // z rows touched by the line segment, culling each cell by its bounds.
  const ray=new THREE.Ray(), A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),D=new THREE.Vector3(),hit=new THREE.Vector3();
  update.rayBlocked=(from,to,allHits,endMargin=.055)=>{
    const dir=to.clone().sub(from),len=dir.length();
    if(len<.01)return false;
    ray.origin.copy(from);ray.direction.copy(dir).normalize();
    const {pos,nx,nz}=face;
    const loZ=Math.min(from.z,to.z),hiZ=Math.max(from.z,to.z);
    for(let j=0;j<nz-1;j++){
      const z0=pos.getZ(j*nx),z1=pos.getZ((j+1)*nx);
      if(Math.max(z0,z1)<loZ||Math.min(z0,z1)>hiZ)continue;
      const t0=Math.abs(dir.z)>.0001?Surf.clamp((z0-from.z)/dir.z):0;
      const t1=Math.abs(dir.z)>.0001?Surf.clamp((z1-from.z)/dir.z):1;
      const x0=from.x+dir.x*t0,x1=from.x+dir.x*t1;
      const y0=from.y+dir.y*t0,y1=from.y+dir.y*t1;
      const xmin=Math.min(x0,x1)-.018,xmax=Math.max(x0,x1)+.018;
      const ymin=Math.min(y0,y1)-.018,ymax=Math.max(y0,y1)+.018;
      for(let i=0;i<nx-1;i++){
        const k=j*nx+i,m=k+nx;
        const ax=pos.getX(k),bx=pos.getX(k+1),cx=pos.getX(m),dx=pos.getX(m+1);
        if(Math.max(ax,bx,cx,dx)<xmin||Math.min(ax,bx,cx,dx)>xmax)continue;
        const ay=pos.getY(k),by=pos.getY(k+1),cy=pos.getY(m),dy=pos.getY(m+1);
        if(Math.max(ay,by,cy,dy)<ymin||Math.min(ay,by,cy,dy)>ymax)continue;
        A.set(ax,ay,z0);B.set(bx,by,z0);C.set(cx,cy,z1);D.set(dx,dy,z1);
        if(ray.intersectTriangle(A,B,C,false,hit)&&from.distanceTo(hit)<len-endMargin&&!volume?.covers?.(hit.x,-hit.z)){
          if(!allHits)return true;allHits.push(hit.y);
        }
        if(ray.intersectTriangle(C,B,D,false,hit)&&from.distanceTo(hit)<len-endMargin&&!volume?.covers?.(hit.x,-hit.z)){
          if(!allHits)return true;allHits.push(hit.y);
        }
      }
    }
    return volume?volume.hit(from,to,allHits,endMargin):false;
  };
  update.shelfAt=z=>{
    let i=0;while(i<sections.length-2&&sections[i+1].z<z)i++;
    const a=sections[i],b=sections[i+1]||a;
    return {front:Math.max(a.front,b.front),top:Math.max(a.top,b.top),alpha:Math.max(a.alpha,b.alpha)};
  };
  // Query measured interior chamber dimensions at the camera's
  // longitudinal location, not an imaginary radius detached from the mesh.
  update.pocketAt=z=>{
    let i=0;while(i<sections.length-2&&sections[i+1].z<z)i++;
    const a=sections[i],b=sections[i+1]||a,t=Surf.clamp((z-a.z)/Math.max(.001,b.z-a.z));
    const mix=k=>a[k]+(b[k]-a[k])*t;
    return {x:mix('pocketX'),floor:mix('pocketFloor'),roof:mix('pocketRoof'),width:mix('pocketWidth'),alpha:mix('alpha')};
  };
  // A folded barrel contains air under two surfaces: parity, not
  // simply "roof overhead". Exact point query also identifies immersed
  // fins/rails, which should not cause the entire rider to be drawn over water.
  update.pointAir=p=>{
    const hits=[];update.rayBlocked(p,p.clone().add(new THREE.Vector3(0,25,0)),hits,.008);
    hits.sort((a,b)=>a-b);let crossings=0,last=-Infinity;
    for(const y of hits)if(y-last>.014){crossings++;last=y;}
    return crossings%2===0;
  };
  update.dry=p=>{
    for(const dx of [-.12,0,.12]){
      const q=p.clone();q.x+=dx;q.y-=.14;
      if(!update.pointAir(q))return false;
    }
    return true;
  };
  update.keepVisible=()=>{};
  return update;
}
