// A deeper, low chase view tracks the player without tracking trick rotation.
// It searches the actual folded-water triangles for a clear line of sight.
function cameraShore(r){return r.sea.shoreLimit?.()??15;}
function desiredChase(r,aspect,yaw,dt,surface,previous,anchors){
  if(r.sea.cfd&&!r.crash&&!r.air&&!r.backflipRecovery)return stableRailChase(r,aspect,yaw,dt,surface,previous,anchors);
  const V=(x,y,z)=>new THREE.Vector3(x,y,z),sea=r.sea,portrait=aspect<1;
  const invertExtent=r.air&&r.airTrick==='invert'?(r.airStyle||0):0;
  const recoveryExtent=r.backflipRecovery?.8*Math.min(1,r.backflipRecovery/.25):0;
  const flipExtent=r.air&&r.airTrick==='backflip'?.45*Math.sin(Math.PI*Surf.clamp(r.trickProgress||0)):0;
  const framingExtent=Math.max(invertExtent,recoveryExtent,flipExtent);
  const narrow=portrait?Math.max(0,.66-aspect):0;
  const baseBack=(r.inTube?2.37:2.17)+(portrait?.17+narrow*2.0:0)+Math.min(.75,r.height*.23)+.55*framingExtent;
  // Follow the measured oblique barrel axis, rather than trailing at
  // a fixed world-Z offset. When the crest is diagonal the old camera
  // sat against the inside wall and looked out through the side of a
  // long triangular lip. Keep the camera on the same cross-crest trim
  // line as the rider, reading the oval opening ahead.
  const crestTrail=sea.ridge(r.z-baseBack)-sea.ridge(r.z);
  const baseSide=r.inTube?Surf.clamp(crestTrail+.10,.66,2.65):.67-Surf.clamp(yaw,-.65,.65)*.19;
  const baseHeight=(r.inTube?.84:1.04)+Math.min(.45,r.height*.20);
  const tubeOff=Surf.clamp(r.x-sea.ridge(r.z),1.95,3.55);
  const tubeLook=(z,bias=0)=>{
    const pocket=surface.pocketAt?.(z);
    return pocket&&pocket.width>1.3&&pocket.roof-pocket.floor>.8?
      pocket.x+bias:sea.ridge(z)+tubeOff+bias;
  };
  const subject=V(r.x,r.y+.35,-r.z+.05);
  const points=anchors&&anchors.length?anchors:[subject,V(r.x,r.y+.28,-r.z-.50),V(r.x,r.y+.22,-r.z+.27),V(r.x-.18,r.y+.19,-r.z),V(r.x+.18,r.y+.19,-r.z)];
  const aheadZ=r.z+4.3,aheadX=r.inTube?tubeLook(aheadZ,.25):r.x+Surf.clamp(r.vx*.16,-.5,.7);
  const ahead=V(aheadX,sea.height(aheadX,aheadZ)+.55,-aheadZ);
  // Readability of the next section, not just a single ray to the rider.
  // Look through the breaking mouth into a 3-D window down the line.
  const viewWindow=[];
  for(const [dx,dy] of [[.4,1.25],[1.7,1.65],[3.1,.85]]){
    const z=r.z+7.0,x=Math.min(cameraShore(r)-1.1,r.inTube?tubeLook(z,dx*.62):r.x+dx);
    viewWindow.push(V(x,sea.height(x,z)+dy,-z));
  }
  // Collision checks are made against the folded mesh, not the heightmap
  // alone. Additionally reject a camera if the first 0.32 m of its optical
  // cone collides with the water (a close crest can otherwise fill the view).
  const legal=p=>p.x<cameraShore(r)-.65&&p.y>sea.height(p.x,-p.z)+.25&&surface.dry(p);
  const coreIndices=anchors&&anchors.length>18?[0,1,2,3,8,9,10,11,12,13]:points.map((_,i)=>i);
  const coreSet=new Set(coreIndices),airPoints=points.map(p=>surface.pointAir?surface.pointAir(p):true);
  const blocks=p=>{
    let total=0,core=0,visible=0,coreTotal=0;
    for(let i=0;i<points.length;i++)if(surface.rayBlocked(p,points[i])){
      total++;if(coreSet.has(i))coreTotal++;if(airPoints[i]){visible++;if(coreSet.has(i))core++;}
    }
    return {total,core,visible,coreTotal};
  };
  const aimZ=r.z+2.35-1.04*framingExtent;
  const nearAim=V(r.inTube?tubeLook(aimZ,.12):r.x,r.y+.58-.40*framingExtent,-aimZ);
  function clearCone(p,aim=nearAim){
    const dir=aim.clone().sub(p).normalize(),right=V(dir.z,0,-dir.x).normalize();
    const up=right.clone().cross(dir).normalize();
    const end=p.clone().addScaledVector(dir,.30);
    const spread=portrait?.20:.245;
    for(const [x,y] of [[0,0],[-spread,0],[spread,0],[0,.16],[0,-.16]])
      if(surface.rayBlocked(p,end.clone().addScaledVector(right,x).addScaledVector(up,y),null,.008))return false;
    return true;
  }
  const make=(back,side,lift,raise=true)=>{
    const z=r.z-back,shelf=surface.shelfAt(z);
    const x=Math.min(cameraShore(r)-.95,r.x+baseSide+side);
    let y=Math.max(r.y+baseHeight+lift,sea.height(x,z)+.48);
    const p=V(x,y,-z);
    if(raise&&!legal(p)){p.y=Math.max(y,shelf.top+.55,sea.height(x,z)+.65);}
    if(raise&&!legal(p))p.y+=.65;
    return p;
  };
  const choices=[[baseBack,0,0],[baseBack-.40,.10,0],[baseBack+.22,.22,.10],[baseBack-.65,.40,.12],
    [baseBack,.27,.32],[baseBack+.35,.42,.50],[baseBack,.66,.62],[baseBack+.58,.36,.72],
    [baseBack,.85,.02],[baseBack,1.24,.04],[baseBack,1.65,.06],[baseBack,1.05,.45],[baseBack+.7,1.25,.85],[baseBack,1.7,1.35],[3.0,2.2,2.2]];
  let desired=null,best=Infinity,bestOcclusion=1,bestCore=99,bestAhead=true,bestCone=false;
  const anchor=V(r.x,r.y,-r.z);
  const history=previous&&previous.r===r?previous.offset:null;
  function assess([back,side,lift,raise=true,explicit=null]){
    const p=explicit||make(back,side,lift,raise);if(!legal(p))return;
    const height=p.y-r.y,offset=p.x-r.x;
    const continuity=history?p.clone().sub(anchor).distanceTo(history)*.23:0;
    const baseCost=Math.abs(back-baseBack)*.82+Math.abs(offset-baseSide)*.84+
      Math.max(0,height-baseHeight)*.66+continuity;
    // Cheap lower bound: all geometry penalties are nonnegative. Avoid
    // tracing another camera's full rig on mobile if it cannot beat best.
    if(baseCost>=best)return;
    const hidden=viewWindow.reduce((n,t)=>n+(surface.rayBlocked(p,t)?1:0),0);
    const blockedAhead=surface.rayBlocked(p,ahead),cone=clearCone(p),n=blocks(p);
    // A clear core and near lens matter more than holding an exact offset.
    // Fins can dip into the water naturally; don't swing the camera for one
    // submerged fin at the end of a long bodyboarder pose.
    const pocket=r.inTube&&surface.pocketAt?.(-p.z);
    const outsidePocket=pocket&&pocket.width>1.6&&pocket.roof-pocket.floor>1.0&&
      (Math.abs(p.x-pocket.x)>pocket.width*.46||p.y>pocket.roof+.1);
    const score=baseCost+(outsidePocket?2.9:0)+n.visible/points.length*8.3+n.total/points.length*1.2+
      n.core/coreIndices.length*(r.air?25:16)+(blockedAhead?1.7:0)+hidden/viewWindow.length*2.9+(cone?0:10);
    if(score<best){best=score;desired=p;bestOcclusion=n.visible/points.length;bestCore=n.core;bestAhead=blockedAhead;bestCone=cone;}
  }
  for(const choice of choices)assess(choice);
  if(r.inTube&&surface.pocketAt){
    // Try positions actually inside the hollow, close behind the board,
    // using the measured floor/roof. Keep visibility and dry-lens checks.
    for(const back of [baseBack-.42,baseBack,baseBack+.39]){
      const z=r.z-back,pocket=surface.pocketAt(z);
      if(pocket.width<1.55||pocket.roof-pocket.floor<1.10)continue;
      for(const side of [-.26,.14,.48]){
        const x=pocket.x+side,y=pocket.floor+Math.min(.96,(pocket.roof-pocket.floor)*.47);
        assess([back,x-r.x-baseSide,0,false,V(x,y,-z)]);
      }
    }
  }
  // First try a lower shore-side camera inside the air pocket, with no
  // automatic lift, or a shorter trailing distance when the lip peels.
  if(bestCore>0||bestOcclusion>.1||bestAhead||!bestCone){
    for(const choice of [[baseBack-.5,-baseSide-.10,.68,false],[baseBack-.65,-baseSide+.06,.36,false],
      [baseBack+.02,-.47,.32,false],[baseBack-.5,.38,.62,false],[baseBack-.85,.40,.55,false],
      [baseBack-.58,-baseSide+.20,.12,false],[baseBack,1.35,-.26,false],[baseBack-.75,1.1,-.20,false],
      [baseBack-.45,1.75,-.15,false],[baseBack+.10,2.25,.30,false],[baseBack-.6,2.35,.55,false],
      [baseBack+.4,2.6,1.1,true],[baseBack+.7,2.9,1.5,true],[baseBack,1.35,1.8,true],
      [baseBack+.85,3.5,.85,true],[baseBack+.5,4.1,1.55,true],[baseBack-1.0,3.7,.4,false],
      [baseBack+1.0,2.05,2.6,true]])assess(choice);
  }
  if(!desired)desired=make(2.8,1.65,3.1);
  const offset=desired.clone().sub(anchor);
  let position=desired,desiredBlocks=blocks(desired);
  if(history){
    // Never smooth through the water or through a more heavily occluded
    // viewpoint just to preserve the old offset.
    for(const f of [1-Math.exp(-dt*7.2),.75]){
      const p=history.clone().lerp(offset,f).add(anchor);
      if(!legal(p)||!clearCone(p))continue;
      const n=blocks(p);
      if(n.core>desiredBlocks.core||n.visible>desiredBlocks.visible)continue;
      if(surface.rayBlocked(p,ahead)&&!surface.rayBlocked(desired,ahead))continue;
      position=p;break;
    }
  }
  const finalBlock=blocks(position),obstructed=finalBlock.total,dry=legal(position);
  // Centre the actual torso with enough space above it to read the lip.
  // Deeper lookahead is preserved by moving the target downline, not by
  // making the rider tiny at the far end of a side-on camera.
  const back=Math.max(1.4,position.z+r.z),lateral=position.x-r.x,dist=2.35+(portrait?.16:0)-1.04*framingExtent;
  // Look along the actual slant of the peeling crest. A fixed
  // world-Z target always looked out to the shoulder from a hollow:
  // it showed a flat side wall instead of the barrel's rounded exit.
  const lookZ=r.z+dist,subjectAim=r.x-lateral*dist/back*.84+.08;
  const tubeAim=tubeLook(lookZ,.38);
  // A tall phone viewport has a much narrower horizontal field of
  // view. Keep the full body/board in the lower frame while preserving
  // the downline window instead of aiming at the crest vanishing point.
  const keepSubject=portrait?Surf.clamp((1-aspect)*1.35,.18,.74):0;
  const aimX=r.inTube?tubeAim+(subjectAim-tubeAim)*keepSubject:subjectAim;
  const naturalY=r.y+.56+Math.min(.18,r.height*.1)-.40*framingExtent;
  const lookPocket=r.inTube&&surface.pocketAt?.(lookZ);
  const insideY=lookPocket&&lookPocket.width>1.3?lookPocket.floor+(lookPocket.roof-lookPocket.floor)*.43:sea.height(aimX,lookZ)+.90;
  const aimY=r.inTube?naturalY*.48+insideY*.52:naturalY;
  const target=V(aimX,aimY,-lookZ);
  // Use the projected rig bounds to keep the feet and board in frame,
  // including when the camera raises over a pitching lip.
  let fov=portrait?68:59;const maxFov=portrait?78+narrow*25:70;
  const framingCamera=new THREE.PerspectiveCamera(fov,aspect,.035,600);
  framingCamera.position.copy(position);
  for(let i=0;i<5;i++){
    framingCamera.lookAt(target);framingCamera.updateMatrixWorld(true);
    const framingPoints=anchors&&anchors.length>18?[0,1,2,3,4,5,8,9,10,11,12,13,17,18].map(i=>anchors[i]).filter(Boolean):points.slice(0,Math.min(points.length,6));
    const projected=framingPoints.map(q=>q.clone().project(framingCamera));
    const minY=Math.min(...projected.map(p=>p.y)),maxY=Math.max(...projected.map(p=>p.y));
    const minX=Math.min(...projected.map(p=>p.x)),maxX=Math.max(...projected.map(p=>p.x));
    const bottomMargin=.90-.16*framingExtent;
    const need=Math.max(Math.abs(minY)/bottomMargin,Math.abs(maxY)/.78,Math.abs(minX)/.88,Math.abs(maxX)/.88);
    if(need>1.01&&fov<maxFov){
      fov=Math.min(maxFov,Math.atan(Math.tan(fov*Math.PI/360)*need)*360/Math.PI);
      framingCamera.fov=fov;framingCamera.updateProjectionMatrix();continue;
    }
    const scale=position.distanceTo(target)*Math.tan(framingCamera.fov*Math.PI/360);
    if(minY<-bottomMargin)target.y-=Math.min(.35+.07*framingExtent,(-bottomMargin-minY)*scale*(.66+.17*framingExtent));
    if(maxY>.77)target.y+=Math.min(.7,(maxY-.77)*scale*.82);
    const right=V(1,0,0).applyQuaternion(framingCamera.quaternion);
    if(minX<-.87)target.addScaledVector(right,-Math.min(.7,(-.87-minX)*scale*aspect));
    if(maxX>.87)target.addScaledVector(right,Math.min(.7,(maxX-.87)*scale*aspect));
  }
  const coneClear=clearCone(position,target);
  return {r,position,target,subject,ahead,fov,blocked:surface.rayBlocked(position,subject),obstructed,coreOccluded:finalBlock.core,visibleOccluded:finalBlock.visible,coreTotal:finalBlock.coreTotal,coneClear,dry,fallback:finalBlock.visible>0||finalBlock.coreTotal>0||finalBlock.total>=2,offset:position.clone().sub(anchor)};
}

// A grounded rider gets a constant-lens, inertia-stabilized chase rig.
// Exact liquid checks are safety constraints, not the camera's steering.
// Never search for a different cinematic angle on each saved CFD frame.
function stableRailChase(r,aspect,yaw,dt,surface,previous,anchors){
  const V=(x,y,z)=>new THREE.Vector3(x,y,z),sea=r.sea,phone=aspect<1;
  const anchor=V(r.x,r.y,-r.z),subject=V(r.x,r.y+.35,-r.z);
  const long=sea.data?.bounds[3]>25, aframe=sea.data?.swell==='aframe',hollow=['hollow','aframe'].includes(sea.data?.swell);
  const desired=V(hollow?(aframe?Surf.clamp(1.15-1.25*Math.sin(yaw),-.25,2.05):Surf.clamp(1.5-1.45*Math.sin(yaw),.42,2.3)):long?1.8:1.05,
    hollow?(aframe?1.03:1.04):long?.9:1.10,hollow?(aframe?3.15:3.65):phone?(long?3.05:2.85):2.55);
  // Keep the entry chase in the measured air pocket on this recording.
  // Smoothly retire the bias during the supported drop into the face.
  const entryCamera=sea.data?.rampControl?.entryCamera;
  if(entryCamera){
    const w=Surf.clamp(1-r.rideTime/.65);
    desired.x+=entryCamera[0]*w;desired.y+=entryCamera[1]*w;
  }
  // The wide recording's open shoulder can need a little more lateral
  // lens clearance before the lip pitches. Bias the desired chase,
  // never hide or bypass the actual liquid occlusion checks.
  if(aframe&&!phone&&sea.data?.rampControl?.pocketTrim){
    const w=Surf.clamp(r.rideTime/.55);
    desired.x+=.18*w;desired.y+=.12*w;
  }
  // A taller rounded wedge has an oblique reflected crest. Align
  // more closely with the rider heading, staying in the measured
  // dry tube instead of moving sideways across the face.
  const roundCamera=sea.data?.rampControl?.bufferedGuide;
  const heroSight=!!sea.data?.rampControl?.heroSightCamera;
  // The longer sidewash recording has a validated exposed air face.
  // Aim toward its actual dry section only outside the barrel; never
  // enable the hero metadata (which also changes board physics).
  const rampSight=heroSight||!!(sea.data?.rampControl?.wideLanding&&r.phase==='ride'&&!r.inTube&&r.tube>.25);
  if(roundCamera){
    desired.x=(phone?.24:.05)-(phone?2.75:2.8)*Math.sin(yaw);
    desired.z=Math.max(phone?1.90:1.75,2.75*Math.cos(yaw));
    desired.y=0.88;
    if(heroSight){desired.z+=(phone?.20:.30+.16*(1-Surf.clamp(r.rideTime/.55)));desired.y-=.04;}
  }
  const same=previous?.r===r,old=same?previous.offset:desired.clone();
  const points=anchors?.length?anchors:[subject,V(r.x,r.y+.28,-r.z-.5),V(r.x,r.y+.22,-r.z+.27)];
  const core=points.length>18?[0,1,2,3,8,9,10,11,12,13].map(i=>points[i]):points;
  const airCore=aframe&&surface.pointAir?core.filter(p=>surface.pointAir(p)):core;
  const ahead=V(r.x+.1,sea.height(r.x+.1,r.z+4.3)+.6,-r.z-4.3);
  // Candidate-only lookahead through the actual bending air corridor.
  // Sample real dry, forward-connected cross-sections once per frame.
  // These are visual targets, never a steering or board-motion force.
  const corridor=[];
  if(heroSight&&r.inTube&&r.phase==='ride'&&surface.pocketAt){
    for(const lead of [2.6,4.3,6.0,8.2]){
      const z=r.z+lead,a=surface.pocketAt(z),h=a.roof-a.floor;
      if(a.width<1.45||h<1.35||!sea.forwardOpenAt(a.x,z))continue;
      let target=V(a.x,a.floor+h*.43,-z);
      if(!surface.pointAir(target)){
        const p=V(a.x,a.floor+h*.58,-z);if(!surface.pointAir(p))continue;target=p;
      }
      corridor.push({lead,target,width:a.width,height:h});
    }
  }
  const rampView=[];
  const wideSection=!!sea.data?.rampControl?.wideLanding;
  if((rampSight&&!r.inTube||wideSection&&r.tube>.60)&&r.phase==='ride'&&r.rideTime>.55){
    // Identify an exposed, steep continuous face rather than looking at
    // the top of the closing lip. This is only an optical hint.
    for(const lead of wideSection?[3.4,5.2,7.0,9.0,1.5]:[3.4,5.2,7.0]){
      const z=r.z+lead,ridge=sea.ridge(z);
      for(const off of wideSection?[5.6,7,4.2,3.0,8.5,2.0]:[2.0,3.0,4.2]){
        const x=ridge+off,a=sea.aperture(x,z),rise=sea.height(x-.8,z)-sea.height(x+.4,z);
        if(a>.35||rise<.78||rise>2.5||sea.terminalFoam(x,z)>.35)continue;
        const q=V(x,sea.height(x,z)+.22,-z);if(!surface.pointAir(q))continue;
        rampView.push({lead,target:q,rise});if(!wideSection)break;
      }
    }
  }

  // Reuse candidate points across the camera search rather than
  // re-testing the same liquid samples for every candidate offset.
  const heroFocusList=rampSight?(corridor.length?corridor.slice(-2).reverse():rampView.slice(0,2)):[];
  const heroFocusPoints=[];
  for(const a of heroFocusList)for(const slide of [0,-.19,.19]){
    const q=a.target.clone();q.x+=slide*(a.width||0);
    if(surface.pointAir(q))heroFocusPoints.push(q);
  }

  // Separate gently from the falling lip as the actual air pocket closes.
  const aperture=sea.aperture(r.x,r.z);
  const squeeze=r.inTube?Surf.clamp((2.3-aperture)/1.5):0;
  // Nudge the established trailing view closer only in the wide,
  // body-sized open pocket. Safety constraints remain identical.
  const openFrame=aframe&&sea.data?.rampControl?.pocketTrim&&r.inTube?Surf.clamp((aperture-2.3)/1.2)*Surf.clamp((r.rideTime-.5)/.65):0;
  desired.z-=.29*openFrame;desired.y-=.075*openFrame;
  desired.x+=.85*squeeze;desired.y+=.12*squeeze;
  if(aframe&&r.lip>0){
    const loading=Surf.clamp(r.bottomDrive*.8+Math.max(0,-r.vx)*.06,0,1);
    desired.x-=.65*loading;
    desired.y+=.19+.4*loading;desired.z+=phone?.28*loading:0;
  }
  if(heroSight&&r.phase==='ride'&&r.tube>.55){
    const rise=Math.max(0,...[.24,.40,.58].map(t=>(sea.heightAt?.(r.x+r.vx*t,r.z+r.vz*t,t)??r.y)-r.y));
    const release=r.inTube?squeeze*.65:1;
    // Compensate continuously for the approaching real lower surface.
    // No free-floating top-down camera; only measured contact rise.
    desired.y+=Surf.clamp(rise*.42,0,.76)*release;
    desired.z+=Surf.clamp(rise*.16,0,.3)*release;
  }
  const alpha=1-Math.exp(-Math.max(.001,dt)*3.0);
  const preferred=old.clone().lerp(desired,alpha);
  const legal=p=>p.x<cameraShore(r)-.65&&surface.dry(p);
  const targetFor=o=>{
    const lead=aframe?(roundCamera?3.15:3.2)-.22*openFrame:2.25,lookZ=r.z+lead,subjectX=r.x-o.x*lead/Math.max(1.7,o.z)*(aframe?.52:.78);
    if(!hollow)return V(subjectX,r.y+.68,-lookZ);
    // Read a real air aperture ahead, not the fixed world axis. Blend
    // toward it only when the body-sized gap exists and the path is dry.
    const pocket=surface.pocketAt?.(lookZ);
    const has=r.inTube&&pocket?.width>1.5&&pocket.roof-pocket.floor>1.2;
    const aim=has?Surf.clamp(pocket.x,subjectX-1.2,subjectX+1.2):subjectX;
    const height=has?Surf.clamp(pocket.floor+(pocket.roof-pocket.floor)*.38,r.y+.35,r.y+1.7):r.y+.68;
    const weight=aframe?(phone?.50:.46):phone?.27:.52;
    const focusY=aframe?r.y+.85+Math.max(0,o.y-1.2)*.56:r.y+.68;
    const ordinary=V(subjectX+(aim-subjectX)*weight,focusY*(1-weight)+height*weight,-lookZ);
    if(!rampSight)return ordinary;
    const p=anchor.clone().add(o),dist=ordinary.distanceTo(p);
    if(!heroFocusList.length)return ordinary;
    // Prefer a truly clear far corridor. If its centre is hidden the
    // edge of the same physical opening may still be readable.
    let focus=heroFocusList[0].target;
    for(const q of heroFocusPoints)if(!surface.rayBlocked(p,q,null,.045)){focus=q;break;}
    const aimDir=focus.clone().sub(p).normalize();
    // Change the lens axis, not the point's world distance. A more
    // horizontal view through the actual opening reads the wave ahead.
    const desiredAim=p.clone().addScaledVector(aimDir,dist);
    return ordinary.lerp(desiredAim,corridor.length?(phone?.74:.82):heroSight?(phone?.60:.45):(phone?.46:.35));
  };
  const coneOK=(p,target)=>{
    const dir=target.clone().sub(p).normalize(),right=V(dir.z,0,-dir.x).normalize(),up=right.clone().cross(dir).normalize(),end=p.clone().addScaledVector(dir,.32);
    return [[0,0],[-.17,0],[.17,0],[0,.13],[0,-.13]].every(([a,b])=>!surface.rayBlocked(p,end.clone().addScaledVector(right,a).addScaledVector(up,b),null,.008));
  };
  const lens=phone?(aframe?77:hollow?82:79):(aframe?62:hollow?67:63);
  const frameCost=(p,target)=>{
    const dir=target.clone().sub(p).normalize(),right=V(-dir.z,0,dir.x).normalize(),up=right.clone().cross(dir).normalize();
    const spread=Math.tan(lens*Math.PI/360);
    let max=0;
    for(const q of points){const delta=q.clone().sub(p),depth=delta.dot(dir);if(depth<=.1)return 20;max=Math.max(max,Math.abs(delta.dot(right)/(spread*aspect*depth)),Math.abs(delta.dot(up)/(spread*depth)));}
    return max;
  };
  const framedAim=(p,o)=>{
    const target=targetFor(o);
    if(!aframe||frameCost(p,target)<.84)return target;
    // Move the look direction toward the actual rider if a safety
    // camera lies closer to one side of the wave. Keep the lens fixed.
    const center=subject.clone().add(V(0,.04,.18));
    let t=target;
    for(const weight of [.25,.5,.75,1]){
      const q=target.clone().lerp(center,weight);
      if(frameCost(p,q)<frameCost(p,t))t=q;
      if(frameCost(p,t)<.84)break;
    }
    return t;
  };
  const prediction=(aframe?[.10,.20,.32,.44,.58]:[.12,.24]).map(t=>({t,x:r.vx*t,z:r.vz*t,h:aframe?Surf.clamp((sea.heightAt?.(r.x+r.vx*t,r.z+r.vz*t,t)??r.y)-r.y,-.75,heroSight?1.45:.75):0}));
  const future=p=>prediction.reduce((risk,q)=>{
    if(!sea.cameraAirAt)return risk;
    const x=p.x+q.x,z=-p.z+q.z;
    return risk+(sea.cameraAirAt(x,p.y+q.h,z,q.t)&&(!aframe||sea.cameraAirAt(x-.17,p.y+q.h-.13,z,q.t))?0:(aframe?Math.max(.65,4.8-q.t*7):1.2));
  },0);
  // The lens can stay dry while a travelling crest crosses its line
  // of sight. Sample the physical water on that future line as well;
  // a graded forecast lets the damped rig begin moving before impact.
  const sightRisk=o=>{
    if(!aframe||!sea.cameraAirAt||r.phase==='wash')return 0;
    let risk=0;
    for(const q of prediction){
      const x=anchor.x+q.x,z=r.z+q.z,y=anchor.y+q.h;
      for(const k of [.30,.57,.83]){
        if(!sea.cameraAirAt(x+o.x*k,y+.42+(o.y-.42)*k,z-o.z*k,q.t))
          risk+=(1-q.t*.55)*.26;
      }
    }
    return risk;
  };
  const visible=(p,arr)=>arr.reduce((n,q)=>n+(surface.rayBlocked(p,q)?1:0),0);
  let best=null,bestCost=Infinity,bestDry=null,bestDryCost=Infinity;
  const tried=new Set();
  function consider(o){
    if(aframe&&(Math.abs(o.x)>5.4||o.y>5.0||o.z>4.6))return;
    const distance=o.distanceTo(old),alignment=roundCamera?Math.max(0,.85-(-o.x*Math.sin(yaw)+o.z*Math.cos(yaw))/Math.max(.01,Math.hypot(o.x,o.z))):0,base=o.distanceTo(desired)*(roundCamera?1.15:.65)+distance*3.6+alignment*(heroSight&&corridor.length?(phone?5.8:7.0):(phone?8:10))+(roundCamera?Math.max(0,o.y-1.35)*0.7:0);
    if(base>=bestCost)return;
    const key=o.toArray().map(v=>v.toFixed(5)).join(',');
    if(tried.has(key))return;tried.add(key);
    const p=o.clone().add(anchor);
    // The cost is the same sum of nonnegative terms as before. Reject
    // candidates as soon as their lower bound cannot beat the current
    // clear camera or best dry fallback; don't spend exact raycasts on
    // dozens of already losing positions on a phone.
    if(!legal(p))return;
    const target=framedAim(p,o);
    const aimChange=aframe&&same&&r.phase==='ride'?target.clone().sub(p).normalize().angleTo(previous.target.clone().sub(previous.position).normalize()):0;
    let score=base+(aframe?Math.max(0,frameCost(p,target)-.84)*18+Math.max(0,aimChange-.085)*5.5:0);
    const loses=()=>score>=bestCost&&score>=bestDryCost;
    if(loses())return;
    const safe=future(p);
    score+=(aframe?safe*1.65:safe>0?2.4:0);
    if(loses())return;
    const clear=coneOK(p,target);
    score+=clear?0:7;
    if(loses())return;
    let hidden=0;
    for(const q of airCore)if(surface.rayBlocked(p,q)){hidden++;score+=aframe?(roundCamera?8:2.4):.42;if(loses())return;}
    if(heroSight&&(corridor.length||rampView.length)){
      const targets=corridor.length?corridor.slice(-2):rampView.slice(0,2);
      const dir=target.clone().sub(p).normalize(),right=V(-dir.z,0,dir.x).normalize(),up=right.clone().cross(dir).normalize();
      const spread=Math.tan(lens*Math.PI/360);
      let visibleTarget=false;
      for(const {target:look} of targets){
        const d=look.clone().sub(p),depth=d.dot(dir);
        const sx=depth>.1?Math.abs(d.dot(right)/(spread*aspect*depth)):8,sy=depth>.1?Math.abs(d.dot(up)/(spread*depth)):8;
        if(sx<.94&&sy<.94&&!surface.rayBlocked(p,look,null,.045)){visibleTarget=true;break;}
      }
      // Camera safety, rider framing and continuity retain priority.
      score+=visibleTarget?0:(corridor.length?4.3:2.2);
    }
    score+=surface.rayBlocked(p,ahead)?.4:0;
    if(loses())return;
    if(aframe)score+=sightRisk(o)*(roundCamera?3.3:1.8);
    if(score<bestDryCost){bestDry={p,o,target,clear,hidden};bestDryCost=score;}
    if(clear&&score<bestCost){best={p,o,target,clear,hidden};bestCost=score;}
  }
  consider(preferred);consider(old);
  // Search a small, ordered neighbourhood, favouring the shoreward exit.
  // Only a measured collision can force a larger offset.
  if(!best||bestCost>1.2){
    for(const dx of [.15,.35,.65,1.0,1.5,2.2,3.0])for(const lift of aframe?[0,-.25,.30,.65]:[0,.30,.65])
      consider(V(preferred.x+dx,preferred.y+lift,preferred.z));
    for(const lift of aframe?[-.65,-.35,-.15,.15,.35,.65,1.05,1.55,2.25,3.3]:[.15,.35,.65,1.05,1.55,2.25,3.3])
      consider(V(preferred.x,preferred.y+lift,preferred.z));
    for(const dx of [-.20,-.45,-.75,-1.1])for(const back of [0,-.35,-.65,-1.2])for(const lift of aframe?[0,-.35]:[0])
      consider(V(preferred.x+dx,aframe?Math.max(.55,preferred.y+lift):preferred.y,Math.max(1.7,preferred.z+back)));
  }
  // A genuine reflected peak may separate the shoreward camera from
  // the rider. Search the other side of the thin crest and the rounded
  // opening itself, with a shorter trail. Reject geometry rather than
  // making the wave transparent or hiding it.
  if(aframe&&(!best||best.hidden>0||bestCost>5)){
    for(const side of [-2.4,-1.5,-.7,0,.6,1.4,2.3,3.6,4.7])
      for(const lift of [.6,1.2,2.0,3.0,4.2])
        for(const back of [2.0,2.7,3.65])
          consider(V(side,lift,back));
  }
  if(!best)best=bestDry;
  if(!best){
    const o=V(Math.max(1.4,old.x),Math.max(1.2,old.y),old.z);
    const p=o.clone().add(anchor),shelf=surface.shelfAt(-p.z);
    p.y=Math.max(p.y,shelf.top+.55,sea.height(p.x,-p.z)+.55);
    o.copy(p).sub(anchor);best={p,o,target:targetFor(o),clear:false,hidden:visible(p,airCore)};
  }
  // Do not relocate farther than needed: a camera still in dry air
  // can take the shorter, clear intermediate step toward the exit.
  if(same){
    const distance=best.o.distanceTo(old),limit=Math.max(.045,dt*8.0);
    if(distance>limit){
      const o=old.clone().lerp(best.o,limit/distance),p=o.clone().add(anchor),target=framedAim(p,o);
      if(legal(p)&&coneOK(p,target)&&(!aframe||(visible(p,airCore)<=best.hidden&&frameCost(p,target)<.94)))best={p,o,target,clear:true,hidden:visible(p,airCore)};
    }
  }
  const p=best.p,o=best.o;
  let target=best.target;
  if(hollow){
    const view=new THREE.PerspectiveCamera(lens,aspect,.035,600);
    view.position.copy(p);
    // Use the entire articulated model, including both fin tips and rail
    // corners. Move the aim, not the physical rider or the water mesh.
    for(let i=0;i<3;i++){
      view.lookAt(target);view.updateMatrixWorld(true);
      const q=points.map(v=>v.clone().project(view));
      const lo=Math.min(...q.map(v=>v.x)),hi=Math.max(...q.map(v=>v.x));
      const low=Math.min(...q.map(v=>v.y)),high=Math.max(...q.map(v=>v.y));
      const mid=(lo+hi)*.5;
      const u=phone?Surf.clamp(mid,-.8,.8):Surf.clamp(mid,-.4,.4);
      const v=low<-.86?low+.86:high>.75?high-.75:0;
      const scale=p.distanceTo(target)*Math.tan(lens*Math.PI/360);
      const right=V(1,0,0).applyQuaternion(view.quaternion),up=V(0,1,0).applyQuaternion(view.quaternion);
      const next=target.clone().addScaledVector(right,u*scale*aspect*.82).addScaledVector(up,v*scale*.9);
      if(coneOK(p,next)&&(!aframe||frameCost(p,next)<=frameCost(p,target)+.002))target=next;
    }
  }
  // Fixed lens, aim softly follows relative shoulder framing, not the
  // jumping mid-point of each individual barrel cross-section.
  if(same&&previous.targetOffset){
    const t=previous.targetOffset.clone().lerp(target.clone().sub(anchor),1-Math.exp(-Math.max(.001,dt)*(aframe?2.8:4.2))).add(anchor);
    if(aframe){
      // Advance the optical axis rather than the look-at world point.
      // The latter can swing abruptly when a safety move changes the
      // camera position even if the rider has barely rotated.
      const oldDir=previous.target.clone().sub(previous.position).normalize();
      const newDir=target.clone().sub(p).normalize();
      const angle=oldDir.angleTo(newDir),dist=p.distanceTo(target);
      const cap=Math.max(.035,Math.max(.001,dt)*(heroSight?3.0:3.45));
      const f=Math.min(1,cap/Math.max(.001,angle));
      const start=1-Math.exp(-Math.max(.001,dt)*12.5);
      for(const u of [Math.min(f,start),f,Math.min(1,f*1.4),Math.min(1,f*2),1]){
        const d=oldDir.clone().lerp(newDir,u).normalize();
        const proposed=p.clone().addScaledVector(d,dist);
        if(coneOK(p,proposed)&&frameCost(p,proposed)<.89){target=proposed;break;}
      }
    }else if(coneOK(p,t))target=t;
  }
  const cone=coneOK(p,target),hidden=visible(p,points),coreHidden=visible(p,airCore);
  return {r,stable:true,position:p,target,subject,ahead,fov:lens,sectionCandidates:wideSection?rampView.map(q=>q.target):[],
    blocked:surface.rayBlocked(p,subject),obstructed:hidden,coreOccluded:coreHidden,visibleOccluded:hidden,coreTotal:coreHidden,
    coneClear:cone,dry:legal(p),fallback:coreHidden>0||hidden>=3,offset:o,targetOffset:target.clone().sub(anchor)};
}

// One continuous camera rig through ride, launch, landing and wipeout.
// The lens follows the expelled board and surface, never the submerged
// rider's tumbling root. Geometry can force an emergency dry correction,
// but otherwise neither a new shot nor a change of FOV can teleport it.
function wipeoutChase(r,aspect,dt,surface,previous){
  const V=(x,y,z)=>new THREE.Vector3(x,y,z),sea=r.sea,b=r.wipeBoard;
  const anchor=V(r.x,r.y,-r.z),board=V(b.x,b.y,-b.z);
  const water=V(r.x,sea.height(r.x,r.z)+.30,-r.z);
  const subject=water.clone().lerp(board,.68+.14*Surf.clamp(r.crash/.5));
  const same=previous?.r===r,step=Surf.clamp(dt,.001,.075);
  const legal=p=>p.x<cameraShore(r)-.65&&surface.dry(p);
  const old=same?previous.position:subject.clone().add(V(4.6,2.1,3.2));
  const priorFocus=same?(previous.wipeFocus||previous.target):subject;
  const focus=priorFocus.clone().lerp(subject,1-Math.exp(-step*8.0));
  const ease=Surf.clamp(r.crash/.7),cinematic=ease*ease*(3-2*ease);
  const offset=same&&previous.wipeEntryOffset?previous.wipeEntryOffset:old.clone().sub(subject);
  const desiredOffset=offset.clone().lerp(V(4.7,2.0,3.7),cinematic);
  const goal=subject.clone().add(desiredOffset);
  goal.x=Math.min(cameraShore(r)-1.1,goal.x);
  goal.y=Math.max(goal.y,sea.height(goal.x,-goal.z)+.55);
  const oldVelocity=same&&previous.velocity?previous.velocity.clone():V(0,0,0);
  if(oldVelocity.length()>15)oldVelocity.setLength(15);
  const aimVelocity=goal.clone().sub(old).multiplyScalar(4.2);
  if(aimVelocity.length()>12)aimVelocity.setLength(12);
  const velocity=oldVelocity.clone().lerp(aimVelocity,1-Math.exp(-step*7.0));
  const preferred=old.clone().addScaledVector(velocity,step);
  const priorDir=same?previous.target.clone().sub(old).normalize():focus.clone().sub(old).normalize();
  function forecast(p){
    if(!sea.cameraAirAt)return 0;
    let risk=0;
    for(const t of [.10,.22,.36]){
      const x=p.x+velocity.x*t,z=-p.z-velocity.z*t;
      if(!sea.cameraAirAt(x,p.y+velocity.y*t,z,t))risk+=(.45-t)*4;
    }
    return risk;
  }
  let position=null,best=Infinity;
  function consider(p){
    if(!legal(p))return;
    const displacement=p.distanceTo(preferred);
    let score=displacement*5.5+p.distanceTo(goal)*.24;
    if(score>=best)return;
    score+=forecast(p);
    // A temporarily obscured board is preferable to cutting through
    // the crest or relocating the camera on every plume.
    if(surface.rayBlocked(p,board))score+=.6+1.35*cinematic;
    if(score<best){best=score;position=p;}
  }
  consider(preferred);consider(old);
  // Search small, shoreward/lift alternatives near the inertial path,
  // not a fresh unrelated set of cinematic camera placements.
  for(const lift of [0,.18,.36,.64,1.0,1.6,2.4])
    for(const side of [0,.22,.48,.85,1.4]){
      const p=preferred.clone().add(V(side,lift,0));p.x=Math.min(cameraShore(r)-1.1,p.x);consider(p);
    }
  if(!position||position.distanceTo(preferred)>.32){
    // A lateral retreat or a short fore/aft move can be nearer than
    // lifting over the entire crest. Search around the inertial lens
    // in three dimensions before taking the emergency high route.
    for(const dz of [-.85,-.48,-.22,.22,.48,.85])
      for(const dx of [-.65,-.30,0,.30,.65])
        for(const dy of [-.20,0,.20,.45]){
          const p=preferred.clone().add(V(dx,dy,dz));p.x=Math.min(cameraShore(r)-1.1,p.x);consider(p);
        }
  }
  if(!position){
    // Existing lens genuinely engulfed: use the closest dry exit,
    // retaining the direction and zoom rather than cutting to a new view.
    for(const back of [0,.6,1.2])for(const side of [0,1,2,3,4]){
      const p=preferred.clone().add(V(side,0,back));p.x=Math.min(cameraShore(r)-1.1,p.x);
      p.y=Math.max(p.y,sea.height(p.x,-p.z)+.55,surface.shelfAt(-p.z).top+.65);consider(p);
    }
  }
  if(!position){position=goal.clone();position.y=Math.max(position.y,surface.shelfAt(-position.z).top+1);}
  const desiredDir=focus.clone().sub(position).normalize();
  const angle=priorDir.angleTo(desiredDir);
  const fraction=same?Math.min(1-Math.exp(-step*11),step*4.1/Math.max(.001,angle)):1;
  const dir=priorDir.clone().lerp(desiredDir,fraction).normalize();
  const target=position.clone().addScaledVector(dir,Math.max(1.5,position.distanceTo(focus)));
  const lens=aspect<1?82:69;
  const fov=same?previous.fov+Surf.clamp(lens-previous.fov,-step*14,step*14):lens;
  return {r,position,target,subject,ahead:focus,fov,dry:legal(position),blocked:surface.rayBlocked(position,board),coreOccluded:0,
    coneClear:!surface.rayBlocked(position,position.clone().addScaledVector(dir,.3)),fallback:false,
    offset:position.clone().sub(anchor),targetOffset:target.clone().sub(anchor),
    velocity:position.clone().sub(old).multiplyScalar(1/step),wipeFocus:focus,wipeEntryOffset:offset,wipe:true};
}
function chooseChase(r,aspect,yaw,dt,surface,previous,anchors){
  if(r.crash&&r.wipeBoard&&!r.wide)return wipeoutChase(r,aspect,dt,surface,previous);
  const same=previous?.r===r,step=Surf.clamp(dt,.001,.075);
  const next=desiredChase(r,aspect,yaw,dt,surface,previous,anchors);
  // Grounded stable search already applies predictive clearance and
  // damping. At phase boundaries preserve its last optical axis.
  if(r.sea.cfd&&same&&(!next.stable||!previous.stable||previous.flightBlend)){
    const anchor=new THREE.Vector3(r.x,r.y,-r.z),oldOffset=previous.offset;
    const oldDir=previous.target.clone().sub(previous.position).normalize();
    const newDir=next.target.clone().sub(next.position).normalize();
    const dist=next.target.distanceTo(next.position),fov=previous.fov+Surf.clamp(next.fov-previous.fov,-step*20,step*20);
    const points=anchors?.length?anchors: [next.subject];
    const core=points.length>18?[0,1,2,3,8,9,10,11,12,13].map(i=>points[i]):points;
    const frameOK=(pos,target,lens)=>{
      const view=new THREE.PerspectiveCamera(lens,aspect,.035,600);view.position.copy(pos);view.lookAt(target);view.updateMatrixWorld(true);
      return (next.stable?points:core).every(q=>{const v=q.clone().project(view);return Math.abs(v.x)<.95&&Math.abs(v.y)<.94&&v.z<1;});
    };
    const offsetDistance=oldOffset.distanceTo(next.offset);
    const positionMix=Math.min(1-Math.exp(-step*8),step*6.4/Math.max(.001,offsetDistance));
    const angle=oldDir.angleTo(newDir),aimMix=Math.min(1-Math.exp(-step*10),step*2.8/Math.max(.001,angle));
    for(const k of [0,.25,.5,.8,1]){
      const pos=anchor.clone().add(oldOffset.clone().lerp(next.offset,positionMix+(1-positionMix)*k));
      const dir=oldDir.clone().lerp(newDir,aimMix+(1-aimMix)*k).normalize();
      const target=pos.clone().addScaledVector(dir,dist),lens=fov+(next.fov-fov)*k;
      const right=new THREE.Vector3(dir.z,0,-dir.x).normalize(),up=right.clone().cross(dir).normalize(),end=pos.clone().addScaledVector(dir,.30);
      if(!surface.dry(pos)||[[0,0],[-.17,0],[.17,0],[0,.13],[0,-.13]].some(([a,b])=>surface.rayBlocked(pos,end.clone().addScaledVector(right,a).addScaledVector(up,b),null,.008))||!frameOK(pos,target,lens))continue;
      if(core.some(q=>(!surface.pointAir||surface.pointAir(q))&&surface.rayBlocked(pos,q)))continue;
      const lensGap=Math.abs(lens-next.fov);next.position=pos;next.target=target;next.fov=lens;next.offset=pos.clone().sub(anchor);next.targetOffset=target.clone().sub(anchor);next.dry=true;
      next.flightBlend=k<1&&(offsetDistance>.10||angle>.04||lensGap>.2);break;
    }
  }
  next.velocity=same?next.position.clone().sub(previous.position).multiplyScalar(1/step):new THREE.Vector3(r.vx||0,r.vy||0,-(r.vz||0));
  return next;
}

// Presentation rig. The collision planner may select a completely
// different dry candidate in one frame. Never apply that cut directly to
// the spectator camera. Maintain one world-space eye and one continuous
// yaw/pitch pair; a steep or changing sightline cannot roll the horizon.
function stabilizeView(r,aspect,dt,surface,desired,prior,anchors){
  const V=(x,y,z)=>new THREE.Vector3(x,y,z),step=Surf.clamp(dt,.001,.075);
  const anchor=V(r.x,r.y,-r.z),same=prior?.r===r,sea=r.sea;
  // A tube can flicker open/closed on adjacent CFD frames. Keep one
  // calmer chase behavior throughout the passage and release it gently.
  const tubeTarget=!r.crash&&!r.air&&r.phase==='ride'&&r.inTube?1:0;
  const previousTube=same?(prior.tubeBlend||0):tubeTarget;
  const tubeBlend=previousTube+(tubeTarget-previousTube)*(1-Math.exp(-step*(tubeTarget?10:3.5)));
  const yawOf=d=>Math.atan2(d.x,-d.z),pitchOf=d=>Math.atan2(d.y,Math.hypot(d.x,d.z));
  const direction=(yaw,pitch)=>V(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
  const angleDiff=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
  const pitchMin=-.96,pitchMax=.64; // never point at either lookAt pole
  const safePitch=p=>Surf.clamp(p,pitchMin,pitchMax);
  const delta=desired.target.clone().sub(desired.position);
  if(!same){
    const yaw=yawOf(delta),pitch=safePitch(pitchOf(delta)),position=desired.position.clone();
    return {r,position,target:position.clone().add(direction(yaw,pitch)),yaw,pitch,fov:desired.fov,anchor,velocity:V(r.vx||0,0,-(r.vz||0)),dry:surface.dry(position),tubeBlend};
  }
  // Preserve rider's horizontal movement but damp out abrupt vertical
  // support changes and collision-planner relocations. In a wipeout the
  // rider is underwater; the independent board/camera path supplies its
  // own momentum rather than following a tumbling body.
  const a=anchor.clone().sub(prior.anchor);
  const terminal=!!r.crash||r.phase==='wash';
  // The planner's dry relocation is not physical momentum. The board
  // can skip upward on impact, and a collapsing crest may shift the
  // planner metres in a frame. Follow the actual board/runout instead.
  const b=r.crash?r.wipeBoard:null;
  const feed=terminal?(b?V(b.vx,Surf.clamp(b.vy,-2.5,2.5),-b.vz):V(r.vx||0,Surf.clamp(a.y/step,-2.5,2.5),-(r.vz||0))):V(a.x/step,Surf.clamp(a.y/step,-7+3*tubeBlend,7-3*tubeBlend),a.z/step);
  const terminalGoal=terminal?(prior.terminalGoal||prior.position).clone().lerp(desired.position,1-Math.exp(-step*5)):null;
  if(feed.length()>24)feed.setLength(24);
  const error=(terminalGoal||desired.position).clone().sub(prior.position);
  let goalVelocity=feed.multiplyScalar(terminal?.72:.86).addScaledVector(error,terminal?3.8:5.5-1.8*tubeBlend);
  if(goalVelocity.length()>29)goalVelocity.setLength(29);
  // Plan the eye's acceleration using the approaching recorded liquid.
  // A camera may be dry now yet sit directly in the path of the
  // collapsing crest half a second later. Only adjust when a nearby
  // continuous path has objectively better future air clearance.
  if(sea.cameraAirAt&&(terminal||sea.data?.recording==='aframe-1035'||sea.data?.rampControl?.wideLanding)){
    const horizons=[.12,.23,.35,.48,.62];
    const risk=v=>horizons.reduce((n,h)=>{
      const p=prior.position.clone().addScaledVector(v,h);
      return n+(!sea.cameraAirAt(p.x,p.y,-p.z,h)?(1.5-h):0);
    },0);
    const baseRisk=risk(goalVelocity);
    if(baseRisk>.5){
      let best=goalVelocity,bestCost=baseRisk;
      for(const [x,y,z] of [[1.8,0,0],[3.5,0,0],[5.5,0,0],[-2.1,0,0],[0,1.8,0],[0,3.5,0],[0,5.5,0],[2.5,2.5,0],[4,3,0],[0,2,-2],[0,2,2]]){
        const delta=V(x,y,z),v=goalVelocity.clone().add(delta),cost=risk(v)+delta.length()*.095;
        if(cost<bestCost){best=v;bestCost=cost;}
      }
      goalVelocity=best;if(goalVelocity.length()>29)goalVelocity.setLength(29);
    }
  }
  const dv=goalVelocity.clone().sub(prior.velocity),limit=(terminal?22:43-14*tubeBlend)*step;
  if(dv.length()>limit)dv.setLength(limit);
  const velocity=prior.velocity.clone().add(dv);
  const preferred=prior.position.clone().addScaledVector(velocity,step);
  const legal=p=>p.x<cameraShore(r)-.65&&surface.dry(p);
  const subject=desired.subject||anchor.clone().add(V(0,.35,0));
  const body=anchors?.length>3?anchors.slice(0,4):[subject];
  // Test actual dry geometry, not a projected heightmap. Penalize a
  // covered head/torso gently, prioritising the existing physical eye
  // over a one-frame cut to a different side of the wave.
  let pos=null,best=Infinity;
  function consider(p,forecast=true){
    if(!legal(p))return;
    let score=p.distanceTo(preferred)*6+p.distanceTo(desired.position)*(.22-.09*tubeBlend);
    if(score>=best)return;
    if(forecast&&sea.cameraAirAt){
      for(const t of [.10,.22,.34]){
        const x=p.x+velocity.x*t,z=-p.z-velocity.z*t;
        if(!sea.cameraAirAt(x,p.y+velocity.y*t,z,t))score+=.65+( .34-t)*1.8;
      }
    }
    if(score>=best)return;
    if(!r.crash)for(const q of body)if((!surface.pointAir||surface.pointAir(q))&&surface.rayBlocked(p,q))score+=.60;
    if(score<best){best=score;pos=p;}
  }
  consider(preferred);
  const danger=!pos||best>1.05;
  if(danger){
    // Local escape directions are deliberately sampled before the distant
    // ideal camera. This keeps pitching lip avoidance a short glide.
    for(const dx of [-.35,0,.35,.70])for(const dy of [-.18,0,.22,.45,.75])
      for(const dz of [-.30,0,.30]){
        const p=preferred.clone().add(V(dx,dy,dz));p.x=Math.min(cameraShore(r)-1.1,p.x);consider(p);
      }
    consider(prior.position);
    for(const k of [.12,.25,.45,.70,1])consider(preferred.clone().lerp(desired.position,k));
  }
  if(!pos){
    // A real wall of water can swallow the lens. Choose the smallest
    // dry relocation available, with the optical axis still rate-limited.
    for(const dx of [-1.0,0,.6,1.2,2.0])for(const dz of [-.65,0,.65])for(const dy of [1,1.5,2.2,3.2]){
      const p=preferred.clone().add(V(dx,dy,dz));p.x=Math.min(cameraShore(r)-1.1,p.x);consider(p,false);
    }
    consider(desired.position,false);
  }
  if(!pos)pos=desired.position.clone();
  // During a genuine wipeout a crashing plume can engulf the camera.
  // Do not teleport through several metres of water to a dry vantage.
  // Preserve the moving eye and let the real splash wash briefly over
  // the lens. Controls are already locked during the tumble.
  if(terminal){
    // In locked runout/wipeout, a splash across the lens is preferable
    // to snapping sideways or vertically when the lip explodes. Limit
    // the *change of velocity*, not merely the overall travel speed.
    // Keep following the inertial trajectory when it is dry; only
    // gradually steer toward a safer eye when it is actually threatened.
    const inertial=prior.position.clone().addScaledVector(prior.velocity,step);
    const correction=pos.clone().sub(inertial);
    const cap=step*step*(prior.wetTime>.08?82:legal(preferred)?26:48);
    if(correction.length()>cap)pos=inertial.add(correction.setLength(cap));
    pos.x=Math.min(cameraShore(r)-.67,pos.x);
  }else{
    // A clear intermediate point is also preferable on an ordinary
    // ride. Do not restrict a genuine emergency exit when the lens /
    // core rider would actually be obscured by the pitching geometry.
    // Rate-limit motion *relative to the board*, not its forward speed.
    // A safe nearby eye should glide around a pitching lip rather than
    // cut laterally each time the recorded mesh changes. An actual
    // liquid obstruction still takes priority over comfort.
    if(tubeBlend>.12){
      const carried=prior.position.clone().add(V(a.x,Surf.clamp(a.y,-4*step,4*step),a.z));
      const offset=pos.clone().sub(carried),length=offset.length(),cap=step*(10-5.2*tubeBlend);
      if(length>cap)for(const k of [1,1.5,2.2]){
        if(cap*k>=length)break;
        const p=carried.clone().add(offset.clone().setLength(cap*k));
        if(legal(p)&&body.every(q=>(surface.pointAir&&!surface.pointAir(q))||!surface.rayBlocked(p,q))){pos=p;break;}
      }
    }
    const correction=pos.clone().sub(prior.position),length=correction.length(),cap=step*27;
    if(length>cap){
      for(const travel of [cap,cap*1.35,cap*1.7]){
        if(travel>=length)break;
        const nearer=prior.position.clone().add(correction.clone().setLength(travel));
        if(legal(nearer)&&body.every(q=>(surface.pointAir&&!surface.pointAir(q))||!surface.rayBlocked(nearer,q))){pos=nearer;break;}
      }
    }
  }
  const wet=!legal(pos),wetTime=wet?(prior.wetTime||0)+step:0;
  const lensTarget=terminal&&wet?.72:0;
  const lensSplash=(prior.lensSplash||0)+(lensTarget-(prior.lensSplash||0))*(1-Math.exp(-step*(lensTarget>0?21:9)));
  // Keep the actual player's head within the phone view by changing
  // where the aim is headed, never by instantly applying that rotation.
  let focus=r.crash&&desired.wipeFocus?desired.wipeFocus.clone().lerp(subject,.40):desired.target.clone();
  if(!r.crash){
    const toSubject=subject.clone().sub(pos),toFocus=focus.clone().sub(pos);
    const separation=Math.abs(angleDiff(yawOf(toSubject),yawOf(toFocus)));
    const horizontal=Math.atan(Math.tan(Surf.clamp(desired.fov,50,90)*Math.PI/360)*aspect);
    if(separation>horizontal*.66)focus.lerp(subject,Surf.clamp((separation-horizontal*.60)/Math.max(.12,horizontal),0,.8));
  }
  const d=focus.sub(pos);
  const targetYaw=Math.hypot(d.x,d.z)<.20?prior.yaw:yawOf(d);
  let targetPitch=safePitch(pitchOf(d));
  // The old stabilizer centered a fixed subject point. When the athlete
  // laid back into an invert, the downward fin could leave the image even
  // though the board and head were visible. Use the actual full rig for
  // aerial tilt while leaving the geometry-safe position untouched.
  const aerial=!r.crash&&r.air&&anchors?.length>8;
  const rigDirections=aerial?anchors.map(q=>q.clone().sub(pos)).filter(v=>v.lengthSq()>.04):[];
  if(rigDirections.length){
    const angles=rigDirections.map(pitchOf),low=Math.min(...angles),high=Math.max(...angles);
    const mid=(low+high)*.5+.018;
    targetPitch=safePitch(targetPitch+(mid-targetPitch)*.86);
  }
  // Keep the lens quiet while trimming, except if the actual rider is
  // about to leave the view. This is a framing emergency, not a scene cut.
  const subjectDelta=subject.clone().sub(pos),hFov=Math.atan(Math.tan(Surf.clamp(desired.fov,50,90)*Math.PI/360)*aspect);
  const yawUrgency=Surf.clamp((Math.abs(angleDiff(yawOf(subjectDelta),prior.yaw))-hFov*.57)/Math.max(.10,hFov*.30));
  const pitchUrgency=Surf.clamp((Math.abs(pitchOf(subjectDelta)-prior.pitch)-.33)/.20);
  const calm=tubeBlend*(1-Math.max(yawUrgency,pitchUrgency));
  const yawLimit=Math.min(.080,step*(1.85-.75*calm));
  const yaw=prior.yaw+Surf.clamp(angleDiff(targetYaw,prior.yaw)*(1-Math.exp(-step*(12-4*calm))),-yawLimit,yawLimit);
  const pitchLimit=Math.min(.064,step*(1.55-.62*calm));
  const pitch=safePitch(prior.pitch+Surf.clamp((targetPitch-prior.pitch)*(1-Math.exp(-step*(11-4*calm))),-pitchLimit,pitchLimit));
  let targetFov=desired.fov;
  if(rigDirections.length){
    const vertical=Math.max(...rigDirections.map(v=>Math.abs(pitchOf(v)-pitch)))/.83;
    const horizontal=Math.max(...rigDirections.map(v=>Math.abs(angleDiff(yawOf(v),yaw))))/.88;
    // Anticipate expansion from the moment of launch, so the held invert
    // has room without an emergency snap. Keep the existing zoom limits
    // on landing and through the barrel.
    const need=Math.max(vertical,Math.atan(Math.tan(Math.min(horizontal,1.35))/aspect));
    targetFov=Math.min(aspect<1?93:83,Math.max(desired.fov,aspect<1?73:66,need*360/Math.PI));
  }
  const zoomLimit=aerial?Math.min(1.1,step*30):Math.min(.75,step*18);
  const fov=prior.fov+Surf.clamp(targetFov-prior.fov,-zoomLimit,zoomLimit);
  // A dry recovery can involve an exceptional position correction; don't
  // turn that into the next frame's velocity / a second camera kick.
  const measured=pos.clone().sub(prior.position).multiplyScalar(1/step);
  const v=measured.length()>29?velocity:measured;
  return {r,position:pos,target:pos.clone().add(direction(yaw,pitch)),yaw,pitch,fov,anchor,velocity:v,dry:!wet,wetTime,lensSplash,tubeBlend,terminalGoal};
}

// Neutral trim heading is relative to the translating wave face. During
// a carve, spin or aerial the commanded board heading remains primary.
function trimHeading(r){
  const turn=Math.atan2(r.vx,r.vz??r.speed);
  if(!r.inTube||r.air||r.surfaceSpinning||r.crash)return turn;
  const along=(r.sea.ridge(r.z+.80)-r.sea.ridge(r.z-.80))/1.60;
  const tangent=Math.atan2(along,1),delta=Math.atan2(Math.sin(tangent-turn),Math.cos(tangent-turn));
  const weight=.54*(1-.70*Surf.clamp(Math.abs(r.railLoad||0)));
  return turn+delta*weight;
}
const BreakView = (() => {
  function makeSpray(scene, mobile, gpuWave=false) {
    const count = gpuWave?(mobile?3200:5500):(mobile?6800:13000);
    const g = new THREE.BufferGeometry();
    const a = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    const info = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
    g.setAttribute('position', a);
    g.setAttribute('drop', info);
    const velocity = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    g.setAttribute("velocity", velocity);
    const v = velocity.array;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { pixels: { value: 800 } },
      vertexShader: `attribute vec2 drop;attribute vec3 velocity;
 varying float opacity,elongation; varying vec2 axis; uniform float pixels;
 void main(){
 vec4 p=modelViewMatrix*vec4(position,1.);
 gl_Position=projectionMatrix*p;
 if(drop.x<=0.||p.z>=-.2){opacity=0.;elongation=1.;axis=vec2(0.,1.);gl_PointSize=1.;return;}
 vec3 mv=mat3(modelViewMatrix)*velocity;
 vec2 motion=mv.xy-mv.z*p.xy/p.z;
 axis=length(motion)>.1?normalize(motion):vec2(0.,1.);
 float diameter=drop.y*pixels/max(.2,-p.z);
 elongation=1.+min(1.8,length(motion)*.115);
 float size=diameter*elongation;
 gl_PointSize=clamp(size,1.,18.);
 opacity=smoothstep(0.,.22,drop.x)*smoothstep(.65,2.0,-p.z)*min(1.,size*size)*.91;
 }`,
      fragmentShader: `varying float opacity,elongation;varying vec2 axis;
 void main(){
 if(opacity<.008)discard;
 vec2 p=gl_PointCoord-.5;
 p.y=-p.y;
 vec2 q=vec2(dot(p,vec2(axis.y,-axis.x))*elongation,dot(p,axis));
 float d=length(q);
 float core=1.-smoothstep(.24,.48,d);
 if(core<.008)discard;
 float sparkle=exp(-dot(q-vec2(-.09,.12),q-vec2(-.09,.12))*20.);
 vec3 color=mix(vec3(.64,.84,.93),vec3(1.,.99,.95),.48+.52*sparkle);
 gl_FragColor=vec4(pow(max(color,vec3(0.)),vec3(2.2)),opacity*core);
 }`,
    });
    const points = new THREE.Points(g, mat);
    points.frustumCulled = false;
    points.renderOrder=4;
    scene.add(points);
    let cursor = 0,
      prev;
    function dot(x, y, z, vx, vy, vz, r) {
      const i = cursor++ % count;
      a.setXYZ(i, x, y, z);
      v.set([vx, vy, vz], i * 3);
      info.setXY(i, 0.35 + Math.random() * 0.82, r);
    }
    return (r, dt, edges, px) => {
      if (prev !== r) {
        info.array.fill(0);
        prev = r;
      }
      mat.uniforms.pixels.value = px;
      for (let i = 0; i < count; i++) {
        if (info.getX(i) <= 0) continue;
        info.setX(i, info.getX(i) - dt);
        const drag=1/(1+dt*(.55+0.019/Math.max(.003,info.getY(i))));
        v[3*i]*=drag;
        v[3*i+2]*=drag;
        v[3*i+1]=(v[3*i+1]-dt*9.81)*drag;
        for (let j = 0; j < 3; j++) a.array[3 * i + j] += dt * v[3 * i + j];
      }
      const random = Math.random,
        rate = (mobile ? 1050 : 2350) * dt;
      if (!r.air && !r.crash && r.duck < 0.5)
        for (let i = 0; i < rate; i++) {
          const s = i % 2 ? 1 : -1;
          const f = random(),
            width = .245 + random() * .043;
          const power = 1 + r.land * 2.1 + Math.abs(r.lean) * 0.56;
          const y = r.sea.height(r.x + s * width, r.z - f * 0.38);
          dot(
            r.x + s * width,
            y + 0.08,
            -r.z + f * 0.38,
            r.vx * 0.8 + s * (0.32 + random() * 1.6) * power,
            (1.7 + random() * 2.6) * power,
            -r.speed * 0.53,
            0.002 + random() ** 3 * 0.016,
          );
        }
      // The solid aerated roller is drawn by water.js. Spray adds only
      // fine ballistic droplets, stretched in the direction of travel.
      // Concentrate impact bursts near the contact line, not in mid-air.
      for(let i=0;i<rate*2.9 && edges.length&&!gpuWave;i++){
        const [x,y,z,strength,q]=edges[(random()*edges.length)|0];
        if(q>2){
          const splash=random()<.13;
          dot(x+(random()-.5)*.35,y+random()*.17,z+(random()-.5)*.40,
            .8+random()*3.2,(2.8+random()*(splash?6.2:3.6))*strength,(random()-.36)*2.5,
            (splash?.026+random()*.032:.004+random()**2*.023)*Math.sqrt(strength));
          continue;
        }
        const falling=q>.45&&q<1&&random()<.68;
        dot(x+(random()-.5)*.11,y+(random()-.5)*.10,z+(random()-.5)*.31,
          .6+random()*2.1,falling?-.9-random()*2.7:random()*2.9-.35,(random()-.35)*2.0,
          (.004+random()**2*.034)*Math.sqrt(strength));
      }
      for (let i = 0; i < rate * 0.75; i++) {
        const z = r.z + random() * 36;
        const h = r.sea.height(cameraShore(r)-.2, z);
        if (h < 0.36) continue;
        dot(cameraShore(r)-.35, h, -z, -2 - random() * 3, random() * 6, random() * 2 - 1, 0.005 + random() ** 2 * 0.042);
      }
      info.needsUpdate = a.needsUpdate = velocity.needsUpdate = true;
    };
  }
  async function create(canvas) {
    const mobile = matchMedia('(pointer:coarse)').matches;
    const options=new URLSearchParams(location.search);
    // The main game opens the tested single physical wedge. Explicit
    // legacy volume/swell options remain available for comparison.
    if(!options.has('volume')){options.set('volume','cfd');options.set('big','1');options.set('swell',SwellTransition.defaultRecording);}
    const experimental=options.has('volume')&&options.get('volume')!=='legacy',swellMode=options.get('swell'),waveMix=options.get('volume')==='cfd'&&options.get('big')==='1'&&swellMode==='mixed',longSwell=options.get('volume')==='cfd'&&(swellMode==='peel'||swellMode==='peak'||swellMode==='reef'||swellMode==='hollow'||swellMode==='aframe'||waveMix);
    const availableWedgeRecordings=SwellTransition.ids; // Same physical bank; validated recording set.
    const explicitWedge=CFDWave.isWedgeRecording(swellMode||'')&&availableWedgeRecordings.includes(swellMode);
    const wedgeSet=options.get('single')!=='1'&&options.get('volume')==='cfd'&&options.get('big')==='1'&&explicitWedge&&availableWedgeRecordings.length>1;
    const rotation=wedgeSet?CFDWave.makeRotation(SwellTransition.rotationIds):null;
    const memoryConstrained=SwellTransition.lowMemory({coarse:mobile,touch:navigator.maxTouchPoints||0,width:innerWidth,memory:navigator.deviceMemory||0,ua:navigator.userAgent});
    const navRotation=wedgeSet&&memoryConstrained;
    const initialStem=explicitWedge?swellMode:waveMix||swellMode==='aframe'?'aframe':swellMode==='hollow'?'hollow':swellMode==='reef'?'reef':swellMode==='peak'?'peak':swellMode==='peel'?'peel':'bank';
    if(options.get('volume')==='cfd'&&options.get('big')==='1'&&typeof CFDWave!=='undefined')CFDWave.configureScale((initialStem==='hollow'||CFDWave.isWedgeRecording(initialStem))?2.4:longSwell?2.2:1.9);
    // Do the large streamed decode and contact-index construction before
    // allocating GPU render targets, PBR textures, PMREM or the rider rig.
    // WebKit on phones shares a small memory budget for all of these.
    // A temporary network-failure route is not the requested default.
    // Deliberately selecting this recording with single=1 is not a fallback.
    const backup=initialStem===SwellTransition.fallbackRecording&&options.get('single')==='1'&&options.has('entry');
    canvas.dataset.fallback=backup?'1':'0';
    const bootStage=(message)=>{canvas.dataset.loadStage=message;canvas.dataset.loadLabel=backup?'BACKUP WEDGE · '+message:message;const tag=document.getElementById('tag');if(tag&&!document.getElementById('startOverlay')?.hidden)tag.textContent=canvas.dataset.loadLabel;};
    bootStage('DOWNLOADING THE WAVE…');
    let volume=options.get('volume')==='cfd'&&typeof CFDWave!=='undefined'?await CFDWave.load(undefined,initialStem,{required:initialStem!=='aframe'&&CFDWave.isWedgeRecording(initialStem),timeout:memoryConstrained&&CFDWave.isWedgeRecording(initialStem)?120000:60000,compactStream:memoryConstrained,onProgress:(done,count)=>bootStage(done===count?'CHECKING WAVE DETAIL…':'LOADING WAVE · '+Math.floor(done/count*100)+'%'),onStage:(stage,done,count)=>bootStage(stage==='details'?'DOWNLOADING WAVE DETAIL · '+done+'/'+count:stage==='archives'?'DOWNLOADING WAVE FILES · '+done+'/'+count:'PREPARING WAVE DETAIL…')}).catch(e=>{e.waveLoad=true;throw e;}):experimental&&options.get('volume')!=='shell'&&typeof UnifiedWave!=='undefined'?await UnifiedWave.load():experimental&&typeof VolumeWave!=='undefined'?await VolumeWave.load():null;
    if(volume?.kind==='cfd'){bootStage('PREPARING WAVE PHYSICS…');CFDWave.activate(volume);if(CFDWave.scale>1.3&&typeof CFDFoam!=='undefined')CFDFoam.build(volume);await CFDWave.warmContacts(volume);}
    if(volume?.kind==='union')UnifiedWave.activate(volume);
    // Let the decoder's temporary buffers be collected before WebGL
    // initialization; a failed GPU boot selects a lean path next time.
    await new Promise(resolve=>setTimeout(resolve,0));
    bootStage('PREPARING GRAPHICS…');
    const bootKey='lipline-gpu-boot-v86';let safe=options.get('gfx')==='safe',bootTracked=false;
    if(memoryConstrained)try{
      const previous=Number(sessionStorage.getItem(bootKey)||0);
      if(previous>0&&Date.now()-previous<180000)safe=true;
      sessionStorage.setItem(bootKey,String(Date.now()));bootTracked=true;
    }catch{}
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !mobile,
      powerPreference: 'high-performance',
    });
    THREE.ColorManagement.enabled = true;
    renderer.outputEncoding = THREE.sRGBEncoding;
    const scene = new THREE.Scene(),
      camera = new THREE.PerspectiveCamera(60, 1, 0.035, 600);
    scene.fog = new THREE.FogExp2(0xb4d4e6, 0.0018);
    // Low-resolution prefiltered environment for the existing PBR maps.
    // Keep direct solar lighting and the analytical sky authoritative.
    try{if(!safe&&!memoryConstrained&&renderer.capabilities.isWebGL2&&renderer.getContext().getExtension('EXT_color_buffer_float'))scene.environment=makeCoastalEnvironment(renderer).texture;}catch(e){console.warn('Ambient PBR fallback',e.message);}
    scene.add(new THREE.HemisphereLight(0xfff4e6, 0x7baac1, 0.62));
    const sun = new THREE.DirectionalLight(0xffe1b8, 1.48);
    sun.position.set(6.2, 3.4, -7.6);
    scene.add(sun);
    const rim = new THREE.DirectionalLight(0xffdec0, 0.43);
    rim.position.set(-4, 5, 3);
    scene.add(rim);

    const lighting=buildDaylight(renderer,mobile,memoryConstrained,safe);
    let contextLost=false,rendererReady=false;
    canvas.addEventListener('webglcontextlost',e=>{
      e.preventDefault();contextLost=true;canvas.dataset.graphics='context-lost';
      // A late context loss may be permanent. A subsequent reload must
      // have the same safe-mode escape hatch as an interrupted boot.
      if(memoryConstrained)try{sessionStorage.setItem(bootKey,String(Date.now()));bootTracked=true;}catch{}
      // Three automatically recreates its GPU objects if restored; stop
      // drawing rather than repeatedly submitting to a lost context.
    });
    canvas.addEventListener('webglcontextrestored',()=>{
      contextLost=false;canvas.dataset.graphics=safe?'safe':memoryConstrained?'mobile':'full';lighting.resetMotion();if(rendererReady)resize();
    });
    canvas.dataset.graphics=safe?'safe':memoryConstrained?'mobile':'full';
    bootStage('BUILDING THE COAST…');
    await coast(scene,{cfd:options.get('volume')==='cfd',wall:volume?.wall,shoreX:volume?.rampControl?.wideLanding?CFDWave.worldX(volume.bounds[1])+.55:undefined});
    bootStage('READY TO RIDE');
    let surface = buildWater(scene, mobile, volume);
    if(volume?.kind==='cfd')canvas.dataset.recording=volume.recording||volume.swell;
    const pose = buildSurfer(scene);
    pose.root.traverse(o=>o.layers.set(1));
    scene.traverse(o=>{if(o.isLight)o.layers.enable(1);});
    camera.layers.enable(1);
    const gpuSpray=renderer.capabilities.isWebGL2&&renderer.capabilities.maxVertexTextures>0?buildGPUWaveSpray(scene,mobile):null;
    const spray = makeSpray(scene, mobile,!!gpuSpray);
    let renderQuality=1,slowTime=0,lastQualityChange=-10;
    function resize() {
      renderer.setPixelRatio(
        Math.min(devicePixelRatio, Math.sqrt((safe?300000:memoryConstrained?500000:2550000)*renderQuality / (innerWidth * innerHeight))),
      );
      renderer.setSize(innerWidth, innerHeight, false);
      camera.aspect = innerWidth / innerHeight;
      camera.fov = camera.aspect < 1 ? 65 : 53;
      camera.updateProjectionMatrix();
      lighting.resize();
    }
    addEventListener('resize', resize);
    rendererReady=true;resize();
    const airSectionCue=document.getElementById('airSectionCue');
    let cueX=0,cueY=0,cueAge=0;
    let prev,
      t = 0,
      pitch = 0,
      bank = 0,
      yaw = 0,
      chase = null,
      presentation = null;
    let stem=initialStem,prefetch=null,queuedStem=null,prefetchController=null;
    const canRotate=()=>options.get('single')!=='1'&&!navRotation&&(wedgeSet||waveMix&&!volume?.wall);
    const queue=()=>{
      if(!canRotate()||prefetch||queuedStem)return;
      queuedStem=wedgeSet?rotation.next(stem):stem==='aframe'?'hollow':stem==='hollow'?'reef':'aframe';
      if(wedgeSet&&SwellTransition.requiresCoastHandoff(stem,queuedStem))return;
      prefetchController=new AbortController();
      prefetch=CFDWave.fetchSwell(undefined,queuedStem,true,{signal:prefetchController.signal,timeout:25000}).catch(e=>{console.warn('Next swell unavailable',e);return null;});
    };
    const draw=(r, dt, menu) => {
      if(contextLost)return;
      if(volume?.kind==='cfd'&&!r.sea.cfd)CFDWave.bindRide(r,volume);
      t += dt;
      // A sustained low frame rate feels like the rider is jumping
      // between positions. Adapt only render resolution, not physics.
      if(mobile&&!menu){
        slowTime=dt>.038?slowTime+dt:Math.max(0,slowTime-2*dt);
        if(slowTime>.28&&renderQuality>.53&&t-lastQualityChange>.75){
          renderQuality=Math.max(.50,renderQuality*.78);slowTime=0;lastQualityChange=t;resize();
        }
      }
      if(scene.userData.shoreline)scene.userData.shoreline.uniforms.time.value=t;
      const a = r.sea.sample(r.x, r.z);
      const snap = prev !== r;
      prev = r;
      const ease = snap ? 1 : 1 - Math.exp(-(r.sea.cfd&&!r.air?6.8:11) * dt);
      const turn = trimHeading(r);
      const slash = Math.sin(r.bank * Math.PI * 2) * (r.vx < 0 ? -1 : 1);
      const facing=turn+(r.surfaceAngle||0);
      const slope = a.sz * Math.cos(facing) + a.sx * Math.sin(facing);
      const crossSlope = a.sx * Math.cos(facing) - a.sz * Math.sin(facing);
      pitch += ((r.air ? Math.atan2(r.vy, r.speed) : Math.atan(slope) * 0.69) - pitch) * ease;
      bank += ((r.air ? 0 : -Math.atan(crossSlope) * 0.55 + (r.railLoad ?? r.lean) * 0.53 + slash * 0.42 - (r.bottomDrive||0)*.28) - bank) * ease;
      const targetYaw=turn+slash*.55-(r.bottomDrive||0)*.27;
      const deltaYaw=Math.atan2(Math.sin(targetYaw-yaw),Math.cos(targetYaw-yaw));
      yaw+=deltaYaw*ease;
      pose(r, pitch, bank, yaw);
      const edges = surface(r, t);
      spray(r, dt, edges, canvas.height);
      if(gpuSpray)gpuSpray(r,dt,edges,canvas.height);
      const anchors=pose.anchors();
      chase=chooseChase(r,camera.aspect,yaw,dt,surface,snap?null:chase,anchors);
      // The planner's geometry-safe view is a target, not a camera cut.
      // A continuous yaw/pitch presentation rig keeps the horizon upright.
      const view=!r.wide&&r.sea.cfd?stabilizeView(r,camera.aspect,dt,surface,chase,snap?null:presentation,anchors):chase;
      presentation=r.wide?null:view;
      canvas.dataset.lensSplash=String(!r.wide&&!menu?(view.lensSplash||0):0);
      camera.position.copy(view.position);
      if(!r.wide&&Math.abs(camera.fov-view.fov)>.035){camera.fov=view.fov;camera.updateProjectionMatrix();}
      camera.up.set(0,1,0);
      camera.lookAt(view.target);
      // Small discoverability cue anchored to the actual, uncovered
      // rising face. Never draw a marker through a lip or in the flats.
      if(airSectionCue){
        const candidates=!menu&&!r.wide&&!r.crash&&!r.air&&r.phase==='ride'?chase.sectionCandidates||[]:[];
        camera.updateMatrixWorld(true);
        let uv=null,best=Infinity;
        for(const section of candidates){
          const q=section.clone().project(camera);
          if(q.z>=1||Math.abs(q.x)>.85||Math.abs(q.y)>.78)continue;
          // Aim the guide into the readable part of the view, never
          // behind the player or through the actual lip.
          const score=Math.abs(q.x+.34)+.7*Math.abs(q.y-.12);
          if(score<best&&!surface.rayBlocked(view.position,section,null,.045)){uv=q;best=score;}
        }
        const visible=!!uv;
        if(visible){
          const x=(uv.x+1)*50,y=(1-uv.y)*50;
          if(snap||cueAge===0){cueX=x;cueY=y;}else{
            const ease=1-Math.exp(-dt*10);cueX+=(x-cueX)*ease;cueY+=(y-cueY)*ease;
          }
          cueAge+=dt;airSectionCue.style.left=cueX+'%';airSectionCue.style.top=cueY+'%';
          airSectionCue.hidden=cueAge<.065;
        }else{cueAge=0;airSectionCue.hidden=true;}
      }
      // No water cutaway: camera remains outside the crest.
      if (r.wide) {
        if(r.sea.cfd&&r.sea.waveScale>1){
          // Diagnostic overview frames the actual connected crest and
          // rider together, rather than panning away from the larger wave.
          const p=r.sea.frame.peak,fx=(r.x+CFDWave.worldX(p[0]))*.5,fz=(r.z+CFDWave.worldZ(p[2]))*.5;
          camera.fov=camera.aspect<1?66:57;camera.updateProjectionMatrix();
          camera.position.set(fx+1.5,r.sea.data.bounds[3]>25?(camera.aspect<1?57:47):camera.aspect<1?(r.sea.data.bounds[3]>11?42:31):(r.sea.data.bounds[3]>11?34:25),-fz+5);
          camera.lookAt(fx,.5,-fz);
        }else{
          camera.position.set(r.x + 8, 16, -r.z + 6);
          camera.lookAt(r.x + 4, 1, -r.z - 5);
        }
      }
      lighting.begin();
      renderer.render(scene, camera);
      // Playability failsafe: dry geometry, the core rig, or several
      // hidden limbs require assist. An isolated dipping fin does not.
      // Preserve rider visibility when no adequate natural view exists.
      if(!r.wide&&chase.fallback&&!r.crash&&!r.sea.cfd){
        renderer.autoClear=false;
        renderer.clearDepth();
        camera.layers.set(1);
        renderer.render(scene,camera);
        camera.layers.enable(0);
        renderer.autoClear=true;
      }
      lighting.finish(camera,{dt,speed:Math.hypot(r.vx||0,r.vz||0),reset:snap||menu||r.wide||!!r.crash||!!r.groundLost});
      if((bootTracked||canvas.dataset.loadStage!=='PLAYABLE')&&!renderer.getContext().isContextLost()){
        if(bootTracked)try{sessionStorage.removeItem(bootKey);}catch{}
        bootTracked=false;canvas.dataset.loadStage='PLAYABLE';
      }
      // Start the next compressed download after the first complete frame.
      if(canRotate()&&!prefetch)queue();
    };
    // The document's actual loaded recording may differ from the
    // canonical entry URL during a mobile handoff or recovery. The
    // heat controller restarts from that entry with a fresh document.
    draw.needsNewHeat=href=>SwellTransition.needsNewHeat(stem,options.get('single')==='1',href);
    // On phones, re-use the decoded physical recording for normal riding
    // and retry. Only the separate Next Swell control may initiate a new
    // download. This also covers recovery single mode, avoiding reloads.
    draw.repeatResident=memoryConstrained&&CFDWave.isWedgeRecording(stem);
    if(wedgeSet)draw.nextRecording=()=>{if(navRotation)return rotation.next(stem);queue();return SwellTransition.requiresCoastHandoff(stem,queuedStem)?queuedStem:null;};
    if(canRotate())draw.nextSwell=async()=>{
      queue();
      // A slow or suspended network response must never stop the heat forever.
      let timer;const asset=await Promise.race([prefetch,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),1800);})]);clearTimeout(timer);
      if(!asset){prefetchController?.abort();prefetch=null;queuedStem=null;return false;}
      const next=queuedStem;
      if(asset.stem!==next||wedgeSet&&(!asset.motion||!asset.look||!asset.normals)){
        console.warn('Incomplete next recording; keeping the current swell');prefetch=null;queuedStem=null;return false;
      }
      // Decode while the current data is valid, then atomically swap.
      // Only the one active decoded archive remains after this returns.
      const oldScale=CFDWave.scale;CFDWave.configureScale((next==='hollow'||CFDWave.isWedgeRecording(next))?2.4:next==='bank'?1.9:2.2);
      let incoming,incomingSurface;try{incoming=await CFDWave.openSwell(asset);
        if(wedgeSet&&JSON.stringify(incoming.wall)!==JSON.stringify(volume.wall))throw Error('Different breakwall in wedge set');
        CFDFoam.build(incoming);await CFDWave.warmContacts(incoming);incomingSurface=buildWater(scene,mobile,incoming);}
      catch(e){CFDWave.configureScale(oldScale);console.warn('Could not decode next swell',e);prefetch=null;queuedStem=null;return false;}
      surface.dispose();
      volume=incoming;CFDWave.activate(incoming);surface=incomingSurface;canvas.dataset.recording=incoming.recording||incoming.swell;
      stem=next;prev=null;chase=null;prefetch=null;queuedStem=null;return true;
    };
    return draw;
  }
  return { create };
})();
