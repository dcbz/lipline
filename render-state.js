// Interpolate the last two fixed physics samples for rendering only.
// The solver, controls, scoring and contact are never advanced here.
(function(root){
  const keys=['x','y','z','t','vx','vy','vz','speed','height','angle','surfaceAngle','airYaw','airPitch','airStyle','railLoad','lean','legs','duck','bank','bottomDrive','backflipRecovery','air','crash','trickProgress','phaseTime'];
  const angles=new Set(['angle','surfaceAngle','airYaw','airPitch']);
  const lerp=(a,b,t)=>a+(b-a)*t;
  const angle=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
  function make(frameAt){
    let source=null,previous={},proxy=null,sea=null,valid=false,prevAir=false,prevCrash=false,prevPhase=null,prevTime=0,oldBoard=null,oldRot=null;
    function capture(r){
      if(!r.sea?.cfd){valid=false;return;}
      if(source!==r){source=r;proxy=Object.create(r);sea=Object.create(r.sea);proxy.sea=sea;}
      for(const k of keys)previous[k]=r[k];
      prevPhase=r.phase;prevAir=!!r.air;prevCrash=!!r.crash;prevTime=r.sea.time;
      oldBoard=r.wipeBoard?{...r.wipeBoard}:null;oldRot=r.wipeRot?{...r.wipeRot}:null;
      valid=true;
    }
    function view(r,alpha){
      if(!r.sea?.cfd)return r;
      if(source!==r||!valid){capture(r);alpha=1;}
      // Never blend across launch, touchdown or a wipeout discontinuity.
      const f=r.phase===prevPhase&&!!r.air===prevAir&&!!r.crash===prevCrash?Math.max(0,Math.min(1,alpha)):1;
      for(const k of keys){const a=previous[k],b=r[k];proxy[k]=Number.isFinite(a)&&Number.isFinite(b)?(angles.has(k)?angle(a,b,f):lerp(a,b,f)):b;}
      // Render wave and rider at the identical interpolated clock; the
      // actual physics sea remains untouched and authoritative.
      sea.time=lerp(prevTime,r.sea.time,f);sea.frame=frameAt(r.sea.data,sea.time);
      for(const [key,old] of [['wipeBoard',oldBoard],['wipeRot',oldRot]]){
        const cur=r[key];if(cur&&old){const o=proxy[key]&&proxy[key]!==cur?proxy[key]:{};for(const k in cur)o[k]=typeof cur[k]==='number'&&typeof old[k]==='number'?lerp(old[k],cur[k],f):cur[k];proxy[key]=o;}else proxy[key]=cur;
      }
      return proxy;
    }
    return {capture,view,reset(){source=null;proxy=null;sea=null;valid=false;}};
  }
  root.RenderInterpolation={make};
  if(typeof module==='object')module.exports={make};
})(typeof globalThis==='object'?globalThis:this);
