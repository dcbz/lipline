// A phone must not decode two full 3D recordings at once. A navigation
// handoff preserves the heat while WebKit releases the outgoing document.
// The handoff contains only local game state and is consumed exactly once.
const SwellTransition=(()=>{
  const KEY='lipline-wave-handoff-v1',ids=['aframe','aframe-1035','aframe-107','aframe-hi','aframe-hero','aframe-sidewash','aframe-multi'],rotationIds=['aframe-hi','aframe-hero','aframe-107','aframe-1035','aframe-sidewash','aframe-multi'],defaultRecording='aframe-multi',fallbackRecording='aframe-107';
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const wideGeometry=stem=>(stem==="aframe-sidewash"||stem==="aframe-multi");
  const requiresCoastHandoff=(from,to)=>!!to&&wideGeometry(from)!==wideGeometry(to);
  function lowMemory(env={}){
    return !!(env.coarse||env.touch>0||env.width<=700||env.memory>0&&env.memory<=4||/iPhone|iPad|iPod/i.test(env.ua||''));
  }
  // Store only the original game's query string, never a target origin
  // or a full URL. A handoff has a temporary recording; a new heat
  // and a refreshed/shared URL should keep the player's entry choice.
  const internal=['resume','restart','entry'];
  function entrySearch(search){
    if(typeof search!=='string'||search.length>2048||search&&search[0]!=='?')return null;
    const p=new URLSearchParams(search);
    for(const key of internal)p.delete(key);
    const q=p.toString();return q?'?'+q:'';
  }
  function cleanEntry(href,h=null){
    const u=new URL(href),p=u.searchParams;
    const saved=entrySearch(h?.entry??p.get('entry')??null);
    if(saved!==null)u.search=saved;
    else if(h||p.has('resume')){ // Upgrade a CFD58 handoff without an original-entry field.
      for(const k of ['volume','big','swell','single',...internal])p.delete(k);
    }else for(const key of internal)p.delete(key);
    return u.href;
  }
  function entryRecording(href){
    const p=new URL(href).searchParams;
    if(!p.has('volume'))return defaultRecording;
    return p.get('volume')==='cfd'&&p.get('big')==='1'&&ids.includes(p.get('swell'))?p.get('swell'):null;
  }
  function needsNewHeat(stem,single,href){
    const desired=entryRecording(href);
    const requestedSingle=new URL(href).searchParams.get('single')==='1';
    if(!desired)return false;
    // A successful rotating heat can restart the already decoded swell.
    // Only a fallback single-mode or explicit single recording needs a
    // new document. The canonical entry still controls a fresh page load.
    if(!single&&!requestedSingle&&rotationIds.includes(stem)&&rotationIds.includes(desired))return false;
    return stem!==desired||!!single!==requestedSingle;
  }
  function restartUrl(href){
    const u=new URL(cleanEntry(href));u.searchParams.set('restart','1');return u.href;
  }
  // Graphics recovery is distinct from a network/recording fallback:
  // restart the exact resident recording, not the canonical first wave.
  function graphicsRecoveryUrl(href,recording,start=false,backup=false){
    const u=new URL(cleanEntry(href));
    // Keep a backup's provenance through an exceptional GPU restart.
    // Refresh still returns to the requested main recording, now safe.
    if(backup&&recording===fallbackRecording){u.searchParams.set('gfx','safe');return recoveryUrl(u.href,start);}
    if(ids.includes(recording)){
      u.searchParams.set('volume','cfd');u.searchParams.set('big','1');u.searchParams.set('swell',recording);
    }
    u.searchParams.set('gfx','safe');
    if(start)u.searchParams.set('restart','1');
    return u.href;
  }
  function recoveryUrl(href,start=false){
    const u=new URL(href),entry=new URL(cleanEntry(href)).search;
    u.searchParams.set('volume','cfd');u.searchParams.set('big','1');u.searchParams.set('swell',fallbackRecording);u.searchParams.set('single','1');
    u.searchParams.set('entry',entry);u.searchParams.delete('resume');
    if(start)u.searchParams.set('restart','1');else u.searchParams.delete('restart');
    return u.href;
  }
  function valid(h,token,now=Date.now()){
    return !!h&&h.token===token&&ids.includes(h.recording)&&Number.isFinite(h.created)&&now-h.created>=0&&now-h.created<300000&&Number.isFinite(h.clock)&&h.clock>0&&h.clock<=40&&Number.isFinite(h.total)&&h.total>=0&&h.total<=1e7&&Number.isInteger(h.wave)&&h.wave>0&&h.wave<=1000&&Number.isInteger(h.seed)&&h.seed>=0&&h.seed<=65534&&typeof h.wide==='boolean'&&Number.isInteger(h.tries)&&h.tries>=0&&h.tries<=2&&(h.entry===undefined||entrySearch(h.entry)!==null);
  }
  function make({recording,clock,total,wave,seed,wide,entry},now=Date.now()){
    return {token:now.toString(36)+'-'+Math.random().toString(36).slice(2,10),created:now,recording,clock:clamp(clock,.01,40),total:clamp(total,0,1e7),wave,seed:((seed%65535)+65535)%65535,wide:!!wide,tries:0,...(entrySearch(entry)===null?{}:{entry:entrySearch(entry)})};
  }
  function nextUrl(h,href){
    const url=new URL(href);url.searchParams.set('volume','cfd');url.searchParams.set('big','1');url.searchParams.set('swell',h.recording);url.searchParams.set('resume',h.token);if(h.single)url.searchParams.set('single','1');else url.searchParams.delete('single');url.searchParams.delete('restart');url.searchParams.set('entry',new URL(cleanEntry(href,h)).search);return url.href;
  }
  function read(storage,href,now=Date.now()){
    try{const u=new URL(href),token=u.searchParams.get('resume');if(!token)return null;const h=JSON.parse(storage.getItem(KEY)||'null');return valid(h,token,now)&&h.recording===u.searchParams.get('swell')?h:null;}catch{return null;}
  }
  function save(storage,h){try{storage.setItem(KEY,JSON.stringify(h));return storage.getItem(KEY)!=null;}catch{return false;}}
  function consume(storage){try{storage.removeItem(KEY);}catch{}}
  // Failure of an optional heavy swell must never send the player
  // back to the retired original wave. Recover the current heat on the
  // approved wide wedge, using single mode until a new heat begins.
  function fallback(h,now=Date.now()){
    return {...h,token:now.toString(36)+'-'+Math.random().toString(36).slice(2,10),recording:fallbackRecording,tries:0,single:true,created:now};
  }
  function canRecover(h){return !!h&&(h.recording!==fallbackRecording||!h.single);}
  function cleanUrl(href,h=null){return cleanEntry(href,h);}
  return {ids,rotationIds,wideGeometry,requiresCoastHandoff,defaultRecording,fallbackRecording,lowMemory,valid,make,nextUrl,read,save,consume,fallback,canRecover,cleanUrl,cleanEntry,entryRecording,needsNewHeat,restartUrl,recoveryUrl,graphicsRecoveryUrl};
})();
if(typeof module!=='undefined')module.exports=SwellTransition;
