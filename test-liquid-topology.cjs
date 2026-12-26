const fs=require('node:fs'),assert=require('node:assert/strict');
for(const frame of [0,2,4,6,7,8,9,10,12,16,24]){
 const path='wave-assets/union-'+String(frame).padStart(2,'0')+'.bin',b=fs.readFileSync(path),n=b.readUInt32LE(0),m=b.readUInt32LE(4);
 assert.equal(b.length,8+6*n+2*m);assert.equal(m%3,0);const root=new Uint32Array(n);for(let i=0;i<n;i++)root[i]=i;
 const find=i=>{while(root[i]!==i){root[i]=root[root[i]];i=root[i]}return i;};
 for(let k=8+6*n;k<b.length;k+=6){const a=find(b.readUInt16LE(k)),c=find(b.readUInt16LE(k+2)),d=find(b.readUInt16LE(k+4));root[c]=a;root[d]=a;}
 const sz=new Map();for(let i=0;i<n;i++){const a=find(i);sz.set(a,(sz.get(a)||0)+1);}
 const largest=Math.max(...sz.values()),fraction=largest/n;
 assert.ok(fraction>.95,'base and plunging lip belong to the same connected liquid surface');
 console.log(frame,{vertices:n,triangles:m/3,connected:fraction,components:sz.size});
}
