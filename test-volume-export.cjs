const fs=require('fs'),vm=require('vm'),path=process.argv[2],time=+process.argv[3],out=process.argv[4];
const THREE=require(path+'/three.min.js'),Surf=require(path+'/ocean'),Line=require(path+'/ride'),env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array};vm.createContext(env);
vm.runInContext(fs.readFileSync(path+'/rider-human.js','utf8'),env);
for(const [file,code] of [['volume-wave.js','this.volume=VolumeWave'],['water.js','this.water=buildWater'],['surfer.js','this.rig=buildSurfer'],['break.js','this.chase=chooseChase']])vm.runInContext(fs.readFileSync(path+'/'+file,'utf8')+'\n'+code+';',env);
const r=Line.startRide('wedge',0,0);for(let i=0;i<time*90;i++)Line.step(r,{steer:r.phase==='ride'&&r.rideTime<.8?-.43:0},1/90);
const data=Array.from({length:13},(_,i)=>{const b=fs.readFileSync(path+'/wave-assets/shell-'+String(i).padStart(2,'0')+'.bin');return env.volume.decode(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength))});
const scene=new THREE.Scene(),water=env.water(scene,false,process.env.NO_VOLUME?null:data),pose=env.rig(scene),wave=scene.children[0],player=pose.root,vol=process.env.NO_VOLUME?null:scene.children[1];
const a=r.sea.sample(r.x,r.z),yaw=env.chase?Math.atan2(r.vx,r.vz):0,pitch=Math.atan(a.sz*Math.cos(yaw)+a.sx*Math.sin(yaw))*.69,bank=-Math.atan(a.sx)*.55;
pose(r,pitch,bank,yaw);water(r,r.t);
player.updateMatrixWorld(true);const c=env.chase(r,16/9,yaw,.016,water,null,pose.anchors?pose.anchors():undefined);
console.error("chase",c.obstructed,c.position.toArray(),c.target.toArray(),c.blocked,c.dry);const camera=new THREE.PerspectiveCamera(c.fov,16/9,.035,600);camera.position.copy(c.position);camera.lookAt(c.target);camera.updateMatrixWorld(true);
const geom=wave.geometry,mat=wave.material,rd={p:[],n:[],c:[]},p=new THREE.Vector3(),n=new THREE.Vector3(),nm=new THREE.Matrix3(),col=new THREE.Color();
player.traverse(m=>{if(!m.isMesh||!m.visible)return;nm.getNormalMatrix(m.matrixWorld);const g=m.geometry,ps=g.attributes.position,ns=g.attributes.normal,cs=g.attributes.color,idx=g.index;const count=idx?idx.count:ps.count;for(let j=0;j<count;j++){const i=idx?idx.getX(j):j; p.fromBufferAttribute(ps,i);if(m.isSkinnedMesh)m.boneTransform(i,p);p.applyMatrix4(m.matrixWorld);n.fromBufferAttribute(ns,i).applyNormalMatrix(nm);let material=Array.isArray(m.material)?m.material[(g.groups.find(x=>j>=x.start&&j<x.start+x.count)||{}).materialIndex||0]:m.material;col.copy(material.color||new THREE.Color(0x808080));if(cs)col.multiply(new THREE.Color(cs.getX(i),cs.getY(i),cs.getZ(i)));rd.p.push(...p.toArray());rd.n.push(...n.toArray());rd.c.push(...col.toArray());}});
let uniforms={projectionMatrix:camera.projectionMatrix.toArray(),viewMatrix:camera.matrixWorldInverse.toArray(),cameraPosition:camera.position.toArray()};for(let [name,v] of Object.entries(mat.uniforms))uniforms[name]=v.value?.toArray?v.value.toArray():v.value;
const jet=wave.children[0],jetExport=jet?{vertex:jet.material.vertexShader,fragment:jet.material.fragmentShader,position:Array.from(jet.geometry.attributes.position.array),data:Array.from(jet.geometry.attributes.jetData.array),index:Array.from(jet.geometry.index.array)}:null;
const cloud=wave.children[1],cloudExport=cloud?{vertex:cloud.material.vertexShader,fragment:cloud.material.fragmentShader,position:[],centers:[],styles:[]}:null;
if(cloud){const cg=cloud.geometry,centers=cg.attributes.center,styles=cg.attributes.puff,quad=cg.attributes.position,ii=cg.index;
 for(let i=0;i<centers.count;i++){
  if(styles.getZ(i)<.025)continue;
  for(let j=0;j<ii.count;j++){const n=ii.getX(j);cloudExport.position.push(quad.getX(n),quad.getY(n),quad.getZ(n));cloudExport.centers.push(centers.getX(i),centers.getY(i),centers.getZ(i));cloudExport.styles.push(styles.getX(i),styles.getY(i),styles.getZ(i),styles.getW(i));}
 }}
const combine=k=>Array.from(geom.attributes[k].array).concat(vol&&vol.visible?Array.from(vol.geometry.attributes[k].array):[]);
const combinedIndex=Array.from(geom.index.array).concat(vol&&vol.visible?Array.from(vol.geometry.index.array,i=>i+geom.attributes.position.count):[]);
fs.writeFileSync(out,JSON.stringify({vertex:mat.vertexShader,fragment:mat.fragmentShader,uniforms,position:combine('position'),normal:combine('normal'),surf:combine('surf'),flow:combine('flowUV'),inner:combine('inner'),ground:combine('ground'),index:combinedIndex,rider:rd,jet:jetExport,cloud:cloudExport,assist:c.obstructed>0}));
