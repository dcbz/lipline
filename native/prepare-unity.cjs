// Copy exact original recording and the measured replay to a Unity project.
// Optional portable hero GLB path is supplied separately after validation.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),project=process.argv[2]&&path.resolve(process.argv[2]);
if(!project||!fs.existsSync(path.join(project,'Assets')))throw Error('Usage: node native/prepare-unity.cjs /path/to/UnityURPProject [lipline-hero-v1.glb]');
const dest=path.join(project,'Assets','StreamingAssets','Lipline'),srcDest=path.join(project,'Assets','Lipline');
if(fs.existsSync(dest)||fs.existsSync(srcDest))throw Error('Choose a fresh Unity project: existing LIPLINE assets were left untouched.');
fs.mkdirSync(dest,{recursive:true});
for(const suffix of ['.cfd.gz','-normals.gz','-look.gz','-motion.gz'])
 fs.copyFileSync(path.join(root,'wave-assets','cfd','aframe-multi'+suffix),path.join(dest,'aframe-multi'+suffix));
execFileSync(process.execPath,[path.join(__dirname,'export-reference.cjs'),dest],{stdio:'inherit'});
fs.cpSync(path.join(__dirname,'Assets','Lipline'),srcDest,{recursive:true,force:false,errorOnExist:true});
if(process.argv[3])fs.copyFileSync(path.resolve(process.argv[3]),path.join(project,'Assets','Lipline','lipline-hero-v1.glb'));
console.log('Copied the exact recording, replay, and preview source. In Unity: Tools > LIPLINE > Create Recorded-Wave Preview.');
