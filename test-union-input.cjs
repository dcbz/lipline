const fs=require('node:fs'),vm=require('node:vm'),Surf=require('./ocean'),Line=require('./ride');
const env={Surf,console,DataView,Uint16Array,Int16Array};vm.createContext(env);vm.runInContext(fs.readFileSync(__dirname+'/unified-wave.js','utf8')+'\nthis.union=UnifiedWave;',env);
const data={kind:'union',frames:[0,2,4,6,7,8,9,10,12,16,24].map(i=>{
 const b=fs.readFileSync(__dirname+'/wave-assets/union-'+String(i).padStart(2,'0')+'.bin'),f=fs.readFileSync(__dirname+'/wave-assets/floor-'+String(i).padStart(2,'0')+'.bin');
 const m=env.union.decode(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));m.floor=new Int16Array(f.buffer.slice(f.byteOffset,f.byteOffset+f.byteLength));const sb=fs.readFileSync(__dirname+'/wave-assets/support-'+String(i).padStart(2,'0')+'.bin');m.support=new Int16Array(sb.buffer.slice(sb.byteOffset,sb.byteOffset+sb.byteLength));return m;
})};
const start=Line.startRide;
Line.startRide=(...args)=>env.union.bindRide(start(...args),data);
require('./test-human-air.cjs');
