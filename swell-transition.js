// A phone must not decode two full 3D recordings at once. A navigation
// handoff preserves the heat while WebKit releases the outgoing document.
// The handoff contains only local game state and is consumed exactly once.
const SwellTransition=(()=>{
  const KEY='lipline-wave-handoff-v1',ids=['aframe','aframe-1035','aframe-107'],rotationIds=['aframe-107','aframe-1035'],defaultRecording='aframe-107';
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  function lowMemory(env={}){
    return !!(env.coarse||env.touch>0||env.width<=700||env.memory>0&&env.memory<=4||/iPhone|iPad|iPod/i.test(env.ua||''));
  }
  function valid(h,token,now=Date.now()){
    return !!h&&h.token===token&&ids.includes(h.recording)&&Number.isFinite(h.created)&&now-h.created>=0&&now-h.created<180000&&Number.isFinite(h.clock)&&h.clock>0&&h.clock<=40&&Number.isFinite(h.total)&&h.total>=0&&h.total<=1e7&&Number.isInteger(h.wave)&&h.wave>0&&h.wave<=1000&&Number.isInteger(h.seed)&&h.seed>=0&&h.seed<=65534&&typeof h.wide==='boolean'&&Number.isInteger(h.tries)&&h.tries>=0&&h.tries<=2;
  }
  function make({recording,clock,total,wave,seed,wide},now=Date.now()){
    return {token:now.toString(36)+'-'+Math.random().toString(36).slice(2,10),created:now,recording,clock:clamp(clock,.01,40),total:clamp(total,0,1e7),wave,seed:((seed%65535)+65535)%65535,wide:!!wide,tries:0};
  }
  function nextUrl(h,href){
    const url=new URL(href);url.searchParams.set('volume','cfd');url.searchParams.set('big','1');url.searchParams.set('swell',h.recording);url.searchParams.set('resume',h.token);if(h.single)url.searchParams.set('single','1');return url.href;
  }
  function read(storage,href,now=Date.now()){
    try{const u=new URL(href),token=u.searchParams.get('resume');if(!token)return null;const h=JSON.parse(storage.getItem(KEY)||'null');return valid(h,token,now)&&h.recording===u.searchParams.get('swell')?h:null;}catch{return null;}
  }
  function save(storage,h){try{storage.setItem(KEY,JSON.stringify(h));return storage.getItem(KEY)!=null;}catch{return false;}}
  function consume(storage){try{storage.removeItem(KEY);}catch{}}
  function fallback(h){return {...h,recording:'aframe',tries:0,single:true,created:Date.now()};}
  function cleanUrl(href){const u=new URL(href);u.searchParams.delete('resume');return u.href;}
  return {ids,rotationIds,defaultRecording,lowMemory,valid,make,nextUrl,read,save,consume,fallback,cleanUrl};
})();
if(typeof module!=='undefined')module.exports=SwellTransition;
