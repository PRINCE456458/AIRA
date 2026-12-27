import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshSurfaceSampler} from 'three/addons/math/MeshSurfaceSampler.js';
export const DOTS=66000;
export type Cloud={p:Float32Array;n:Float32Array;part:Float32Array;rand:Float32Array;shade:Float32Array;minX:number;maxX:number};
export async function loadCloud(progress:(p:number)=>void,signal:AbortSignal):Promise<Cloud>{
 const response=await fetch(import.meta.env.BASE_URL+'aira-portrait.glb',{signal});if(!response.ok)throw Error('Model download failed');let bytes:ArrayBuffer;
 if(response.body){const size=Number(response.headers.get('content-length'))||1481612,reader=response.body.getReader(),chunks:Uint8Array[]=[];let count=0;while(true){let {value,done}=await reader.read();if(done)break;if(value){chunks.push(value);count+=value.length;progress(Math.min(.98,count/size))}}const all=new Uint8Array(count);let offset=0;for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.length}bytes=all.buffer}else{bytes=await response.arrayBuffer()}
 if(signal.aborted)throw Error('Aborted');const gltf=await new GLTFLoader().parseAsync(bytes,'');gltf.scene.updateMatrixWorld(true);let mesh:THREE.Mesh|undefined;gltf.scene.traverse(o=>{if(!mesh&&(o as THREE.Mesh).isMesh)mesh=o as THREE.Mesh});if(!mesh)throw Error('Model has no mesh');const geo=mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);if(!geo.getAttribute('normal'))geo.computeVertexNormals();const sampler=new MeshSurfaceSampler(new THREE.Mesh(geo)).build(),v=new THREE.Vector3(),normal=new THREE.Vector3();
 const C=DOTS*5,candidates=new Float32Array(C*6),bins=new Map<string,number[]>(),leaves:number[]=[],face=new Map<string,number>(),grid=new Map<string,{x:number;y:number;z:number;count:number}>();
 const cell=(x:number,y:number,z:number,r:number)=>Math.floor(x/r)+','+Math.floor(y/r)+','+Math.floor(z/r);
 for(let i=0;i<C;i++){sampler.sample(v,normal);const {x,y,z}=v,o=i*6;candidates.set([x,y,z,normal.x,normal.y,normal.z],o);const leaf=x>.13&&y>.6&&(x-.02)**2+(z+.06)**2>.035;
 if(leaf){if(Math.random()<.6)leaves.push(i)}else{let k=cell(x,y,z,.022),arr=bins.get(k);if(arr)arr.push(i);else bins.set(k,[i])}
 if(normal.z>=.2&&Math.abs(x)<.32&&y>.2&&y<.45){const k=Math.floor(x/.01)+','+Math.floor(y/.01);face.set(k,Math.max(face.get(k)??-99,z))}
 if(i<C/2){const k=cell(x,y,z,.03);let g=grid.get(k);if(!g)grid.set(k,{x,y,z,count:1});else{g.x+=x;g.y+=y;g.z+=z;g.count++}}
 }
 const visor:{x:number;y:number;z:number;nx:number;ny:number;nz:number;part:number}[]=[];const W=.215,clearance=.028,top=(x:number)=>.378-.022*(x/W)**2,bottom=(x:number)=>.282+.032*Math.exp(-((x/.034)**2))+.026*(x/W)**4;
 const height=(x:number,y:number)=>{let z=-99;const ix=Math.floor(x/.01),iy=Math.floor(y/.01);for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)z=Math.max(z,face.get((ix+a)+','+(iy+b))??-99);return z};
 let front=-99;for(let x=-.06;x<=.06;x+=.01)for(let y=.30;y<=.36;y+=.01)front=Math.max(front,height(x,y));front+=clearance;let wrap=Infinity;for(let x=-W;x<=W;x+=.01){if(Math.abs(x)<.05)continue;let need=-99;for(let y=bottom(x);y<=top(x);y+=.01)need=Math.max(need,height(x,y));if(need>-50)wrap=Math.min(wrap,(front-need-.7*clearance)/(x*x))}
 if(!Number.isFinite(wrap)||wrap<.1||wrap>8)wrap=2.4;if(front<-50)front=.35;
 function vd(x:number,y:number,part:number,offset=0,zOverride?:number){let z=zOverride??front-wrap*x*x+offset,nn=Math.hypot(2*wrap*x,1);visor.push({x:x+(Math.random()-.5)*.0016,y:y+(Math.random()-.5)*.0016,z:z+(Math.random()-.5)*.001,nx:2*wrap*x/nn,ny:0,nz:1/nn,part})}
 for(let i=0;i<950;i++){let x=(Math.random()*2-1)*W;vd(x,top(x)-Math.random()**2*.016,3,.004)}for(let i=0;i<380;i++){let x=(Math.random()*2-1)*W;vd(x,bottom(x)+(Math.random()-.5)*.004,3,.002)}for(let i=0;i<1500;i++){let x=(Math.random()*2-1)*W;vd(x,THREE.MathUtils.lerp(bottom(x),top(x),Math.random()),4)}
 for(const sign of [-1,1])for(let i=0;i<70;i++){let x=sign*W;vd(x,THREE.MathUtils.lerp(bottom(x),top(x),Math.random()),3);let t=Math.random();vd(x+sign*.03*t,top(x)-.008,3,0,front-wrap*x*x-.15*t)}
 const leafCount=Math.min(leaves.length,12000),need=DOTS-visor.length-leafCount;let cap=1;const counts=[...bins.values()];while(counts.reduce((sum,a)=>sum+Math.min(a.length,cap),0)<1.8*need&&cap<1000)cap++;let pool:number[]=[];for(const a of counts)pool.push(...a.slice(0,cap));for(let i=pool.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]]}
 const p=new Float32Array(DOTS*3),n=new Float32Array(DOTS*3),part=new Float32Array(DOTS),rand=new Float32Array(DOTS),shade=new Float32Array(DOTS*2);let idx=0,minX=99,maxX=-99;
 function add(x:number,y:number,z:number,nx:number,ny:number,nz:number,pt:number){if(idx>=DOTS)return;const o=idx*3;p.set([x*2.8,y*2.8-.68,z*2.8],o);n.set([nx,ny,nz],o);part[idx]=pt;rand[idx]=Math.random();if(pt>1){minX=Math.min(minX,p[o]);maxX=Math.max(maxX,p[o])}let g=grid.get(cell(x,y,z,.03));if(g){const ridge=-((g.x/g.count-x)*nx+(g.y/g.count-y)*ny+(g.z/g.count-z)*nz)/.03;shade[idx*2]=THREE.MathUtils.clamp(ridge*3,-1,1);shade[idx*2+1]=THREE.MathUtils.clamp(1-g.count/14,0,1)}idx++}
 function addCandidate(i:number,pt:number){let o=i*6;add(candidates[o],candidates[o+1],candidates[o+2],candidates[o+3],candidates[o+4],candidates[o+5],pt)}
 for(const i of pool.slice(0,need))addCandidate(i,1);for(const i of leaves.slice(0,leafCount))addCandidate(i,2);for(const v of visor)add(v.x,v.y,v.z,v.nx,v.ny,v.nz,v.part);while(idx<DOTS)addCandidate(Math.floor(Math.random()*C),1);geo.dispose();gltf.scene.traverse(o=>{if((o as THREE.Mesh).isMesh){const m=o as THREE.Mesh;m.geometry.dispose();(Array.isArray(m.material)?m.material:[m.material]).forEach(x=>x.dispose())}});progress(1);return {p,n,part,rand,shade,minX,maxX}
}
