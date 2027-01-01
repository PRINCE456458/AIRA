/* AIRA motion study: original GPU particle sculpture, real cursor velocity field,
 * a pressure-projected flow pass and a 2D accessibility/failure fallback. */
(() => {
"use strict";
const $=id=>document.getElementById(id),TAU=Math.PI*2,clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
let canvas=$("bg"),renderer=null,frame=0,last=0,time=0,stopped=false;
const reduced=matchMedia("(prefers-reduced-motion: reduce)");let paused=reduced.matches;
const pointer={x:.5,y:.5,px:.5,py:.5,moved:false,gx:0,gy:0};
const randomSeed=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
function pointShape(u,v,noise){
 const r=.70+.115*Math.sin(3*u+.55)+.07*Math.cos(2*u);
 const t=.27+.065*Math.cos(3*u-1.1)+.055*Math.sin(u+2*v);
 const rr=r+t*Math.cos(v);
 return [rr*Math.cos(u)*1.02+.075*Math.sin(2*u),rr*Math.sin(u)*1.04+.10*Math.cos(u),t*Math.sin(v)+.145*Math.sin(3*u+v*.3)+(noise-.5)*.025];
}
function createGPU(c){
 const gl=c.getContext("webgl2",{alpha:false,antialias:false,preserveDrawingBuffer:false,powerPreference:"high-performance"});
 if(!gl||!gl.getExtension("EXT_color_buffer_float"))throw Error("GPU float targets unavailable");
 const mobile=innerWidth<=760,side=mobile?128:innerWidth<=1100?256:512,count=side*side,F=mobile?128:256,rng=randomSeed(3827);
 let resources=[],pos=[],flow=[],pressure=[],div,angle=0,ping=0,flowPing=0,pp=0,gaze=[0,0],size=[1,1],dpr=1;
 const fullscreen=`#version 300 es
 out vec2 uv;
 void main(){vec2 q=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=q;gl_Position=vec4(q*2.-1.,0.,1.);}`;
 const common=`precision highp float;precision highp int;
 float hash(float n){uint x=uint(max(n,0.));x^=x>>16u;x*=0x7feb352du;x^=x>>15u;x*=0x846ca68bu;x^=x>>16u;return float(x&0x00ffffffu)/16777216.;}
 vec3 shape(float n){float u=6.2831853*hash(n+17.),v=6.2831853*hash(n+581.);float r=.70+.115*sin(3.*u+.55)+.07*cos(2.*u);float t=.27+.065*cos(3.*u-1.1)+.055*sin(u+2.*v);float rr=r+t*cos(v);
 return vec3(rr*cos(u)*1.02+.075*sin(2.*u),rr*sin(u)*1.04+.10*cos(u),t*sin(v)+.145*sin(3.*u+v*.3)+(hash(n+97.)-.5)*.025);}
 vec3 rotateP(vec3 p,vec2 gaze,float clock){float a=.28+.17*sin(clock*.20)+gaze.x*.28;float b=-.24+gaze.y*.24;mat2 ry=mat2(cos(a),-sin(a),sin(a),cos(a));p.xz=ry*p.xz;mat2 rx=mat2(cos(b),-sin(b),sin(b),cos(b));p.yz=rx*p.yz;return p;}
 vec2 projectP(vec3 p,vec2 gaze,float clock,float aspect){p=rotateP(p,gaze,clock);float k=1.24/(1.+p.z*.17);return vec2(p.x/aspect*k+.07,p.y*k+.03);}
 `;
 function shader(type,source){const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){const msg=gl.getShaderInfoLog(sh);gl.deleteShader(sh);throw Error(msg)}return sh}
 function prog(v,f){const p=gl.createProgram(),a=shader(gl.VERTEX_SHADER,v),b=shader(gl.FRAGMENT_SHADER,f);gl.attachShader(p,a);gl.attachShader(p,b);gl.linkProgram(p);gl.deleteShader(a);gl.deleteShader(b);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));resources.push(["program",p]);return p}
 function target(n,init){const tex=gl.createTexture();resources.push(["texture",tex]);gl.bindTexture(gl.TEXTURE_2D,tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,n,n,0,gl.RGBA,gl.FLOAT,init||null);const fbo=gl.createFramebuffer();resources.push(["framebuffer",fbo]);gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error("Float framebuffer incomplete");return {tex,fbo,n}}
 const initial=new Float32Array(count*4);for(let i=0;i<count;i++){initial[i*4]=(rng()-.5)*1.55;initial[i*4+1]=(rng()-.5)*1.55;initial[i*4+2]=(rng()-.5)*1.55;initial[i*4+3]=rng()}
 pos=[target(side,initial),target(side)];const zero=new Float32Array(F*F*4);flow=[target(F,zero),target(F,zero)];pressure=[target(F,zero),target(F,zero)];div=target(F,zero);
 const adv=prog(fullscreen,`#version 300 es
 precision highp float;in vec2 uv;out vec4 outC;
 uniform sampler2D uFlow;uniform vec2 uPointer,uPrev,uDelta;uniform float uSplat,uDt,uAspect;
 float segment(vec2 q,vec2 a,vec2 b){vec2 ab=b-a;return length(q-a-ab*clamp(dot(q-a,ab)/max(dot(ab,ab),1e-7),0.,1.));}
 void main(){vec4 old=texture(uFlow,uv);vec2 at=clamp(uv-old.xy*uDt*.11,vec2(0),vec2(1));vec4 v=texture(uFlow,at)*vec4(.98,.98,.97,1.);
 vec2 q=vec2(uv.x*uAspect,uv.y),a=vec2(uPrev.x*uAspect,uPrev.y),b=vec2(uPointer.x*uAspect,uPointer.y);
 float radius=.035+min(length(uDelta)*.40,.09),d=segment(q,a,b),s=exp(-d*d/(radius*radius))*uSplat;
 vec2 twist=vec2(-(q.y-b.y),q.x-b.x)*s*.75;v.xy+=uDelta*s*12.+twist;v.xy=clamp(v.xy,vec2(-.65),vec2(.65));v.z=clamp(v.z+s*.45,0.,1.);outC=vec4(v.xyz,1.);}`);
 const diverge=prog(fullscreen,`#version 300 es
 precision highp float;in vec2 uv;out vec4 outC;uniform sampler2D uFlow;uniform float uH;
 void main(){vec2 e=vec2(uH,0);vec2 l=texture(uFlow,uv-e).xy,r=texture(uFlow,uv+e).xy,b=texture(uFlow,uv-e.yx).xy,t=texture(uFlow,uv+e.yx).xy;outC=vec4(.5*(r.x-l.x+t.y-b.y),0,0,1);}`);
 const jacobi=prog(fullscreen,`#version 300 es
 precision highp float;in vec2 uv;out vec4 outC;uniform sampler2D uPressure,uDiv;uniform float uH;
 void main(){vec2 e=vec2(uH,0);float p=(texture(uPressure,uv-e).r+texture(uPressure,uv+e).r+texture(uPressure,uv-e.yx).r+texture(uPressure,uv+e.yx).r-texture(uDiv,uv).r)*.25;outC=vec4(p*.95,0,0,1);}`);
 const gradient=prog(fullscreen,`#version 300 es
 precision highp float;in vec2 uv;out vec4 outC;uniform sampler2D uPressure,uFlow;uniform float uH;
 void main(){vec2 e=vec2(uH,0);vec2 g=vec2(texture(uPressure,uv+e).r-texture(uPressure,uv-e).r,texture(uPressure,uv+e.yx).r-texture(uPressure,uv-e.yx).r)*.5;vec4 q=texture(uFlow,uv);outC=vec4(q.xy-g,q.z,1.);}`);
 const simulate=prog(fullscreen,`#version 300 es
 ${common} in vec2 uv;out vec4 outC;uniform sampler2D uPos,uFlow;uniform float uSide,uTime,uHz,uAspect,uSnap;uniform vec2 uGaze,uPointer,uDelta;uniform float uSplat;
 void main(){ivec2 ij=ivec2(gl_FragCoord.xy);float n=float(ij.y)*uSide+float(ij.x);vec4 old=texelFetch(uPos,ij,0);vec3 goal=shape(n),p=old.xyz;
 vec3 curl=vec3(sin(p.y*4.3+uTime*.45)-cos(p.z*3.5-uTime*.61),sin(p.z*4.1+uTime*.34)-cos(p.x*3.2+uTime*.4),sin(p.x*3.8-uTime*.29)-cos(p.y*4.1+uTime*.4));
 p+=(goal-p)*min(.07*uHz,.28)+curl*.00085*uHz;
 vec2 screen=projectP(p,uGaze,uTime,uAspect)*.5+.5;vec3 f=texture(uFlow,clamp(screen,vec2(0),vec2(1))).xyz;float inside=step(0.,screen.x)*step(screen.x,1.)*step(0.,screen.y)*step(screen.y,1.);vec2 q=screen-uPointer;float tap=exp(-dot(q,q)*160.)*uSplat;
 p.xy+=(f.xy*.063*f.z+uDelta*tap*.38)*uHz*inside;p.z+=sin(n*.17+uTime)*f.z*.002*uHz;
 if(uSnap>1.5)p=goal+(vec3(hash(n+172.),hash(n+983.),hash(n+1529.))-.5)*.25;
 else if(uSnap>.5)p=goal;
 vec3 drift=p-goal;float dist=length(drift);if(any(isnan(p))||any(isinf(p)))p=goal;else if(dist>.35)p=goal+drift*.35/dist;
 outC=vec4(p,old.w);}`);
 const drawV=`#version 300 es
 ${common} uniform sampler2D uPos;uniform int uSide;uniform float uTime,uAspect,uDpr;uniform vec2 uGaze;out vec3 color;out float opacity;
 void main(){int i=gl_VertexID;ivec2 xy=ivec2(i%uSide,i/uSide);vec4 data=texelFetch(uPos,xy,0);float n=float(i);vec3 p=data.xyz;vec2 clip=projectP(p,uGaze,uTime,uAspect);
 float rand=hash(n+003.),spark=pow(hash(n+321.),10.);float z=rotateP(p,uGaze,uTime).z;float shine=.52+.48*sin(uTime*1.9+n*.09)*spark;float shade=.3+.7*clamp(.55+z*.65,0.,1.);
 color=mix(vec3(.77,.77,.82),vec3(.64,.46,1.),pow(hash(n+574.),40.));color=mix(color,vec3(1.),spark*.78);
 opacity=(.20+rand*.23+spark*.50)*shade*shine;gl_Position=vec4(clip,0.,1.);gl_PointSize=clamp((.88+rand*1.08+spark*1.45)*uDpr*(.9+z*.19),.75,5.);}`;
 const drawF=`#version 300 es
 precision highp float;in vec3 color;in float opacity;out vec4 outC;
 void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;float a=opacity*(1.-smoothstep(.32,1.,r));outC=vec4(color,a);}`;
 const drawP=prog(drawV,drawF);
 const vao=gl.createVertexArray();resources.push(["vertexArray",vao]);gl.bindVertexArray(vao);
 function uniform(p,name,value){const l=gl.getUniformLocation(p,name);if(l===null)return;if(Array.isArray(value))gl.uniform2f(l,value[0],value[1]);else gl.uniform1f(l,value)}
 function tex(p,name,t,i){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t.tex);gl.uniform1i(gl.getUniformLocation(p,name),i)}
 function pass(p,out,textures,vals){gl.bindFramebuffer(gl.FRAMEBUFFER,out.fbo);gl.viewport(0,0,out.n,out.n);gl.disable(gl.BLEND);gl.useProgram(p);Object.entries(textures).forEach(([name,t],i)=>tex(p,name,t,i));Object.entries(vals).forEach(([name,v])=>uniform(p,name,v));gl.drawArrays(gl.TRIANGLES,0,3)}
 function resize(){dpr=Math.min(devicePixelRatio||1,2);size=[Math.max(1,c.clientWidth),Math.max(1,c.clientHeight)];c.width=Math.round(size[0]*dpr);c.height=Math.round(size[1]*dpr)}
 function step(clock,dt,snap=false){
 const aspect=size[0]/size[1],hz=Math.min(2.5,Math.max(.05,dt*60));gaze[0]+=(pointer.gx-gaze[0])*.045;gaze[1]+=(pointer.gy-gaze[1])*.045;
 const delta=[clamp(pointer.x-pointer.px,-.12,.12),clamp(pointer.y-pointer.py,-.12,.12)],splat=pointer.moved?1:0;
 const prev=flow[flowPing],next=flow[1-flowPing];
 pass(adv,next,{uFlow:prev},{uPointer:[pointer.x,pointer.y],uPrev:[pointer.px,pointer.py],uDelta:delta,uSplat:splat,uDt:dt,uAspect:aspect});
 pass(diverge,div,{uFlow:next},{uH:1/F});
 for(let i=0;i<5;i++){pass(jacobi,pressure[1-pp],{uPressure:pressure[pp],uDiv:div},{uH:1/F});pp=1-pp}
 pass(gradient,prev,{uPressure:pressure[pp],uFlow:next},{uH:1/F});
 pass(simulate,pos[1-ping],{uPos:pos[ping],uFlow:prev},{uSide:side,uTime:clock,uHz:hz,uAspect:aspect,uSnap:snap===2?2:snap?1:0,uGaze:gaze,uPointer:[pointer.x,pointer.y],uDelta:delta,uSplat:splat});ping=1-ping;
 pointer.px=pointer.x;pointer.py=pointer.y;pointer.moved=false;
 render(clock);
 }
 function render(clock){gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,c.width,c.height);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.useProgram(drawP);tex(drawP,"uPos",pos[ping],0);gl.uniform1i(gl.getUniformLocation(drawP,"uSide"),side);uniform(drawP,"uTime",clock);uniform(drawP,"uAspect",size[0]/size[1]);uniform(drawP,"uDpr",dpr);uniform(drawP,"uGaze",gaze);gl.drawArrays(gl.POINTS,0,count);gl.disable(gl.BLEND)}
 resize();if(gl.getError()!==gl.NO_ERROR)throw Error("GPU initialization failed");
 return {mode:"gpu",count,resize,step,render,recover(){resources.forEach(([kind,obj])=>gl["delete"+kind[0].toUpperCase()+kind.slice(1)]?.(obj))}};
}
function createCanvas(c){
 const ctx=c.getContext("2d");if(!ctx)throw Error("Canvas unavailable");
 const rng=randomSeed(91827),N=innerWidth<=760?7000:14500,particles=[],gaze=[0,0];let w,h,dpr;
 for(let i=0;i<N;i++){const u=rng()*TAU,v=rng()*TAU,goal=pointShape(u,v,rng());particles.push({x:goal[0]+(rng()-.5)*.25,y:goal[1]+(rng()-.5)*.25,z:goal[2]+(rng()-.5)*.25,g:goal,p:rng()*TAU,s:rng(),c:rng()>.987?2:rng()>.92?1:0})}
 function resize(){w=Math.max(1,c.clientWidth);h=Math.max(1,c.clientHeight);dpr=Math.min(devicePixelRatio||1,1.6);c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0)}
 function draw(clock,advance,dt,snap){ctx.fillStyle="#000";ctx.fillRect(0,0,w,h);if(advance){gaze[0]+=(pointer.gx-gaze[0])*.045;gaze[1]+=(pointer.gy-gaze[1])*.045}
 const a=.28+.17*Math.sin(clock*.20)+gaze[0]*.28,b=-.24+gaze[1]*.24,ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b),scale=h*.62,dx=pointer.x-pointer.px,dy=pointer.y-pointer.py,bins=[[],[],[],[],[],[]];
 for(const p of particles){
 if(snap){[p.x,p.y,p.z]=p.g}
 else if(advance){const k=Math.min(.085,dt*4.2);p.x+=(p.g[0]-p.x)*k+Math.sin(p.p+clock*.55)*.0004;p.y+=(p.g[1]-p.y)*k+Math.cos(p.p+clock*.4)*.0004;p.z+=(p.g[2]-p.z)*k}
 let X=p.x*ca+p.z*sa,Z=-p.x*sa+p.z*ca,Y=p.y*cb+Z*sb;Z=-p.y*sb+Z*cb;const pers=1/(1+Z*.17),x=w*.535+X*scale*pers,y=h*.485-Y*scale*pers;
 if(advance&&pointer.moved){const qx=x/w-pointer.x,qy=(1-y/h)-pointer.y,rad=Math.exp(-(qx*qx+qy*qy)*130);p.x+=dx*rad*.38;p.y+=dy*rad*.38;p.z+=rad*.01*Math.sin(p.p+clock)}
 const depth=clamp(.55+Z*.65,0,1),spark=p.s>.94&&Math.sin(clock*3+p.p)>0.0,idx=p.c===2?5:p.c===1?4:Math.floor(clamp(depth*.52+p.s*.48,0,.999)*4),sz=(.55+p.s*1.15+(spark?.9:0))*pers;bins[idx].push(x,y,sz)
 }
 ctx.globalCompositeOperation="lighter";const colors=["rgba(205,206,218,.16)","rgba(220,220,230,.31)","rgba(237,237,245,.51)","rgba(248,248,255,.82)","rgba(173,124,255,.65)","rgba(255,255,255,.92)"];for(let i=0;i<bins.length;i++){ctx.fillStyle=colors[i];const b=bins[i];for(let j=0;j<b.length;j+=3){const s=b[j+2];ctx.fillRect(b[j]-s/2,b[j+1]-s/2,s,s)}}ctx.globalCompositeOperation="source-over";
 if(advance){pointer.px=pointer.x;pointer.py=pointer.y;pointer.moved=false}
 }
 resize();return {mode:"canvas",count:N,resize,step:(clock,dt,snap=false)=>draw(clock,true,dt,snap),render:clock=>draw(clock,false,0,false)};
}
function fallback(){cancelAnimationFrame(frame);frame=0;try{renderer?.recover?.()}catch{}renderer=null;
 const replacement=canvas.cloneNode(false);canvas.replaceWith(replacement);canvas=replacement;
 try{renderer=createCanvas(canvas);renderer.step(time,1/60,true)}catch{renderer=null}
 document.body.dataset.renderer=renderer?"canvas":"static";document.body.dataset.points=String(renderer?.count||0);
 $("render-state").textContent=renderer?"CANVAS FALLBACK":"COMPATIBLE MOTION";
}
function init(){try{renderer=createGPU(canvas);renderer.step(time,1/60,paused?true:2);
 document.body.dataset.renderer="gpu";document.body.dataset.points=String(renderer.count);$("render-state").textContent="GPU / "+renderer.count.toLocaleString("en-US")+" PTS";
 canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();fallback();start()},{once:true});
 }catch{fallback()}}
function tick(now){frame=0;if(paused||document.hidden||stopped||!renderer)return;const dt=clamp((now-last)/1000,.001,.05);last=now;time+=dt;
 try{renderer.step(time,dt)}catch{if(renderer.mode==="gpu")fallback();else{renderer=null;document.body.dataset.renderer="static";$("render-state").textContent="COMPATIBLE MOTION"}}
 document.body.dataset.frame=String(Math.round(time*1000));if(renderer)frame=requestAnimationFrame(tick)}
function start(){cancelAnimationFrame(frame);frame=0;if(!paused&&!stopped&&renderer&&!document.hidden){last=performance.now();frame=requestAnimationFrame(tick)}}
function syncVideo(v){const card=v.closest(".card"),thumb=v.closest(".thumb"),show=!paused&&!document.hidden&&!card.hidden&&innerWidth>760;
 if(!show){v.pause();return}
 v.muted=true;v.defaultMuted=true;v.playsInline=true;thumb.classList.add("media-fallback");
 // Browser policies may reject even muted autoplay. Keep an animated visual
 // instead of a blank video, and switch back if playback becomes available.
 try{Promise.resolve(v.play()).catch(()=>{});}catch{}
 if(!v.paused&&v.readyState>=2&&v.currentTime>0)thumb.classList.remove("media-fallback");
}
for(const v of document.querySelectorAll(".thumb video")){v.addEventListener("playing",()=>v.closest(".thumb").classList.remove("media-fallback"));v.addEventListener("error",()=>v.closest(".thumb").classList.add("media-fallback"))}
function motion(value){paused=value;document.body.dataset.motion=paused?"paused":"playing";$("motion").textContent=paused?"PLAY":"PAUSE";$("motion").setAttribute("aria-pressed",String(paused));document.querySelectorAll(".thumb video").forEach(syncVideo);if(paused){cancelAnimationFrame(frame);frame=0;try{renderer?.render(time)}catch{fallback()}}else start()}
function point(e){if(paused)return;pointer.x=clamp(e.clientX/Math.max(1,innerWidth),0,1);pointer.y=clamp(1-e.clientY/Math.max(1,innerHeight),0,1);pointer.gx=(pointer.x-.5)*2;pointer.gy=(pointer.y-.5)*2;pointer.moved=true}
window.addEventListener("pointermove",point,{passive:true});window.addEventListener("touchmove",e=>{if(e.touches[0])point(e.touches[0])},{passive:true});
window.addEventListener("resize",()=>{try{renderer?.resize();renderer?.render(time)}catch{fallback()}motion(paused)});
document.addEventListener("visibilitychange",()=>{if(document.hidden){cancelAnimationFrame(frame);frame=0;document.querySelectorAll("video").forEach(v=>v.pause())}else motion(paused)});
reduced.addEventListener?.("change",e=>motion(e.matches));
$("motion").onclick=()=>motion(!paused);
function filter(tag){let visible=0;document.querySelectorAll(".tags button").forEach(x=>x.setAttribute("aria-pressed",String(x.dataset.tag===tag)));for(const card of document.querySelectorAll(".list .card")){card.hidden=tag!=="all"&&!card.dataset.tags.split(" ").includes(tag);if(!card.hidden)visible++;syncVideo(card.querySelector("video"))}$("counter").textContent=String(visible).padStart(2,"0");document.querySelector(".no-matches").hidden=visible>0}
document.querySelectorAll(".tags button").forEach(b=>b.onclick=()=>filter(b.dataset.tag));
const legacy={"#home":"/chat","#features":"/features","#how":"/how-it-works","#mobile":"/mobile","#pricing":"/pricing","#reviews":"/feedback","#faq":"/faq","#download":"/download"};
if(legacy[location.hash])location.replace(legacy[location.hash]);
else {init();motion(paused)}
if ("serviceWorker" in navigator && window.isSecureContext) window.addEventListener("load",()=>navigator.serviceWorker.register("/service-worker.js",{scope:"/",updateViaCache:"none"}).then(r=>r.update()).catch(()=>{}),{once:true});
window.addEventListener("pagehide",e=>{stopped=true;cancelAnimationFrame(frame);frame=0;document.querySelectorAll("video").forEach(v=>v.pause());if(!e.persisted){try{renderer?.recover?.()}catch{}}});
window.addEventListener("pageshow",e=>{if(e.persisted){stopped=false;motion(paused)}});
})();
