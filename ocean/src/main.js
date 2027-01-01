/* AIRA Ocean: original renderer built from the owner's visual specification.
   No video, remote assets, network SDKs, auth calls or third-party tracking. */
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
const canvas=document.querySelector('#sea'), fallback=document.querySelector('#fallback');
const motion=document.querySelector('#motion'), label=document.querySelector('#renderer');
const root=document.documentElement, back=document.querySelector('#back'), hero=document.querySelector('#hero'), nav=document.querySelector('#nav'), hint=document.querySelector('#hint');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let paused=reduced.matches, playing=false, mode='loading', last=0, elapsed=0, travel=53, steer=0, target=0, throttle=0, pointer=null;
const keys=new Set(), clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), mix=(a,b,t)=>a+(b-a)*t;
const H=10.5, SPAN=12.5*H, SPEED=25, TAU=2*Math.PI;
const samples=[
[-6.25,0,-3.7,.04,-2.6,.2,-1.5,.58,-.8,.86,-.35,.97,-.2,.99,-.09,.985,0,.965,.05,.93,.1,.88,.17,.79,.28,.63,.46,.41,.76,.19,1.2,.04,1.95,-.02,3.1,0,6.25,0],
[-6.25,0,-3.7,.04,-2.4,.2,-1.35,.6,-.68,.89,-.22,1,0,1.01,.2,.96,.38,.84,.27,.86,.1,.85,0,.76,-.02,.58,.1,.33,.4,.1,.9,-.03,1.75,-.02,3.1,0,6.25,0],
[-6.25,0,-3.7,.04,-2.3,.19,-1.3,.57,-.66,.86,-.16,.99,.26,.96,.72,.7,1,.05,.88,.26,.62,.62,.22,.82,-.12,.68,-.16,.37,.08,.08,.5,-.04,1.4,-.02,3.1,0,6.25,0],
[-6.25,0,-3.7,.03,-2.3,.15,-1.35,.4,-.75,.6,-.2,.69,.3,.62,.76,.42,1.08,.08,.98,.1,.82,.14,.55,.16,.3,.12,.34,.03,.55,-.04,.95,-.05,1.6,-.02,3.1,0,6.25,0],
[-6.25,0,-3.7,.02,-2.3,.07,-1.35,.15,-.75,.21,-.2,.24,.3,.22,.76,.15,1.1,.02,1.02,.03,.9,.04,.7,.03,.6,.03,.45,.02,.55,-.02,.9,-.03,1.75,-.02,3.1,0,6.25,0]];
const W=128;
function catmull(a,b,c,d,t){return .5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t)}
const curves=samples.map(p=>Array.from({length:W},(_,i)=>{
 const u=i/(W-1)*18,j=Math.min(17,Math.floor(u)),r=u-j,at=(k,dim)=>p[clamp(k,0,18)*2+dim];
 return [catmull(at(j-1,0),at(j,0),at(j+1,0),at(j+2,0),r),catmull(at(j-1,1),at(j,1),at(j+1,1),at(j+2,1),r)]
}));
const textureData=new Float32Array(W*5*4);
for(let k=0;k<5;k++)for(let i=0;i<W;i++){textureData[(k*W+i)*4]=curves[k][i][0];textureData[(k*W+i)*4+1]=curves[k][i][1];textureData[(k*W+i)*4+3]=1}
const common=`
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.52,v=0.;for(int i=0;i<5;i++){v+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return v;}
float cloud(vec3 ray){vec2 p=ray.xz/max(.075,ray.y+.12);float v=fbm(p*1.6+vec2(.12,6.1));return smoothstep(.51,.70,v)*smoothstep(-.03,.12,ray.y);}
vec3 sky(vec3 ray){float y=max(0.,ray.y);vec3 c=mix(vec3(.68,.83,.91),vec3(.105,.38,.66),pow(y,.46));float cl=cloud(ray);c=mix(c,mix(vec3(.78,.86,.90),vec3(1.,.98,.88),smoothstep(.1,.55,cl)),cl*.94);vec3 sun=normalize(vec3(-.20,.49,-.85));float s=max(dot(ray,sun),0.);return c+vec3(1.,.74,.44)*(pow(s,400.)*2.2+pow(s,15.)*.22);}
`;
const vertex=`
uniform float uTime,uCenter,uPhase;uniform sampler2D uProfiles;varying vec3 vWorld;varying vec2 vUv;varying float vHeight,vPose;
vec2 row(float u,float k){float f=u*127.,i=floor(f);vec2 a=texture2D(uProfiles,vec2((i+.5)/128.,(k+.5)/5.)).rg;vec2 b=texture2D(uProfiles,vec2((min(i+1.,127.)+.5)/128.,(k+.5)/5.)).rg;return mix(a,b,fract(f));}
vec2 profile(float u,float pose){float k=floor(pose);return mix(row(u,k),row(u,min(k+1.,4.)),fract(pose));}
void main(){vUv=uv;float x=position.x;float drift=2.4*sin(x*.045+uTime*.42)+1.4*sin(x*.09-uTime*.63);float advance=clamp((uCenter+42.+x*.28+drift)/95.,0.,1.);float pose=clamp(advance*3.3+.25*sin(x*.04+uPhase),0.,4.);vec2 p=profile(uv.y,pose);float h=10.5*(1.+.12*sin(x*.022+uPhase)+.07*sin(x*.052+uPhase*1.6));float swell=.28*sin(x*.17+(p.x*10.5+uCenter)*.16+uTime*.9)+.09*sin(x*.62-(p.x*10.5+uCenter)*.41-uTime*1.4);vWorld=vec3(x,h*p.y+swell*(1.-clamp(p.y,0.,1.)*.75),uCenter+p.x*10.5+sin(x*.025+uPhase)*1.9);vHeight=p.y;vPose=pose;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}
`;
const fragment=`
precision highp float;uniform float uTime,uRider;varying vec3 vWorld;varying vec2 vUv;varying float vHeight,vPose;
${common}
float cells(vec2 p){vec2 i=floor(p),f=fract(p);float a=10.,b=10.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(float(x),float(y));vec2 z=g+vec2(hash(i+g),hash(i+g+61.))-f;float d=dot(z,z);b=min(b,max(a,d));a=min(a,d);}return b-a;}
void main(){vec3 V=normalize(cameraPosition-vWorld);vec3 N=normalize(cross(dFdx(vWorld),dFdy(vWorld)));if(dot(N,V)<0.)N=-N;
vec2 p=vWorld.xz;float fac=clamp(vHeight,0.,1.);float n=fbm(vec2(p.x*.42,p.y*.28+uTime*.8));float detail=fbm(vec2(p.x*3.4,p.y*1.6-uTime*1.3));vec3 nn=normalize(N+vec3((detail-.5)*.36,0.,(n-.5)*.35));float fres=.03+.72*pow(1.-max(0.,dot(nn,V)),4.);vec3 reflected=sky(normalize(reflect(-V,nn)));vec3 deep=vec3(.016,.12,.20),teal=vec3(.025,.40,.39),trans=vec3(.13,.72,.53);vec3 c=mix(deep,teal,smoothstep(.0,.63,fac));c=mix(c,trans,smoothstep(.70,.99,fac)*(.4+.4*n));c*=.78+.4*n+.16*detail;
vec3 sun=normalize(vec3(-.20,.49,-.85));float spec=pow(max(0.,dot(reflect(-sun,nn),V)),95.)*1.3;vec3 color=mix(c,reflected,fres*.72)+spec*vec3(1.,.90,.72);
float crest=smoothstep(.72,.99,fac)*smoothstep(.38,.72,n);float foam=smoothstep(.80,.96,fac)*(.4+.6*noise(p*1.9))+smoothstep(2.1,3.6,vPose)*smoothstep(.48,.69,n)*smoothstep(.12,.33,fac);float cellular=1.-smoothstep(.02,.12,cells(vec2(p.x*.39,p.y*.45+uTime*.7)+vec2(n*1.5,detail)));foam=clamp(foam*(.50+.8*cellular)+crest*cellular,0.,.9);float wz=vWorld.z;float wake=exp(-pow((vWorld.x-uRider)/(0.4+max(wz,0.)*.15),2.))*smoothstep(-.2,2.,wz)*(1.-smoothstep(10.,26.,wz))*smoothstep(.3,.72,detail)*(.35+.65*cellular);color=mix(color,vec3(.83,.94,.92),clamp(foam+wake,0.,1.));float d=length(cameraPosition-vWorld);color=mix(color,vec3(.40,.62,.73),smoothstep(170.,650.,d));gl_FragColor=vec4(color,1.);}
`;
let R,scene,camera,waves=[],craft,skyMesh,particles,positions,velocities,ages,loadedModels=false,renderScale=1,slowFrames=0,airborneCount=0,wasAirborne=false,ctx;
const vector=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
function makeSky(){
 const geom=new THREE.SphereGeometry(600,40,24);
 return new THREE.Mesh(geom,new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{},vertexShader:'varying vec3 vRay;void main(){vRay=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec3 vRay;'+common+'void main(){gl_FragColor=vec4(sky(normalize(vRay)),1.);}'}));
}
function createWaveData(){
 const t=new THREE.DataTexture(textureData,W,5,THREE.RGBAFormat,THREE.FloatType);t.minFilter=THREE.NearestFilter;t.magFilter=THREE.NearestFilter;t.needsUpdate=true;return t;
}
function buildWaves(){
 const t=createWaveData(), geo=new THREE.PlaneGeometry(680,1,250,127);
 for(let i=0;i<6;i++){
  const m=new THREE.ShaderMaterial({side:THREE.DoubleSide,vertexShader:vertex,fragmentShader:fragment,uniforms:{uTime:{value:0},uRider:{value:0},uCenter:{value:0},uPhase:{value:i*1.17},uProfiles:{value:t}}});
  const mesh=new THREE.Mesh(geo,m);mesh.frustumCulled=false;scene.add(mesh);waves.push(mesh);
 }
}
function sampleHeight(z,x,t,center,phase){
 const p=(z-center-Math.sin(x*.025+phase)*1.9)/H;
 const advance=clamp((center+42+x*.28+2.4*Math.sin(x*.045+t*.42)+1.4*Math.sin(x*.09-t*.63))/95,0,1);
 const pose=clamp(advance*3.3+.25*Math.sin(x*.04+phase),0,4),k=Math.floor(pose),f=pose-k;
 let height=0;
 const get=i=>[mix(curves[k][i][0],curves[Math.min(4,k+1)][i][0],f),mix(curves[k][i][1],curves[Math.min(4,k+1)][i][1],f)];
 for(let i=0;i<W-1;i++){const a=get(i),b=get(i+1);if(p>=Math.min(a[0],b[0])&&p<=Math.max(a[0],b[0]))height=Math.max(height,mix(a[1],b[1],clamp((p-a[0])/(b[0]-a[0]||.0001),0,1)))}
 const swell=.28*Math.sin(x*.17+z*.16+t*.9)+.09*Math.sin(x*.62-z*.41-t*1.4);return height*H*(1+.12*Math.sin(x*.022+phase)+.07*Math.sin(x*.052+phase*1.6))+swell*(1-clamp(height,0,1)*.75);
}
/* Articulated figure: solve joint directions to independently position hands
   and feet on the model. The exact meshes came from the supplied source. */
function poseRider(model){
 const bones={};model.traverse(o=>{if(o.isBone)bones[o.name]=o;if(o.isMesh)o.frustumCulled=false});
 if(!bones.hips)return;const hips=bones.hips;hips.position.set(0,.63,-.49);
 const q=new THREE.Quaternion(),pos=vector(),end=vector();
 const aim=(name,next,target)=>{const a=bones[name],b=bones[next];if(!a||!b)return;model.updateMatrixWorld(true);a.getWorldPosition(pos);b.getWorldPosition(end);const from=end.clone().sub(pos).normalize(),to=target.clone().sub(pos).normalize();q.setFromUnitVectors(from,to);const world=a.getWorldQuaternion(new THREE.Quaternion());world.premultiply(q);const par=a.parent.getWorldQuaternion(new THREE.Quaternion());a.quaternion.copy(par.invert().multiply(world));};
 bones.hips.rotation.x=.38;
 if(bones.spine)bones.spine.rotation.x=.18;
 if(bones.chest)bones.chest.rotation.x=.38;
 if(bones.neck)bones.neck.rotation.x=-.25;
 model.updateMatrixWorld(true);
 for(const [s,k] of [['L',1],['R',-1]]){
  aim('arm'+s,'fore'+s,vector(k*.43,1.0,-.05));aim('fore'+s,'hand'+s,vector(k*.33,.49,.13));
  aim('thigh'+s,'shin'+s,vector(k*.37,.40,.00));aim('shin'+s,'foot'+s,vector(k*.34,.08,-.34));
 }
}
function substituteCraft(){
 const g=new THREE.Group(),yellow=new THREE.MeshStandardMaterial({color:0xf2c230,roughness:.3}),dark=new THREE.MeshStandardMaterial({color:0x142537}),white=new THREE.MeshStandardMaterial({color:0xf7faf8,roughness:.35});
 const hull=new THREE.Mesh(new THREE.SphereGeometry(1,24,14),white);hull.scale.set(.68,.28,1.45);g.add(hull);
 const top=new THREE.Mesh(new THREE.SphereGeometry(1,24,14),yellow);top.scale.set(.55,.23,1.0);top.position.set(0,.18,.20);g.add(top);
 const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.21,.39,4,8),dark);torso.position.set(0,.82,-.3);torso.rotation.x=.43;g.add(torso);
 const head=new THREE.Mesh(new THREE.SphereGeometry(.18,16,12),yellow);head.position.set(0,1.26,-.12);g.add(head);return g;
}
async function loadModels(){
 const L=new GLTFLoader();L.setMeshoptDecoder(MeshoptDecoder);
 const [a,k]=await Promise.all([L.loadAsync('/static/ocean/rider.glb'),L.loadAsync('/static/ocean/craft.glb')]);
 poseRider(a.scene);k.scene.scale.setScalar(1.22);
 const model=new THREE.Group();model.add(a.scene,k.scene);
 for(const obj of [a.scene,k.scene])obj.traverse(m=>{if(m.isMesh){m.frustumCulled=false;m.material.metalness=0;m.material.roughness=.55}});
 model.rotation.y=Math.PI;
 craft.clear();craft.add(model);loadedModels=true;root.dataset.models='ready';
}
const PARTICLES=1100;
function makeSpray(){
 positions=new Float32Array(PARTICLES*3);velocities=new Float32Array(PARTICLES*3);ages=new Float32Array(PARTICLES);ages.fill(-1);
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));
 const tex=document.createElement('canvas');tex.width=tex.height=32;const dc=tex.getContext('2d'),grad=dc.createRadialGradient(16,16,1,16,16,16);grad.addColorStop(0,'rgba(255,255,255,1)');grad.addColorStop(.5,'rgba(255,255,255,.55)');grad.addColorStop(1,'rgba(255,255,255,0)');dc.fillStyle=grad;dc.fillRect(0,0,32,32);
 const s=new THREE.PointsMaterial({map:new THREE.CanvasTexture(tex),color:0xf2ffff,size:.23,transparent:true,opacity:.85,depthWrite:false,blending:THREE.AdditiveBlending,sizeAttenuation:true});
 particles=new THREE.Points(g,s);particles.frustumCulled=false;scene.add(particles);
}
let sprayCursor=0;
function updateSpray(dt,air){
 if(dt>0){
 const count=air?5:22;for(let i=0;i<count;i++){const j=sprayCursor++%PARTICLES,ii=3*j,r=Math.random()-.5;positions[ii]=craft.position.x+r*.8;positions[ii+1]=craft.position.y-.18;positions[ii+2]=craft.position.z+.7;velocities[ii]=r*4.0;velocities[ii+1]=Math.random()*2.6+.25;velocities[ii+2]=2.5+Math.random()*7;ages[j]=.5+Math.random()*.9}
 for(let j=0;j<PARTICLES;j++){const i=j*3;if(ages[j]<=0){positions[i+1]=-90;continue}ages[j]-=dt;positions[i]+=velocities[i]*dt;positions[i+1]+=velocities[i+1]*dt;positions[i+2]+=velocities[i+2]*dt;velocities[i+1]-=dt*6.5;}
 particles.geometry.attributes.position.needsUpdate=true;
 }
}
function resize(){
 const w=innerWidth,h=innerHeight;canvas.width=w;canvas.height=h;fallback.width=w;fallback.height=h;
 if(!R)return;const cap=Math.min(devicePixelRatio||1,1.45,Math.sqrt(1500000/(w*h)))*renderScale;R.setPixelRatio(cap);R.setSize(w,h,false);camera.aspect=w/h;camera.fov=w/h<.9?65:47;camera.updateProjectionMatrix();
}
function draw3d(t,dt){
 const center=(travel%SPAN)-SPAN/2, sequence=Math.floor(travel/SPAN);
 for(let i=0;i<waves.length;i++){const m=waves[i].material;m.uniforms.uTime.value=t;m.uniforms.uCenter.value=center+(i-4)*SPAN;m.uniforms.uPhase.value=(i-sequence)*1.17;waves[i].visible=m.uniforms.uCenter.value>-540&&m.uniforms.uCenter.value<80}
 const x=steer*4+1.5*Math.sin(t*.71);for(const m of waves)m.material.uniforms.uRider.value=x;const phase=(4-sequence)*1.17;const surface=sampleHeight(0,x,t,center,phase);const slope=sampleHeight(-.55,x,t,center,phase)-sampleHeight(.55,x,t,center,phase);
 const cycle=(center+5)/17, jump=cycle>0&&cycle<1?Math.sin(Math.PI*cycle)*4.6:0;const trick=jump>0&&!playing?Math.sin(Math.PI*cycle)*(sequence%2===0?.75:-.95):0;const air=jump>.4;if(air&&!wasAirborne)root.dataset.airborneCount=String(++airborneCount);wasAirborne=air;root.dataset.rideState=air?"airborne":"riding";
 craft.position.set(x,surface+.32+jump,0);craft.rotation.set(clamp(-slope*.47,-.52,.65)-jump*.06,-steer*.32+Math.sin(t*.71)*.18,-steer*.35+Math.sin(t*1.1)*.1+trick);
 const portrait=camera.aspect<.9;camera.position.set(x*.25,Math.max(4.1,craft.position.y*.48+3.8),portrait?19:15);camera.lookAt(x*.38+(playing||portrait?0:7.2),portrait?1.0:2.2,-25);skyMesh.position.copy(camera.position);
 updateSpray(dt,jump>.5);R.render(scene,camera);
}
function drawFallback(t){
 const c=ctx,w=fallback.width,h=fallback.height;if(!c||!w||!h)return;let g=c.createLinearGradient(0,0,0,h*.55);g.addColorStop(0,'#22679e');g.addColorStop(.7,'#85bdd6');g.addColorStop(1,'#d2e5ec');c.fillStyle=g;c.fillRect(0,0,w,h);
 const horizon=h*.36;c.fillStyle='#23617a';c.fillRect(0,horizon,w,h-horizon);
 for(let i=0;i<6;i++){let p=(i/6+(t*.13)%1)%1,y=horizon+p*p*h*.74,amp=5+p*35;g=c.createLinearGradient(0,y-amp,0,y+amp*2);g.addColorStop(0,'#62cab3');g.addColorStop(.3,'#1f8e8f');g.addColorStop(1,'#14405c');c.fillStyle=g;c.beginPath();c.moveTo(0,h);c.lineTo(0,y);for(let x=0;x<=w+12;x+=12)c.lineTo(x,y+amp*Math.sin(x/w*5.5+t+i)+amp*.21*Math.sin(x/w*24.5-t));c.lineTo(w,h);c.closePath();c.fill();c.strokeStyle='rgba(236,255,249,.55)';c.lineWidth=1+p*2;c.beginPath();for(let x=0;x<=w+12;x+=12){const yy=y+amp*Math.sin(x/w*5.5+t+i)+amp*.21*Math.sin(x/w*24.5-t);x?c.lineTo(x,yy):c.moveTo(x,yy)}c.stroke();}
 for(let i=0;i<140;i++){const z=(Math.sin(i*81.3)*.5+.5+t*.12)%1,xx=(Math.sin(i*36.2)*.5+.5)*w,yy=horizon+z*z*(h-horizon);c.fillStyle='rgba(223,251,255,'+(.13+.22*z)+')';c.fillRect(xx,yy,2+z*11,1+z*1.6)}
 const xx=w*.48+steer*w*.12+Math.sin(t*.71)*w*.05,yy=h*(w/h<.9?.42:.58);c.save();c.translate(xx,yy);c.rotate(-steer*.18+Math.sin(t)*.06);c.fillStyle='#ffffff';c.beginPath();c.ellipse(0,0,12,31,0,0,TAU);c.fill();c.fillStyle='#f2c230';c.beginPath();c.ellipse(0,-8,9,15,0,0,TAU);c.fill();c.fillStyle='#122e42';c.fillRect(-7,-7,14,17);c.beginPath();c.arc(0,-12,7,0,TAU);c.fill();c.restore();
}
function startFallback(reason){if(mode==='fallback')return;mode='fallback';root.classList.add('fallback');root.dataset.renderer='canvas';label.textContent='Compatible live motion';ctx=fallback.getContext('2d');resize();drawFallback(elapsed);if(R){try{R.dispose()}catch{}R=null}root.dataset.fallbackReason=reason}
function init(){
 try{R=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});R.outputColorSpace=THREE.SRGBColorSpace;scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(47,innerWidth/innerHeight,.1,850);skyMesh=makeSky();scene.add(skyMesh);scene.add(new THREE.HemisphereLight(0xdcefff,0x164e62,2.5));const sun=new THREE.DirectionalLight(0xfff0d6,3.2);sun.position.set(-20,50,-85);scene.add(sun);buildWaves();craft=new THREE.Group();const substitute=substituteCraft();substitute.rotation.y=Math.PI;craft.add(substitute);scene.add(craft);makeSpray();resize();mode='webgl';root.dataset.renderer='webgl';label.textContent='Live 3D ocean';draw3d(0,0);loadModels().catch(()=>{root.dataset.models='fallback'});}catch(e){startFallback('graphics unavailable')}
}
function frame(now){requestAnimationFrame(frame);const raw=(now-last)/1000||0,dt=Math.min(.20,raw);last=now;if(document.hidden||paused)return;if(mode==="webgl"){slowFrames=raw>.055?slowFrames+1:Math.max(0,slowFrames-2);if(slowFrames>7&&renderScale>.6){renderScale=Math.max(.6,renderScale*.82);resize();slowFrames=0;root.dataset.quality=String(renderScale.toFixed(2))}}const v=keys.has('ArrowLeft')||keys.has('KeyA')?-1:keys.has('ArrowRight')||keys.has('KeyD')?1:target;steer=mix(steer,v,Math.min(1,dt*5));throttle=mix(throttle,keys.has('ArrowUp')||keys.has('KeyW')?1:0,Math.min(1,dt*3));elapsed+=dt;travel+=SPEED*(1+throttle*.25)*dt;root.dataset.frame=String(Math.floor(elapsed*60));if(mode==='webgl')draw3d(elapsed,dt);else if(mode==='fallback')drawFallback(elapsed);}
function motionState(value){paused=value;motion.setAttribute('aria-pressed',String(value));motion.textContent=value?'Resume motion':'Pause motion';if(mode==='webgl')draw3d(elapsed,0);else if(mode==='fallback')drawFallback(elapsed)}
function setRide(value){playing=value;root.classList.toggle('playing',value);hero.inert=nav.inert=value;back.hidden=hint.hidden=!value;target=steer=0;keys.clear();if(value){if(paused&&!reduced.matches)motionState(false);back.focus({preventScroll:true})}else document.querySelector('#ride').focus({preventScroll:true});}
document.querySelector('#ride').addEventListener('click',()=>setRide(true));back.addEventListener('click',()=>setRide(false));motion.addEventListener('click',()=>motionState(!paused));reduced.addEventListener('change',e=>motionState(e.matches));
for(const targetCanvas of [canvas,fallback]){
 targetCanvas.addEventListener('pointerdown',e=>{if(!playing)return;pointer=e.clientX;targetCanvas.setPointerCapture(e.pointerId)});
 targetCanvas.addEventListener('pointermove',e=>{if(pointer!==null&&playing)target=clamp((e.clientX-pointer)/Math.min(130,innerWidth*.25),-1,1)});
 for(const event of ['pointerup','pointercancel'])targetCanvas.addEventListener(event,()=>{pointer=null;target=0});
}
addEventListener('keydown',e=>{if(e.key==='Escape'){if(playing)setRide(false);document.querySelector('#menu').open=false;}if(playing&&['ArrowLeft','ArrowRight','ArrowUp','KeyA','KeyD','KeyW'].includes(e.code)){e.preventDefault();keys.add(e.code)}});addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>{keys.clear();target=0;pointer=null});addEventListener('resize',()=>{resize();if(mode==='webgl')draw3d(elapsed,0);else if(mode==='fallback')drawFallback(elapsed)});document.addEventListener('visibilitychange',()=>{last=performance.now()});canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();startFallback('context lost')});
init();motionState(paused);requestAnimationFrame(t=>{last=t;frame(t)});
