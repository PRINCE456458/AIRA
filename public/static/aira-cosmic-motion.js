/* AIRA cosmic appearance only: no model calls, storage of messages, or tool actions. */
(() => {
 "use strict";
 const root=document.documentElement,shell=document.getElementById("shell")||document.getElementById("layout")||document.querySelector("body.workspace main");
 if(!shell||root.dataset.airaCosmic!=="1")return;
 const canvas=document.createElement("canvas");canvas.id="aira-cosmic-stars";canvas.setAttribute("aria-hidden","true");document.body.prepend(canvas);
 let ctx=null;try{ctx=canvas.getContext("2d")}catch{}
 if(!ctx)canvas.classList.add("aira-css-stars");
 const preference=matchMedia("(prefers-reduced-motion: reduce)"),rng=(()=>{let n=7867;return()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296}})();
 const stars=Array.from({length:190},()=>({x:rng(),y:rng(),size:.35+rng()*1.25,z:rng(),phase:rng()*Math.PI*2}));
 let w=1,h=1,frame=0,last=0,t=0,activeView="",pointerX=0,pointerY=0,bursts=0;
 const cosmic=()=>root.dataset.theme==="dark"&&root.dataset.airaCosmic==="1";
 const enabled=()=>cosmic()&&!preference.matches&&!document.hidden;
 const voiceOrbit=()=>!!shell.querySelector("#view-dot:not([hidden]) .dotOrbitActive");
 function size(){w=Math.max(1,innerWidth);h=Math.max(1,innerHeight);if(ctx){const d=Math.min(devicePixelRatio||1,1.5);canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);ctx.setTransform(d,0,0,d,0,0);draw(t)}}
 function draw(time){if(!ctx||!cosmic())return;ctx.clearRect(0,0,w,h);ctx.fillStyle="#05070d";ctx.fillRect(0,0,w,h);
  const nebula=ctx.createRadialGradient(w*.74,h*.22,0,w*.74,h*.22,Math.max(w,h)*.66);nebula.addColorStop(0,"rgba(38,55,106,.18)");nebula.addColorStop(.52,"rgba(25,37,77,.09)");nebula.addColorStop(1,"rgba(8,14,27,0)");ctx.fillStyle=nebula;ctx.fillRect(0,0,w,h);
  const haze=ctx.createRadialGradient(w*.24,h*.83,0,w*.24,h*.83,Math.max(w,h)*.55);haze.addColorStop(0,"rgba(20,57,83,.14)");haze.addColorStop(1,"rgba(10,20,34,0)");ctx.fillStyle=haze;ctx.fillRect(0,0,w,h);
  for(let i=0;i<(w<=600?105:stars.length);i++){const s=stars[i],x=(s.x*w+Math.sin(time*.08+s.phase)*6+pointerX*s.z*8+w)%w,y=(s.y*h+Math.cos(time*.07+s.phase)*7+pointerY*s.z*8+h)%h;const a=.18+.58*(.5+.5*Math.sin(s.phase+time*(.36+s.z)));
   ctx.fillStyle=i%8===0?"rgba(166,165,255,"+a+")":"rgba(184,222,255,"+a+")";ctx.beginPath();ctx.arc(x,y,s.size*(w<=600?.84:1),0,Math.PI*2);ctx.fill();
   if(i%23===0){ctx.globalAlpha=a*.60;ctx.strokeStyle="#c1e5ff";ctx.lineWidth=.65;ctx.beginPath();ctx.moveTo(x-3,y);ctx.lineTo(x+3,y);ctx.moveTo(x,y-3);ctx.lineTo(x,y+3);ctx.stroke();ctx.globalAlpha=1}
  }
 }
 function tick(now){frame=0;if(!enabled()||voiceOrbit())return;if(now-last>=33){t+=Math.min(.055,(now-last)/1000);last=now;draw(t)}frame=requestAnimationFrame(tick)}
 function sync(){const show=cosmic()&&!voiceOrbit();canvas.hidden=!show;canvas.classList.toggle("aira-css-stars-paused",!enabled()||!show);cancelAnimationFrame(frame);frame=0;if(show){draw(t);if(enabled()&&ctx){last=performance.now();frame=requestAnimationFrame(tick)}}}
 function burst(anchor,kind="message"){const light=root.dataset.theme==="light"&&root.dataset.airaCinematic==="1";if(!(enabled()||(light&&!preference.matches&&!document.hidden))||voiceOrbit()||!anchor?.isConnected)return;const rect=anchor.getBoundingClientRect();let x=Math.min(w-10,Math.max(10,rect.left+rect.width*.78)),y=Math.min(h-10,Math.max(10,rect.top+Math.min(rect.height/2,25)));
  if(rect.bottom<0||rect.top>h){const send=document.querySelector("#view-chat #send")?.getBoundingClientRect();if(send){x=send.left+send.width/2;y=send.top+send.height/2}}
  const n=w<600?13:22;for(let i=0;i<n;i++){if(bursts>=44)break;const el=document.createElement("i"),a=Math.PI*2*rng(),d=35+Math.pow(rng(),.65)*(kind==="message"?115:45);bursts++;el.className="aira-cosmic-burst";el.dataset.kind=kind;el.setAttribute("aria-hidden","true");const vals={"--star-x":x+"px","--star-y":y+"px","--star-size":(3+rng()*5)+"px","--star-dx":Math.cos(a)*d+"px","--star-dy":(Math.sin(a)*d-23)+"px","--star-duration":(530+rng()*480)+"ms","--star-color":(light?["#94a98c","#c1b38b","#b8c5ac","#6a7e64"]:["#caf0ff","#8fcaff","#c7b7ff","#ffffff"])[Math.floor(rng()*4)]};for(const [k,v] of Object.entries(vals))el.style.setProperty(k,v);let done=false;const remove=()=>{if(done)return;done=true;el.remove();bursts--};el.addEventListener("animationend",remove,{once:true});document.body.append(el);setTimeout(remove,1200)}
 }
 window.AiraCosmicMotion={message:anchor=>burst(anchor,"message")};
 function currentView(){const view=shell.querySelector(".main > .view:not([hidden])");const id=view?.id||"";if(id===activeView)return;const prev=activeView;activeView=id;sync();if(prev&&view&&id!=="view-dot"){const header=view.querySelector("h1,h2,.view-title,.page-head");if(header)burst(header,"feature")}}
 document.addEventListener("aira:update",currentView);window.addEventListener("hashchange",()=>requestAnimationFrame(currentView));document.addEventListener("visibilitychange",sync);window.addEventListener("resize",()=>{size();sync()},{passive:true});
 window.addEventListener("pointermove",e=>{if(enabled()){pointerX=e.clientX/Math.max(1,w)-.5;pointerY=e.clientY/Math.max(1,h)-.5}},{passive:true});
 preference.addEventListener?.("change",sync);const obs=new MutationObserver(sync);obs.observe(root,{attributes:true,attributeFilter:["data-theme"]});
 size();currentView();sync();
 window.addEventListener("pagehide",e=>{cancelAnimationFrame(frame);frame=0;if(!e.persisted)obs.disconnect()});
 window.addEventListener("pageshow",e=>{if(e.persisted){size();sync()}});
})();
