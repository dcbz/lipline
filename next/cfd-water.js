// Rendering and camera queries of the actual recorded CFD surface.
// A perimeter extension continues the open tank boundary into flat water.
// The breaking crest is never deformed or augmented by another mesh.
// A small persistent surface tracer for the board's two rails. Deposits
// follow actual board contact, then advect with the recorded velocity.
// No changes to wave geometry, forces, collision, or baked wave downloads.
function makeRailWake(data,THREE){
 const W=80,H=112,cell=.20,spanX=W*cell,spanZ=H*cell;
 const pixels=new Uint8Array(W*H*4),tex=new THREE.DataTexture(pixels,W,H,THREE.RGBAFormat);
 tex.minFilter=tex.magFilter=THREE.LinearFilter;tex.wrapS=tex.wrapT=THREE.ClampToEdgeWrapping;
 const bounds=new THREE.Vector4(0,0,1/spanX,1/spanZ),marks=[];
 const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
 let owner=null,previous=null,last=-1,acc=0,dirty=false;
 function reset(){marks.length=0;pixels.fill(0);tex.needsUpdate=true;previous=null;last=-1;acc=0;dirty=false;}
 function update(r){
   const sea=r.sea;if(sea!==owner||r.t<last-.01){reset();owner=sea;}
   const now=r.t,dt=last<0?0:clamp(now-last,0,.12);last=now;
   const riding=!r.crash&&!r.air&&!r.groundLost&&(r.phase==='ride'||r.phase==='wash'||r.phase==='drop');
   const active=riding&&Math.abs(r.y-sea.height(r.x,r.z))<.50&&!sea.hitsBreakwall?.(r.x,r.z);
   if(!active)previous=null;
   if(!dt)return;
   acc+=dt;if(acc<1/24)return;
   const elapsed=Math.min(acc,.15);acc=0;
   // The foam no longer sticks to or rotates with the board after a
   // carve, spin or launch. Tracer life is an aeration decay, not a force.
   for(let i=marks.length-1;i>=0;i--){
     const q=marks[i],v=CFDWave.velocity(sea.frame,q.x,q.z);
     q.x+=v.ux*elapsed;q.z+=v.uz*elapsed;q.age+=elapsed;
     q.power*=Math.exp(-elapsed*(.96+.2*Math.abs(v.uz)));
     if(q.age>1.65||q.power<.025||sea.hitsBreakwall?.(q.x,q.z)||CFDWave.outside(data,q.x,q.z)>.02)marks.splice(i,1);
   }
   if(active){
     const v=CFDWave.velocity(sea.frame,r.x,r.z),speed=Math.hypot(r.vx,r.vz),rel=Math.hypot(r.vx-v.ux,r.vz-v.uz);
     if(speed>.75&&rel>.5){
       const dirX=r.vx/speed,dirZ=r.vz/speed,rail=clamp(r.railLoad||0,-1,1);
       const a=previous||{x:r.x,z:r.z},travel=Math.hypot(r.x-a.x,r.z-a.z),n=Math.min(5,Math.max(1,Math.ceil(travel/.18)));
       const power=clamp((rel-.5)/8,.11,.85),phase=r.phase==='drop'?.8:r.phase==='wash'?.50:1;
       for(let i=1;i<=n;i++){
         const u=i/n,cx=a.x+(r.x-a.x)*u-dirX*.29,cz=a.z+(r.z-a.z)*u-dirZ*.29;
         for(const side of [-1,1]){
           const x=cx+dirZ*side*.27,z=cz-dirX*side*.27;
           if(CFDWave.outside(data,x,z)>.01||sea.hitsBreakwall?.(x,z))continue;
           marks.push({x,z,age:0,power:power*phase*(.76+side*rail*.20),width:.11+.06*Math.abs(rail)});
         }
       }
       if(marks.length>240)marks.splice(0,marks.length-240);
     }
     previous={x:r.x,z:r.z};
   }
   if(!marks.length&&!dirty)return;
   // Rasterize only the small marked footprints into a 36 KiB texture.
   // A moving, world-aligned patch follows the board without accruing
   // state over the full large CFD recording.
   const ox=Math.floor((r.x-spanX*.5)/cell)*cell,oz=Math.floor((r.z-spanZ*.75)/cell)*cell;
   bounds.set(ox,oz,1/spanX,1/spanZ);pixels.fill(0);
   for(const q of marks){
     const sigma=q.width+.12*q.age,rad=Math.ceil(sigma*2.15/cell);
     const ix=Math.floor((q.x-ox)/cell),iz=Math.floor((q.z-oz)/cell);
     for(let j=Math.max(0,iz-rad);j<=Math.min(H-1,iz+rad);j++)for(let i=Math.max(0,ix-rad);i<=Math.min(W-1,ix+rad);i++){
       const dx=ox+(i+.5)*cell-q.x,dz=oz+(j+.5)*cell-q.z,k=(j*W+i)*4;
       pixels[k]=Math.max(pixels[k],Math.round(255*q.power*Math.exp(-(dx*dx+dz*dz)/(2*sigma*sigma))));
     }
   }
   tex.needsUpdate=true;dirty=marks.length>0;
 }
 return {update,reset,texture:tex,bounds,marks};
}

function buildCFDWater(scene,mobile,data,shader){
 // Brighter water for the sunlit, painterly coast (only this mode).
 shader.fragmentShader=shader.fragmentShader.replace('gl_FragColor=vec4(pow(max(color,vec3(0.)),vec3(2.2)),1.);','gl_FragColor=vec4(pow(max(color,vec3(0.)),vec3(1.55)),1.);');
 // Temporal reconstruction is cosmetic only: nudge the recorded surface
 // toward the neighbouring measured surface by a bounded local normal
 // displacement. Tracked waves also interpolate the continuous lower
 // contact interface; retain the measured motion beside the rider.
 const smoothMotion=!!data.frames[0].motionPrev, optical=!!data.frames[0].foamMap,long=data.bounds[3]>11, measuredFlow=!!(data.trackIncident&&smoothMotion&&optical);
 if(smoothMotion){
   shader.extensions.derivatives=true;
   shader.uniforms.frameMotion={value:0};shader.uniforms.motionScale={value:CFDWave.scale*.001};
   shader.uniforms.flowBlend={value:0};
   shader.uniforms.motionBounds={value:new THREE.Vector4(CFDWave.worldX(data.bounds[0]),CFDWave.worldX(data.bounds[1]),CFDWave.worldZ(data.bounds[2]),CFDWave.worldZ(data.bounds[3]))};
   shader.uniforms.flowNeighbour={value:null};
   shader.vertexShader=shader.vertexShader.replace('void main(){','attribute vec3 motionPrev,motionNext;uniform float frameMotion,motionScale;uniform vec3 rider;uniform vec4 motionBounds;void main(){')
     .replace('p=position;','float edge=min(min(position.x-motionBounds.x,motionBounds.y-position.x),min(-position.z-motionBounds.z,motionBounds.w+position.z));float safe=smoothstep(.12,.55,edge)*'+(data.trackIncident?'1.0':'smoothstep(.65,1.45,length(position-rider))')+'*smoothstep(.35,.80,length(position-cameraPosition));p=position+safe*(motionPrev*max(0.,-frameMotion)+motionNext*max(0.,frameMotion))*vec3(motionScale,motionScale,-motionScale);')
     .replace('vec4(position,1.)','vec4(p,1.)');
   shader.fragmentShader=shader.fragmentShader.replace('uniform sampler2D flowMap;', 'uniform sampler2D flowMap,flowNeighbour;uniform float flowBlend;')
     .replace('vec4 current=texture2D(flowMap,flowCoord);','vec4 current=mix(texture2D(flowMap,flowCoord),texture2D(flowNeighbour,flowCoord),flowBlend);')
     // Texture footprint fades ripple frequencies before they alias in
     // distant pixels. Broaden the specular lobe rather than flashing
     // hard glints when the discrete triangulation changes.
     .replace('float phase=fract(time*.71)', 'float footprint=max(length(dFdx(vFlow)),length(dFdy(vFlow)));float phase=fract(time*.71)')
     .replace('.095*small.yz*nearFade+.055*cap.yz*fineFade', '.075*small.yz*nearFade*(1.-smoothstep(.04,.13,footprint))+.035*cap.yz*fineFade*(1.-smoothstep(.02,.06,footprint))')
     .replace('float rough=.085+.13*small.x;', 'float rough=.145+.12*small.x+.07*(1.-nearFade);')
     .replace('0.,1.6);','0.,.95);')
     .replace('vec2 flow2=uv2+warp*(.46+.37*current.b);','vec2 warp2=vec2(brush(uv2*vec2(.44,.31)),brush(uv2*vec2(.37,.47)+19.))-0.5;vec2 flow2=uv2+warp2*(.46+.37*current.b);');
 }
 // Recorded velocity has three signed components. In physical mode
 // encode XYZ (rather than a preclassified sidewash value), and derive
 // the direction gate after temporal interpolation. The 2D lower-skin
 // current describes the water; the roof uses measured mesh motion.
 if(measuredFlow){
   shader.uniforms.surfaceFrameSeconds={value:(data.step||.0625)*CFDWave.timeScale};
   shader.vertexShader=shader.vertexShader
      .replace('attribute vec3 motionPrev,motionNext;','attribute vec3 motionPrev,motionNext;varying vec3 vSurfaceVelocity;uniform float surfaceFrameSeconds;')
      .replace('float edge=min(min(position.x-motionBounds.x','vSurfaceVelocity=(motionNext-motionPrev)*vec3(motionScale,motionScale,-motionScale)/max(.035,2.*surfaceFrameSeconds);float edge=min(min(position.x-motionBounds.x');
   shader.fragmentShader=shader.fragmentShader
      .replace('uniform sampler2D flowMap,flowNeighbour;','varying vec3 vSurfaceVelocity;uniform sampler2D flowMap,flowNeighbour;')
      .replace('vec2 velocity=(current.rg-.5)*12.;',
        'vec2 velocity=(current.rg-.5)*24.;float verticalVelocity=(current.b-.5)*24.;float downline=max(0.,velocity.y);current.b=clamp(downline*smoothstep(.12,.91,downline/(abs(velocity.x)+.30))/'+(3*CFDWave.timeScale).toFixed(6)+',0.,1.);')
      .replace('vec2 advection=velocity+vec2(.32+vSurf.y*1.38,.16);','vec2 advection=velocity;')
      .replace('advection=clamp(advection,vec2(-4.),vec2(5.));','advection=clamp(advection,vec2(-8.),vec2(8.));');
 }
 // Actual lip thickness drives sunlight transmission. A clean thick
 // wave is blue, the thinning ceiling glows turquoise, and whitewater
 // is a separate advected coverage field rather than a bright highlight.
 if(optical){
  shader.vertexShader=shader.vertexShader.replace('varying vec3 p,n;', 'varying vec3 p,n; attribute float waterDepth; varying float vDepth;')
   .replace('n=normal;', 'n=normal;vDepth=waterDepth;');
  shader.fragmentShader=shader.fragmentShader.replace('varying vec3 p,n;', 'varying vec3 p,n;varying float vDepth;')
   .replace('float translucency=clamp(crest*.58+wall*.32+vSurf.y*.42,0.,1.);',
    'float thinness=exp(-max(.05,vDepth)*.67);float translucency=clamp(thinness*(wall*.70+vSurf.y*.65)+wall*.12,0.,1.);')
   .replace('vec3 deep=vec3(.006,.075,.14),blue=vec3(.009,.255,.39),teal=vec3(.012,.66,.62);','vec3 deep=vec3(.004,.052,.12),blue=vec3(.008,.20,.34),teal=vec3(.012,.58,.46);')
   .replace('water=mix(water,teal,translucency*(.50+.32*lightThrough+.12*mid.x));',
    'vec3 transmitted=exp(-vec3(1.5,.31,.18)*max(.06,vDepth)/max(.42,abs(dot(norm,sun))));water=mix(water,teal,translucency*(.38+.38*lightThrough+.07*mid.x));water+=transmitted*vec3(.012,.16,.13)*translucency*lightThrough;')
   .replace('water*=.76+.27*wide.x+.20*mid.x+.13*small.x*nearFade;', 'water*=.82+.22*wide.x+.15*mid.x+.10*small.x*nearFade;')
   .replace('vec3 color=mix(water,reflectedLight,.027+.59*fres);','vec3 color=mix(water,reflectedLight,.022+.56*fres);')
   .replace('float filament=smoothstep(.63,.88,mid.x*.44+small.x*.38+micro*.18);','float filament=smoothstep(.59,.86,mid.x*.50+small.x*.34+micro*.16);')
   .replace('vec3(.016,.095,.092)*filament*nearFade*translucency','vec3(.012,.064,.062)*filament*nearFade*translucency')
   .replace('float froth=clamp(vSurf.x+wakeFoam*1.05+', 'float froth=clamp(max(vSurf.x,current.a*1.62*vGround)+wakeFoam*1.05+')
   .replace('float bubbles=brush(fuv*31.+clump*.5),grain=brush(fuv*78.);',
    'float bubbles=mix(brush(fuv*31.+clump*.5),.5,1.-fineFade),grain=mix(brush(fuv*65.),.5,1.-fineFade);')
   .replace('float foam=smoothstep(.19,.74,aeration);','float foam=smoothstep(.16,.72,aeration);')
   .replace('vec3 whitewater=mix(vec3(.21,.40,.52),vec3(.99,.995,1.),light);','vec3 whitewater=mix(vec3(.34,.52,.61),vec3(.99,.995,1.),light);')
   .replace('vec3(1.55)','vec3(1.70)');
 }
 if(optical&&long){
   shader.vertexShader=shader.vertexShader.replace('varying vec3 p,n;', 'varying vec3 p,n;attribute float openPocket;varying float vPocket;').replace('n=normal;','n=normal;vPocket=openPocket;');
   shader.fragmentShader=shader.fragmentShader.replace('varying vec3 p,n;', 'varying vec3 p,n;varying float vPocket;')
      .replace('current.a*1.62*vGround','current.a*1.62*vGround*(1.-.87*vPocket)')
      // Aperture is measured from exact upward and downward crossings,
      // including the *lower* riding face. vInner alone only marked
      // the detached roof; it left the inside face reflecting white sky.
      .replace('float enclosure=clamp(vInner,0.,1.);','float enclosure=clamp(max(vInner,vPocket*(.42+.52*wall)),0.,1.);')
      .replace('vec3(.025,.22,.29),vec3(.040,.43,.39)','vec3(.022,.24,.30),vec3(.035,.48,.42)')
      .replace('vec3 wide=mix(noiseGrad(flow*vec2(.74,1.10)),noiseGrad(flow2*vec2(.74,1.10)),blendFlow);','vec2 alongStretch=vec2(1.,1.-.34*current.b);vec3 wide=mix(noiseGrad(flow*vec2(.74,1.10)*alongStretch),noiseGrad(flow2*vec2(.74,1.10)*alongStretch),blendFlow);')
      .replace('flow*vec2(2.5,3.5)','flow*vec2(2.5,3.5)*alongStretch')
      .replace('flow2*vec2(2.5,3.5)','flow2*vec2(2.5,3.5)*alongStretch')
      .replace('flow*vec2(7.2,9.4)','flow*vec2(7.2,9.4)*alongStretch')
      .replace('flow2*vec2(7.2,9.4)','flow2*vec2(7.2,9.4)*alongStretch')
      .replace('vec3 color=mix(water,reflectedLight,.022+.56*fres);','water+=vec3(.004,.036,.029)*max(vInner,vPocket*.52)*(.6+.4*lightThrough);vec3 color=mix(water,reflectedLight,.022+.56*fres);');
 }
 // On the deeply folded physical hollow, a height-derived 2D flow
 // coordinate has a seam whenever the lower and upper contact switch
 // branches. Use continuous world-space volume noise instead: water
 // detail is evaluated on the 3D surface and cannot stretch across
 // that seam. The recorded horizontal velocity still advects the ripples.
 if(['hollow','aframe'].includes(data.swell)&&smoothMotion&&optical){
   shader.fragmentShader=shader.fragmentShader.replace('vec3 skyReflection(vec3 ray){', `
   float hash3(vec3 q){
     q=fract(q*.1031);q+=dot(q,q.yzx+33.33);
     return fract((q.x+q.y)*q.z);
   }
   vec4 volumeGrad(vec3 q){
     vec3 i=floor(q),f=fract(q),u=f*f*(3.-2.*f),du=6.*f*(1.-f);
     float a=hash3(i),b=hash3(i+vec3(1,0,0)),c=hash3(i+vec3(0,1,0)),d=hash3(i+vec3(1,1,0));
     float e=hash3(i+vec3(0,0,1)),g=hash3(i+vec3(1,0,1)),h=hash3(i+vec3(0,1,1)),j=hash3(i+vec3(1,1,1));
     float l=mix(mix(a,b,u.x),mix(c,d,u.x),u.y),k=mix(mix(e,g,u.x),mix(h,j,u.x),u.y);
     return vec4(mix(l,k,u.z),
       du.x*mix(mix(b-a,d-c,u.y),mix(g-e,j-h,u.y),u.z),
       du.y*mix(mix(c-a,d-b,u.x),mix(h-e,j-g,u.x),u.z),
       du.z*(k-l));
   }
   vec3 skyReflection(vec3 ray){`);
   const from=shader.fragmentShader.indexOf('vec2 uv=vFlow-advection*phase*1.12;');
   const to=shader.fragmentShader.indexOf('vec3 sun=normalize',from);
   if(from>=0&&to>from)shader.fragmentShader=shader.fragmentShader.slice(0,from)+`
     vec3 drift=vec3(advection.x,-.25-vSurf.y*.58,-advection.y);
     vec3 q1=p-drift*phase*.84, q2=p-drift*phase2*.84+vec3(.48,.24,-.36);
     // Crossfade two advected continuous samples; alongline stretching
     // is modest and uses the local captured reflected flow.
     vec3 axis=vec3(1.08,1.10,1.-.24*current.b);
     vec4 w=mix(volumeGrad(q1*.62*axis),volumeGrad(q2*.62*axis),blendFlow);
     vec4 m=mix(volumeGrad(q1*2.12*axis),volumeGrad(q2*2.12*axis),blendFlow);
     vec4 s=mix(volumeGrad(q1*5.7*axis),volumeGrad(q2*5.7*axis),blendFlow);
     vec3 wide=vec3(w.x,w.yz),mid=vec3(m.x,m.yz),small=vec3(s.x,s.yz);
     // Project the continuous gradient into the measured local tangent
     // plane. No discontinuous UV derivatives or stretched bands.
     float pix=max(length(dFdx(p)),length(dFdy(p)));
     vec3 grad=.10*w.yzw*axis+.115*m.yzw*axis*nearFade*(1.-smoothstep(.10,.32,pix))+
       .045*s.yzw*axis*nearFade*(1.-smoothstep(.035,.14,pix));
     grad-=norm*dot(norm,grad);
     vec3 N=normalize(norm+grad);
   `+shader.fragmentShader.slice(to);
   // Foam remains a different, advected physical field; its detailed
   // bubble pattern uses world coordinates and no height-field seam.
   // The original foam shader uses the flow variables later; restore
   // only the world-based coordinate for that separate visual channel.
   shader.fragmentShader=shader.fragmentShader.replace('vec3 sun=normalize','vec2 uv=vec2(p.x+.25*p.y,-p.z)-velocity*phase*.8;vec2 uv2=vec2(p.x+.25*p.y,-p.z)-velocity*phase2*.8+vec2(.48,.36);vec3 sun=normalize');
 }
 // No invented shoreward/downward sweep across the face. Displace
 // ripples along the actual signed flow, and blend the moving roof's
 // measured *normal* velocity into the upper-skin transport. Keep the
 // noise coordinates fixed-metric so oblique sidewash cannot pinch a seam.
 if(measuredFlow){
   shader.fragmentShader=shader.fragmentShader
     .replace('vec3 drift=vec3(advection.x,-.25-vSurf.y*.58,-advection.y);',`
       vec3 fluid=vec3(velocity.x,verticalVelocity,-velocity.y);
       vec3 tangentFlow=fluid-raw*dot(fluid,raw);
       float roofMotion=smoothstep(.17,.82,vInner);
       vec3 drift=mix(fluid,tangentFlow+raw*clamp(dot(vSurfaceVelocity,raw),-8.,8.),roofMotion);
       drift=clamp(drift,vec3(-8.),vec3(8.));
     `)
     .replace('vec3 wide=vec3(w.x,w.yz),mid=vec3(m.x,m.yz),small=vec3(s.x,s.yz);',`
       // Directional streaks are filtered over a short local distance,
       // never a rotation of absolute world coordinates.
       float aligned=smoothstep(.10,.65,current.b)*nearFade;
       vec3 flowDir=normalize(tangentFlow+vec3(.0001,0.,.0001));
       vec4 alongFlow=mix(volumeGrad((q1-.46*flowDir)*2.12*axis),volumeGrad((q2-.46*flowDir)*2.12*axis),blendFlow);
       m=mix(m,.5*(m+alongFlow),aligned*.82);
       vec3 wide=vec3(w.x,w.yz),mid=vec3(m.x,m.yz),small=vec3(s.x,s.yz);
     `);
 }
 // The sunlit wedge has a luminous blue-green face, with the
 // reflected sky, cross-flow ripples and real entrained air kept distinct.
 // Modulate transmission by actual measured thickness and slope; the
 // open water and the deep hollow stay blue rather than using a flat tint.
 if(data.swell==='aframe'&&optical&&long&&smoothMotion){
   shader.fragmentShader=shader.fragmentShader
     .replace('vec3 deep=vec3(.004,.052,.12),blue=vec3(.008,.20,.34),teal=vec3(.012,.58,.46);',
       'vec3 deep=vec3(.004,.069,.15),blue=vec3(.009,.24,.39),teal=vec3(.018,.70,.59);')
     .replace('water*=.82+.22*wide.x+.15*mid.x+.10*small.x*nearFade;',
       'float greenFace=wall*(.32+.68*crest)*(.42+.58*exp(-max(.05,vDepth)*.22));water=mix(water,vec3(.009,.44,.43),greenFace*(.36+.24*lightThrough));water*=.82+.22*wide.x+.17*mid.x+.13*small.x*nearFade;')
     .replace('vec3(.022,.24,.30),vec3(.035,.48,.42)',
       'vec3(.016,.24,.29),vec3(.035,.52,.46)')
     // Keep the continuous advected wave detail, adding fine capillary
     // curvature where its projected wavelength is actually resolvable.
     .replace('float pix=max(length(dFdx(p)),length(dFdy(p)));',
       mobile?'float pix=max(length(dFdx(p)),length(dFdy(p)));vec4 capillary=vec4(0.);':'float pix=max(length(dFdx(p)),length(dFdy(p)));vec4 capillary=volumeGrad(q1*11.2*vec3(1.1,1.15,.84));')
     .replace('.045*s.yzw*axis*nearFade*(1.-smoothstep(.035,.14,pix));',
       '.075*s.yzw*axis*nearFade*(1.-smoothstep(.028,.11,pix))+.026*capillary.yzw*fineFade*(1.-smoothstep(.018,.065,pix));')
     .replace('float rough=.145+.12*small.x+.07*(1.-nearFade);',
       'float rough=.115+.12*small.x+.07*(1.-nearFade);')
     // Bubble coverage is still supplied by measured foam. Distinguish
     // white froth from the colored highlight, including where the lip
     // actually lands beside (rather than on top of) an open pocket.
     .replace('current.a*1.62*vGround*(1.-.87*vPocket)',
       'current.a*2.35*(.45+.55*vGround)*(1.-.85*vPocket)')
     .replace('float foam=smoothstep(.16,.72,aeration);','float foam=smoothstep(.135,.69,aeration);')
     .replace('vec3(1.70)','vec3(1.52)')
     // Sunlight passing through an actual overhanging sheet: sea-green
     // transmission in the thin ceiling, dark water below it, and a
     // measured thickness gradient instead of the old blue wash.
     .replace('vec3 deep=vec3(.004,.069,.15),blue=vec3(.009,.24,.39),teal=vec3(.018,.70,.59);',
       'vec3 deep=vec3(.003,.046,.056),blue=vec3(.008,.22,.19),teal=vec3(.028,.69,.48);')
     .replace('vec3(.009,.44,.43),greenFace*(.36+.24*lightThrough)',
       'vec3(.009,.37,.29),greenFace*(.44+.24*lightThrough)')
     .replace('vec3(.016,.24,.29),vec3(.035,.52,.46)',
       'vec3(.012,.19,.15),vec3(.045,.43,.32)')
     .replace('float enclosure=clamp(max(vInner,vPocket*(.42+.52*wall)),0.,1.);',`
       float enclosure=clamp(max(vInner,vPocket*(.42+.52*wall)),0.,1.);
       float sheet=smoothstep(.025,.98,vInner);
       float thickness=max(.065,vDepth);
       // The baked lip depth is a *vertical* water-column thickness.
       // Convert it to a local normal thickness for oblique sunlight;
       // a thin curled sheet must transmit much more light than the
       // massive crest behind it. Do not paint a constant green roof.
       float normalThickness=thickness*mix(1.,max(.28,abs(raw.y)),sheet);
       float sunPath=normalThickness/max(.36,abs(dot(raw,sun)));
       // Spectral Beer–Lambert extinction and single-scattering proxy.
       // Suspended air increases scattering at a breaking crest, while
       // the water preferentially absorbs longer red wavelengths.
       float bubblesInWater=clamp(vSurf.x*.37,0.,.65);
       vec3 absorb=vec3(1.35,.33,.21),scatter=vec3(.13,.25,.28)+bubblesInWater*vec3(.56,.58,.58);
       vec3 extinction=absorb+scatter;
       vec3 transmission=exp(-extinction*sunPath);
       float mu=clamp(dot(eye,-sun),-1.,1.);
       float g=.38;
       float phaseHG=(1.-g*g)/pow(max(.12,1.+g*g-2.*g*mu),1.5);
       vec3 inScatter=(scatter/extinction)*(1.-transmission)*(.33+.26*phaseHG);
       float upper=smoothstep(.50,3.35,p.y)*(.60+.40*wall);
       float roofGlow=max(sheet*.94,upper*.82)*(.54+.46*lightThrough);
       vec3 litSheet=vec3(.014,.105,.084)+transmission*vec3(.30,.80,.63)*(.43+.57*lightThrough)+inScatter*vec3(.60,.95,.88);
       water=mix(water,litSheet,roofGlow*.87);
       float under=vPocket*(1.-max(sheet,upper));
       water*=1.-under*.27;
       // Fine stretched highlights follow the overturning direction,
       // modulated by the measured foam and thickness fields.
       float silk=smoothstep(.38,.85,mid.x*.70+small.x*.30);
       float taut=(.24+.76*smoothstep(.0,.68,1.-normalThickness*.46))*roofGlow*nearFade;
       water*=1.+taut*(.48*(silk-.5)+.18*(wide.x-.5));
       water+=vec3(.034,.14,.10)*silk*taut;
     `)
     // A spatially varying axis multiplied by absolute world position
     // compresses dozens of noise periods into the roof/face transition.
     // Fixed metric coordinates keep real moving detail continuous.
     .replace('vec3 axis=vec3(1.08,1.10,1.-.24*current.b);',
       'vec3 axis=vec3(.78,.90,1.42);')
     // The 2D advected foam is a surface field on the lower water skin.
     // Never project it up the vertical face or across the air cavity.
     .replace('float froth=clamp(max(vSurf.x,current.a*2.35*(.45+.55*vGround)*(1.-.85*vPocket))+wakeFoam*1.05+',
       'float froth=clamp(max(vSurf.x*(1.-.75*max(sheet,upper)*smoothstep(.06,.72,vDepth)),current.a*2.35*(.45+.55*vGround)*(1.-.85*vPocket)*smoothstep(.25,.74,raw.y)*(1.-.96*sheet))+wakeFoam*1.05+')
     .replace('float foamPatch=mix(mix(brush(fuv*3.9),brush(fuv2*3.9),blendFlow),mottling,.22),clump=mix(mix(brush(fuv*12.6+foamPatch*.6),brush(fuv2*12.6+foamPatch*.6),blendFlow),micro,.26);',
       'float foamPatch=mix(mix(mix(brush(fuv*3.9),brush(fuv2*3.9),blendFlow),mottling,.22),mix(mid.x,mottling,.48),sheet),clump=mix(mix(mix(brush(fuv*12.6+foamPatch*.6),brush(fuv2*12.6+foamPatch*.6),blendFlow),micro,.26),mix(small.x,micro,.42),sheet);')
     .replace('float bubbles=mix(brush(fuv*31.+clump*.5),.5,1.-fineFade),grain=mix(brush(fuv*65.),.5,1.-fineFade);',
       'float bubbles=mix(mix(brush(fuv*31.+clump*.5),micro,sheet),.5,1.-fineFade),grain=mix(brush(fuv*65.),.5,1.-fineFade);')
     .replace('vec3 whitewater=mix(vec3(.34,.52,.61),vec3(.99,.995,1.),light);',
       'vec3 whitewater=mix(vec3(.27,.43,.46),vec3(.93,.97,.98),light);')
     // Entrained air has a porous, cellular structure at the real foam
     // edge. Strong foam remains white but the churn has blue shadowed
     // bubble valleys instead of a smooth solid white sheet.
     .replace('float pores=smoothstep(.55,.82,clump*.62+bubbles*.38);',
       'float pores=smoothstep(.49,.79,clump*.55+bubbles*.45);')
     .replace('foam*=1.-pores*.55*(1.-smoothstep(.66,1.21,froth));',
       'foam*=1.-pores*(.63*(1.-smoothstep(.66,1.21,froth))+.18*nearFade);')
     .replace('whitewater*=.84+.16*smoothstep(-.55,.85,norm.y);',
       'float bubbleRelief=clamp(.64+.28*clump+.21*bubbles+.12*(grain-.5),.67,1.12);whitewater*=bubbleRelief*(.82+.18*smoothstep(-.55,.85,norm.y));')
     // Broken highlight from the luminous opposing wall, plus resolved
     // filaments. Keep narrow sun glints outside the barrel and avoid
     // bright specular stripes in the dark air pocket.
     .replace('water+=vec3(.034,.14,.10)*silk*taut;',
       'water+=vec3(.034,.14,.10)*silk*taut;water*=1.+nearFade*(.27*(mid.x-.5)+.16*(small.x-.5))*(.55+.45*wall);')
     .replace('vec3 reflectedLight=mix(skyReflection(reflected),interiorReflection,enclosure*.92);',
       'vec3 reflectedLight=mix(skyReflection(reflected),interiorReflection,enclosure*.90);reflectedLight+=vec3(.035,.12,.10)*enclosure*nearFade*smoothstep(.49,.82,mid.x*.65+small.x*.35)*pow(1.-ndv,2.);');
 }
 // Sub-grid geometry, not a new wave model. The VOF mesh stays canonical
 // for collision and the camera. Continuous normal displacement adds
 // wind chop and wrinkled sheet silhouettes, with a hard centimetre cap.
 if(smoothMotion&&optical&&long){
   shader.vertexShader=shader.vertexShader
     .replace('attribute vec3 motionPrev,motionNext;','uniform float time;attribute vec3 motionPrev,motionNext;')
     .replace('n=normal;',`n=normal;
       vec3 baseN=normalize(normal);
       float contactFade=smoothstep(1.25,3.2,length(p-rider));
       float lensFade=smoothstep(1.0,2.4,length(p-cameraPosition));
       float depthFade=smoothstep(.09,.40,waterDepth);
       float edgeFade=smoothstep(.18,.85,edge);
       float wrinkleGain=contactFade*lensFade*depthFade*edgeFade;
       // A 2–4 metre travelling ripple spectrum on the resolved mesh.
       // Fine capillary scales remain in the filtered fragment normals.
       vec3 k1=vec3(2.65,1.35,.78),k2=vec3(-.95,2.25,2.08),k3=vec3(3.8,-.65,1.42);
       float r1=dot(k1,p)+time*2.1,r2=dot(k2,p)-time*1.55,r3=dot(k3,p)+time*2.8;
       float a1=.025,a2=.013,a3=.007;
       float wrinkle=(a1*sin(r1)+a2*sin(r2)+a3*sin(r3))*wrinkleGain;
       p+=baseN*wrinkle;
       vec3 gradient=wrinkleGain*(a1*cos(r1)*k1+a2*cos(r2)*k2+a3*cos(r3)*k3);
       n=normalize(baseN-gradient+baseN*dot(baseN,gradient));`);
 }
 const railWake=makeRailWake(data,THREE);
 shader.uniforms.railTrace={value:railWake.texture};
 shader.uniforms.railTraceBounds={value:railWake.bounds};
 shader.fragmentShader=shader.fragmentShader
   .replace('uniform vec3 rider;','uniform vec3 rider;uniform sampler2D railTrace;uniform vec4 railTraceBounds;')
   .replace('1.-exp(-.000041*d*d)','1.-exp(-.000012*d*d)')
   .replace('float froth=clamp(',`
     vec2 traceUV=(vec2(p.x,-p.z)-railTraceBounds.xy)*railTraceBounds.zw;
     float traceEdge=smoothstep(0.,.045,min(min(traceUV.x,traceUV.y),min(1.-traceUV.x,1.-traceUV.y)));
     float persistentWake=texture2D(railTrace,traceUV).r*traceEdge*vGround;
     wakeFoam=max(wakeFoam*.82,persistentWake*1.24);
     float froth=clamp(`);
 const initialFlow=shader.uniforms.flowMap.value;
 const mesh=new THREE.Mesh(new THREE.BufferGeometry(),shader);mesh.frustumCulled=false;scene.add(mesh);
 const mat=shader.clone();mat.uniforms=shader.uniforms;mat.polygonOffset=smoothMotion;mat.polygonOffsetFactor=1;mat.polygonOffsetUnits=2;
 const edgeMesh=new THREE.Mesh(new THREE.BufferGeometry(),mat);edgeMesh.frustumCulled=false;scene.add(edgeMesh);
 let sea=null,active=null,bins=[],positions=null,indices=null,stamp=0,marked=null,flowTexture=null,flowPrevious=null,flowNext=null,activeIndex=0;
 const bounds=data.bounds.map((x,i)=>i<2?CFDWave.worldX(x):CFDWave.worldZ(x));
 const [x0,x1,z0,z1]=bounds,BS=.32*CFDWave.scale,nx=Math.ceil((x1-x0)/BS),nz=Math.ceil((z1-z0)/BS);
 const ray=new THREE.Ray(),A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),P=new THREE.Vector3();
 const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
 const textureCache=new Map(),texturePool=[];
 let edgeLayout=null;
 // One streaming mesh buffer per physical recording. The topology is
 // still exactly the saved frame, but WebGL needn't destroy/recreate
 // all attributes and index buffers ten times per second.
 const reusable=optical&&long&&smoothMotion&&data.frames.every(f=>f.normals?.length===f.n*3);
 let pool=null;
 function makePool(){
   const maxN=Math.max(...data.frames.map(f=>f.n)),maxI=Math.max(...data.frames.map(f=>f.ix.length)),g=new THREE.BufferGeometry();
   const attr=(n,size,Type=Float32Array,normalized=false)=>{
     const a=new THREE.BufferAttribute(new Type(maxN*size),size,normalized);a.setUsage(THREE.DynamicDrawUsage);g.setAttribute(n,a);return a;
   };
   attr('position',3);attr('surf',2);attr('flowUV',2);attr('inner',1);attr('ground',1);attr('crestQ',1);
   attr('waterDepth',1);attr('openPocket',1);attr('motionPrev',3,Int16Array);attr('motionNext',3,Int16Array);attr('normal',3,Int8Array,true);
   const index=new THREE.BufferAttribute(new Uint32Array(maxI),1);index.setUsage(THREE.DynamicDrawUsage);g.setIndex(index);
   mesh.geometry.dispose();mesh.geometry=g;marked=new Uint32Array(maxI/3);
   return {g,a:g.attributes,index};
 }
 function upload(a,count){a.updateRange.offset=0;a.updateRange.count=count;a.needsUpdate=true;}

 function lookup(x,z){return clamp(Math.floor((z-z0)/BS),0,nz-1)*nx+clamp(Math.floor((x-x0)/BS),0,nx-1)}
 function geometry(pos,ix,foams,flows,inside,ground,f=null,depth=null,pocket=null){
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));
   g.setAttribute('surf',new THREE.BufferAttribute(foams,2));g.setAttribute('flowUV',new THREE.BufferAttribute(flows,2));
   g.setAttribute('inner',new THREE.BufferAttribute(inside,1));g.setAttribute('ground',new THREE.BufferAttribute(ground,1));
   g.setAttribute('crestQ',new THREE.BufferAttribute(new Float32Array(pos.length/3),1));
   if(optical)g.setAttribute('waterDepth',new THREE.BufferAttribute(depth||new Float32Array(pos.length/3).fill(3.0),1));if(optical&&long)g.setAttribute('openPocket',new THREE.BufferAttribute(pocket||new Float32Array(pos.length/3),1));
   if(smoothMotion){
    const move=arr=>new THREE.BufferAttribute(arr||new Int16Array(pos.length),3);
    g.setAttribute('motionPrev',move(f?.motionPrev));g.setAttribute('motionNext',move(f?.motionNext));
   }g.setIndex(new THREE.BufferAttribute(ix,1));
   if(f?.normals&&f.normals.length===pos.length)g.setAttribute('normal',new THREE.BufferAttribute(f.normals,3,true));else g.computeVertexNormals();
   return g;
 }
 function setFrame(f){
  if(active===f)return;active=f;
  activeIndex=data.frames.indexOf(f);
  function updateTexture(frame,texture){
    const v=frame.velocity,N=v.nx*v.nz;
    if(!texture||texture.image.width!==v.nx||texture.image.height!==v.nz){
      if(texture)texture.dispose();
      texture=new THREE.DataTexture(new Uint8Array(N*4),v.nx,v.nz,THREE.RGBAFormat);
      texture.magFilter=texture.minFilter=THREE.LinearFilter;texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;
    }
    const buf=texture.image.data;
    for(let j=0;j<v.nz;j++){
      const z=optical?0:CFDWave.worldZ(v.z+j*v.step),row=optical?null:CFDWave.fieldRow(data,frame,z);
      for(let i=0;i<v.nx;i++){
       const index=j*v.nx+i,q=index*4,k=index*5,x=optical?0:CFDWave.worldX(v.x+i*v.step);
       buf[q]=Math.round(255*clamp(.5+v.values[k+1]*.001*CFDWave.timeScale/(measuredFlow?24:12)));
       buf[q+1]=Math.round(255*clamp(.5+v.values[k+3]*.001*CFDWave.timeScale/(measuredFlow?24:12)));
       // The directional streak channel is the same forward component
       // used for rider carry, not every velocity in the shoreward surge.
       // Keep RG signed flow untouched; B now emphasizes oblique +Z flow.
       const ux=v.values[k+1]*.001*CFDWave.timeScale,uz=v.values[k+3]*.001*CFDWave.timeScale;
       const side=clamp((uz/(Math.abs(ux)+.30)-.12)/.79);
       buf[q+2]=Math.round(255*clamp(measuredFlow?.5+v.values[k+2]*.001*CFDWave.timeScale/24:Math.max(0,uz)*side*side*(3-2*side)/(3*CFDWave.timeScale)));
       buf[q+3]=optical?(frame.foamMap?.[index]||0):Math.round(255*clamp(CFDWave.foamAt(data,row,x,z)));
      }
    }
    texture.needsUpdate=true;return texture;
  }
  if(f.velocity){
    const v=f.velocity;
    const oldFrame=data.frames[Math.max(0,activeIndex-1)],newFrame=data.frames[Math.min(data.frames.length-1,activeIndex+1)];
    // Adjacent frames reuse two of three velocity textures. Only update
    // the entering frame, rather than rebuilding all three on every tick.
    const needed=new Set(smoothMotion?[oldFrame,f,newFrame]:[f]);
    for(const [frame,tex] of textureCache)if(!needed.has(frame)){texturePool.push(tex);textureCache.delete(frame);}
    const textureFor=frame=>{
      let tex=textureCache.get(frame);
      if(!tex){tex=updateTexture(frame,texturePool.pop()||null);textureCache.set(frame,tex);}
      return tex;
    };
    flowTexture=textureFor(f);
    shader.uniforms.flowMap.value=flowTexture;shader.uniforms.flowBounds.value.set(CFDWave.worldX(v.x),CFDWave.worldZ(v.z),1/(v.step*CFDWave.scale*v.nx),1/(v.step*CFDWave.scale*v.nz));
    shader.uniforms.flowTexel.value.set(.5/v.nx,.5/v.nz);
    if(smoothMotion){flowPrevious=textureFor(oldFrame);flowNext=textureFor(newFrame);}
  }
  if(reusable&&!pool)pool=makePool();
  const n=f.n,alloc=(name,count)=>pool?pool.a[name].array.subarray(0,count):new Float32Array(count);
  const pos=alloc('position',n*3),ix=pool?pool.index.array.subarray(0,f.ix.length):new Uint32Array(f.ix.length);
  const foam=alloc('surf',n*2),flow=alloc('flowUV',n*2),inside=alloc('inner',n),ground=alloc('ground',n),depth=optical?alloc('waterDepth',n):null,pocket=optical&&long?alloc('openPocket',n):null;
  const edges=[];
  // Analytic scalar styling from the actual mesh and recorded collapse;
  // the water silhouette and the board height remain entirely CFD.
  const previous=data.frames[Math.max(0,data.frames.indexOf(f)-2)];
  // The optional baked byte channels are sampled from exactly the same
  // mesh/flow fields as the fallback loop below. They avoid tens of
  // thousands of repeated interpolations per changing mesh on phones.
  const look=optical&&long&&f.look&&Math.abs(data.lookScale-CFDWave.scale)<.0001?f.look:null;
  if(look){
    const S=CFDWave.scale,ox=CFDWave.worldX(0),oz=CFDWave.worldZ(0);
    for(let i=0;i<n;i++){
      const x=ox+S*f.p[i*3]*.001,y=S*f.p[i*3+1]*.001,z=oz+S*f.p[i*3+2]*.001,k=i*8;
      pos[i*3]=x;pos[i*3+1]=y;pos[i*3+2]=-z;
      const dy=(look[k+6]|look[k+7]<<8)*.001,c=look[k+1]/255;
      foam[i*2]=look[k]/255*1.9;foam[i*2+1]=c;inside[i]=look[k+2]/255;ground[i]=1-c;
      depth[i]=(look[k+4]|look[k+5]<<8)*.001;pocket[i]=look[k+3]/255;
      flow[i*2]=x+.45*dy;flow[i*2+1]=z;
      if(i%31===0&&foam[i*2]>.25)edges.push([x,y,-z,foam[i*2],long?Math.min(.95,dy):dy]);
    }
  }else for(let i=0;i<n;i++){
    const x=CFDWave.worldX(f.p[i*3]*.001),y=f.p[i*3+1]*.001*CFDWave.scale,z=CFDWave.worldZ(f.p[i*3+2]*.001),base=CFDWave.field(data,f,x,z,f.support);
    pos[i*3]=x;pos[i*3+1]=y;pos[i*3+2]=-z;
    const ap=CFDWave.field(data,f,x,z,f.aperture),old=CFDWave.field(data,previous,x,z,previous.aperture),dy=Math.max(0,y-base),impact=clamp((old-ap)*2.1)*clamp(old/.9);
    const collapse=sea.terminalFoam(x,z),crest=clamp(dy/.6),near=clamp(1-Math.abs(y-base)/.55);
    const v=CFDWave.velocity(f,x,z);
    const thin=f.aeration?f.aeration[i]/255:0;
    foam[i*2]=Math.min(1.9,.72*impact*near+.45*crest*clamp(Math.abs(v.uy)/2)+.9*collapse*near+thin*crest*.78);
    if(optical){
      const top=CFDWave.field(data,f,x,z,f.top);
      // Thickness of the actual overhanging water sheet above its air cavity.
      // Otherwise take a water-column optical depth below the riding surface.
      depth[i]=ap>.15&&dy>.12?Math.max(.08,top-base-ap):Math.max(.4,Math.min(4.8,base+3.5));
      // Aerated crest, not a painted band across the clean barrel face.
      foam[i*2]=long?Math.min(1.9,.55*impact*near*(1-clamp(ap/.7))+.18*crest*clamp(Math.abs(v.uy)/2)*clamp((1.5-depth[i])/1.25)+.12*collapse*near*(1-clamp(ap/.8))+thin*crest*.92*clamp((1.25-depth[i])/.85)):
         Math.min(1.9,.62*impact*near+.42*crest*clamp(Math.abs(v.uy)/2)+.26*collapse*near+thin*crest*1.05);
    }
    if(pocket)pocket[i]=clamp(ap/.9);foam[i*2+1]=crest;inside[i]=crest*clamp(ap/.8);ground[i]=1-crest;
    flow[i*2]=x+.45*dy;flow[i*2+1]=z;
    if(i%31===0&&foam[i*2]>.25)edges.push([x,y,-z,foam[i*2],long?Math.min(.95,dy):dy]);
  }
  // Whitewater is emitted where a recorded air cavity is closing,
  // not at a permanent cosmetic strip in the flats.
  for(let z=z0+.3;z<z1-.3;z+=.38){
    const row=sea.row(z),j=clamp(Math.round((CFDWave.rawZ(z)-data.bounds[2])/data.dz),0,previous.rows.length-1);
    const old=previous.rows[j],collapse=Math.max(0,old.ap-row.ap),power=clamp(collapse*.95);
    if(power>.08&&old.ap>.6){
      const x=CFDWave.worldX(row.impactX),y=sea.height(x,z);
      // A shrinking/moving roof is not necessarily a lip landing. On a
      // physical long wedge emit secondary contact spray only where
      // the lower and upper water skins have actually reunited.
      if(!long||row.closure>.24&&sea.aperture(x,z)<.55){
        for(const dx of [0,.34,.8])edges.push([x+dx,y+.08,-z,power*(1-.35*dx)*(long?.60:1),2.4]);
      }
    }
  }
  // Local impact emitters coincide with the measured disappearing air
  // cavity. Source momentum is the recorded water-side velocity, not a
  // uniform plume at the same position every frame.
  if(optical&&f.impactMap&&f.velocity){
    const v=f.velocity;
    for(let j=1;j<v.nz-1;j+=2)for(let i=1;i<v.nx-1;i+=2){
      const k=j*v.nx+i,source=(f.lipImpactMap||f.impactMap)[k]/255,reflected=f.wallImpactMap?.[k]/255||0;
      if(source<.24&&reflected<.24)continue;
      const x=CFDWave.worldX(v.x+i*v.step),z=CFDWave.worldZ(v.z+j*v.step);
      if(x<x0||x>x1||z<z0||z>z1)continue;
      const y=CFDWave.field(data,f,x,z,f.support),k5=k*5,ux=v.values[k5+1]*.001*CFDWave.timeScale,uy=v.values[k5+2]*.001*CFDWave.timeScale,uz=v.values[k5+3]*.001*CFDWave.timeScale;
      if(source>=.24){
        const impact=clamp(source*.95+.08*Math.abs(uy),.15,1.2);
        edges.push([x,y+.07,-z,impact,2.7,ux,uy,-uz]);
      }
      if(reflected>=.24){
        // Secondary wall splash travels with reflected current; never use
        // the energetic lip-contact mist tier for this source.
        const strength=clamp(reflected*.68+.04*Math.abs(uy),.15,.82);
        edges.push([x,y+.07,-z,strength,1.4,ux,uy,-uz]);
      }
    }
  }
  // Resolved disconnected droplets from the actual VOF water phase.
  // GPU spray receives these real locations; no separate wave geometry.
  if(f.droplets)for(let i=0;i<f.droplets.length;i+=4){
    const x=CFDWave.worldX(f.droplets[i]*.001),y=f.droplets[i+1]*.001*CFDWave.scale,z=CFDWave.worldZ(f.droplets[i+2]*.001);
    const v=long?CFDWave.velocity(f,x,z):null;
    edges.push([x,y,-z,clamp(f.droplets[i+3]*.004,.2,1.5),long?1.7:2.4,v?.ux||0,v?.uy||0,-(v?.uz||0)]);
  }
  // Coordinate reflection z -> -z reverses winding.
  for(let i=0;i<ix.length;i+=3){ix[i]=f.ix[i];ix[i+1]=f.ix[i+2];ix[i+2]=f.ix[i+1];}
  if(pool){
    for(const name of ['motionPrev','motionNext']){
      const out=pool.a[name].array,src=f[name];if(src)out.set(src,0);else out.fill(0,0,n*3);
    }
    pool.a.normal.array.set(f.normals,0);
    for(const [name,a] of Object.entries(pool.a))if(name!=='crestQ')upload(a,n*a.itemSize);
    upload(pool.index,ix.length);pool.g.setDrawRange(0,ix.length);
  }else{
    mesh.geometry.dispose();mesh.geometry=geometry(pos,ix,foam,flow,inside,ground,f,depth,pocket);
    marked=new Uint32Array(ix.length/3);
  }
  positions=pos;indices=ix;
  // Reuse the same compact exact-triangle spatial index as physics;
  // no second array-of-arrays rebuild on every mobile playback frame.
  bins=CFDWave.triangleBins(data,f);
  // The far-field sea is one stitched grid with a hole for the CFD
  // surface. Match the measured open-boundary heights and overlap a few
  // centimetres beneath its perimeter to prevent empty pixels.
  const rows=[[],[],[],[]];
  for(let i=0;i<n;i++){
    const x=pos[i*3],y=pos[i*3+1],z=-pos[i*3+2];
    if(Math.abs(x-x0)<.065)rows[0].push([z,y]);
    if(Math.abs(x-x1)<.065)rows[1].push([z,y]);
    if(Math.abs(z-z0)<.065)rows[2].push([x,y]);
    if(Math.abs(z-z1)<.065)rows[3].push([x,y]);
  }
  for(const row of rows)row.sort((a,b)=>a[0]-b[0]);
  function edgeHeight(row,t){if(!row.length)return 0;let lo=0,hi=row.length-1;
    while(hi-lo>1){let k=(lo+hi)>>1;if(row[k][0]<t)lo=k;else hi=k}
    const a=row[lo],b=row[hi],f=clamp((t-a[0])/Math.max(.000001,b[0]-a[0]));return a[1]+(b[1]-a[1])*f}
  // The stitched surrounding sea has a fixed topology for the life
  // of a swell. Reuse its buffers; only the boundary water height varies.
  if(!edgeLayout){
    const p=[],q=[],f2=[],f3=[],i2=[],g2=[],coords=[];
    const seq=(a,b,h)=>Array.from({length:h},(_,i)=>a+(b-a)*i/(h-1));
    const xx=[-140,-70,-35,x0-10,x0-5,x0-4,x0-3,x0-2,x0-1,x0-.5,x0-.16,...seq(x0+.06,x1-.06,mobile?90:135),x1+.16,x1+.5,x1+1,x1+2,x1+3,x1+4,15].filter((x,i,a)=>i===0||x>a[i-1]);
    const zz=[-100,-50,z0-10,z0-5,z0-4,z0-3,z0-2,z0-1,z0-.5,z0-.16,...seq(z0+.06,z1-.06,mobile?86:130),z1+.16,z1+.5,z1+1,z1+2,z1+3,z1+4,z1+10,z1+30,230];
    const sx=xx.length,sz=zz.length,map=new Int32Array(sx*sz).fill(-1);
    const used=new Uint8Array(sx*sz);
    for(let j=0;j<sz-1;j++)for(let i=0;i<sx-1;i++){if(xx[i]>=x0+.05&&xx[i+1]<=x1-.05&&zz[j]>=z0+.05&&zz[j+1]<=z1-.05)continue;const k=j*sx+i;used[k]=used[k+1]=used[k+sx]=used[k+sx+1]=1;}
    for(let j=0;j<sz;j++)for(let i=0;i<sx;i++){if(!used[j*sx+i])continue;const x=xx[i],z=zz[j];map[j*sx+i]=p.length/3;coords.push(x,z);p.push(x,0,-z);f2.push(0,0);f3.push(x,z);i2.push(0);g2.push(1);}
    for(let j=0;j<sz-1;j++)for(let i=0;i<sx-1;i++){
      if(xx[i]>=x0+.05&&xx[i+1]<=x1-.05&&zz[j]>=z0+.05&&zz[j+1]<=z1-.05)continue;
      const k=j*sx+i,a=map[k],b=map[k+1],c=map[k+sx],d=map[k+sx+1];q.push(a,b,c,c,b,d);
    }
    edgeMesh.geometry.dispose();edgeMesh.geometry=geometry(Float32Array.from(p),Uint32Array.from(q),Float32Array.from(f2),Float32Array.from(f3),Float32Array.from(i2),Float32Array.from(g2));
    edgeLayout={coords:Float64Array.from(coords),pos:edgeMesh.geometry.attributes.position.array};
  }
  const {coords,pos:ep}=edgeLayout;
  for(let i=0,j=0;i<coords.length;i+=2,j+=3){
    const x=coords[i],z=coords[i+1],dx=Math.max(0,x0-x,x-x1),dz=Math.max(0,z0-z,z-z1),d=Math.max(dx,dz);
    const sideX=x<x0?0:1,sideZ=z<z0?2:3;
    let edge;
    if(d>0){const w=dx+dz;edge=(edgeHeight(rows[sideX],z)*dx+edgeHeight(rows[sideZ],x)*dz)/Math.max(.00001,w);const t=clamp(d/4);edge*=1-t*t*(3-2*t);}
    else edge=sea.height(x,z);
    ep[j+1]=edge-.018;
  }
  edgeMesh.geometry.attributes.position.needsUpdate=true;edgeMesh.geometry.computeVertexNormals();
  active.sprayEdges=edges;
 }
 function covers(x,z){return x>=x0&&x<=x1&&z>=z0&&z<=z1}
 function hit(from,to,allHits,endMargin=.055){
  if(!positions)return false;
  const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z,len=Math.hypot(dx,dy,dz);
  if(len<.01)return false;
  ray.origin.copy(from);ray.direction.set(dx/len,dy/len,dz/len);
  const p=positions,ix=indices,limit=(len-endMargin)*(len-endMargin);
  const minX=Math.min(from.x,to.x)-.0001,maxX=Math.max(from.x,to.x)+.0001;
  const minY=Math.min(from.y,to.y)-.0001,maxY=Math.max(from.y,to.y)+.0001;
  const minZ=Math.min(-from.z,-to.z)-.0001,maxZ=Math.max(-from.z,-to.z)+.0001;
  if(maxX<x0||minX>x1||maxZ<z0||minZ>z1)return false;
  stamp++;if(stamp>0xfffffffe){marked.fill(0);stamp=1}
  const ax=from.x,az=-from.z,vz=-dz,ex=.0001;
  const i0=Math.max(0,Math.floor((minX-x0)/BS)),i1=Math.min(nx-1,Math.floor((maxX-x0)/BS));
  const j0=Math.max(0,Math.floor((minZ-z0)/BS)),j1=Math.min(nz-1,Math.floor((maxZ-z0)/BS));
  // Each exact triangle is binned into every overlapping XZ cell. Walk
  // only cells intersected by the finite ray segment, including both
  // cells when travelling exactly on a shared boundary. The old 3x3
  // neighborhood revisited up to nine cells at every .37m sample.
  for(let j=j0;j<=j1;j++){
    let zt0=0,zt1=1;
    const zl=z0+j*BS-ex,zh=zl+BS+2*ex;
    if(Math.abs(vz)>1e-12){const a=(zl-az)/vz,b=(zh-az)/vz;zt0=Math.max(0,Math.min(a,b));zt1=Math.min(1,Math.max(a,b));if(zt0>zt1)continue;}
    else if(az<zl||az>zh)continue;
    for(let i=i0;i<=i1;i++){
      const xl=x0+i*BS-ex,xh=xl+BS+2*ex;
      if(Math.abs(dx)>1e-12){const a=(xl-ax)/dx,b=(xh-ax)/dx;if(Math.max(zt0,Math.min(a,b))>Math.min(zt1,Math.max(a,b)))continue;}
      else if(ax<xl||ax>xh)continue;
      const cell=j*nx+i;
      for(let k=bins.offsets[cell];k<bins.offsets[cell+1];k++){
        const q=bins.refs[k]*(bins.stride||1),id=q/3;if(marked[id]===stamp)continue;marked[id]=stamp;
        const a=ix[q]*3,b=ix[q+1]*3,c=ix[q+2]*3;
        if(Math.max(p[a+1],p[b+1],p[c+1])<minY||Math.min(p[a+1],p[b+1],p[c+1])>maxY)continue;
        A.set(p[a],p[a+1],p[a+2]);B.set(p[b],p[b+1],p[b+2]);C.set(p[c],p[c+1],p[c+2]);
        if(ray.intersectTriangle(A,B,C,false,P)&&from.distanceToSquared(P)<limit){if(!allHits)return true;allHits.push(P.y);}
      }
    }
  }return false;
 }
 const update=(r,time)=>{
  sea=r.sea;setFrame(sea.frame);railWake.update(r);shader.uniforms.time.value=time;shader.uniforms.rider.value.set(r.x,r.y,-r.z);shader.uniforms.travel.value=r.vx/Math.max(4,r.speed);
  if(smoothMotion){
    const rawTime=sea.time/CFDWave.timeScale,neighbour=rawTime<active.time?data.frames[Math.max(0,activeIndex-1)]:data.frames[Math.min(data.frames.length-1,activeIndex+1)];
    const delta=neighbour.time-active.time,alpha=delta?clamp(Math.abs((rawTime-active.time)/delta),0,.5):0;
    shader.uniforms.frameMotion.value=delta<0?-alpha:alpha;
    shader.uniforms.flowBlend.value=alpha;shader.uniforms.flowNeighbour.value=delta<0?flowPrevious:flowNext;
  }
  const local=sea.sample(r.x,r.z);shader.uniforms.wakeSlope.value=clamp((local.sx*r.vx+local.sz*r.vz)/Math.max(4,Math.abs(r.vz)),-1.6,1.6);shader.uniforms.wake.value=r.air||r.crash?0:r.phase==='paddle'?.16:1;
  return sea.finished(r.x,r.z)?[]:active.sprayEdges||[];
 };
 update.rayBlocked=(from,to,allHits,endMargin)=>hit(from,to,allHits,endMargin);
 update.pointAir=p=>{
   if(!covers(p.x,-p.z))return !sea||p.y>sea.height(p.x,-p.z);
   const ys=[];hit(p,p.clone().add(new THREE.Vector3(0,25,0)),ys,.008);ys.sort((a,b)=>a-b);let n=0,last=-Infinity;for(let y of ys)if(y-last>.014){n++;last=y}return n%2===0;
 };
 update.dry=p=>[-.12,0,.12].every(x=>update.pointAir(p.clone().add(new THREE.Vector3(x,-.14,0))));
 update.shelfAt=z=>{const row=sea.row(z);return {front:CFDWave.worldX(row.endX),top:row.top*CFDWave.scale,alpha:clamp(row.ap)}};
 update.pocketAt=z=>{const row=sea.row(z);return {x:CFDWave.worldX(row.mid),floor:row.lower*CFDWave.scale,roof:row.roof*CFDWave.scale,width:row.width*CFDWave.scale,alpha:clamp(row.ap)}};
 update.keepVisible=()=>{};
 update.mesh=mesh;
 update.dispose=()=>{
   scene.remove(mesh,edgeMesh);mesh.geometry.dispose();edgeMesh.geometry.dispose();
   railWake.texture.dispose();shader.dispose();mat.dispose();const textures=new Set([initialFlow,...textureCache.values(),...texturePool]);for(const t of textures)if(t)t.dispose();textureCache.clear();texturePool.length=0;edgeLayout=null;
   active=sea=positions=indices=bins=marked=null;data=null;
 };
 return update;
}
