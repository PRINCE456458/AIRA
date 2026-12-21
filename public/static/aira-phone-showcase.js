/* AIRA feature phone showcase: real DOM UI transitions plus a lightweight Three.js orbital scene. */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
(() => {
  "use strict";
  const root=document.querySelector("#aira-showcase");
  if(!root)return;
  const reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const features=[
    {id:"research",title:"Research",desc:"Find answers with sources and clear summaries.",prompt:"Researching the latest AI trends",reply:"I found useful sources, compared the key ideas and prepared a concise summary with citations.",panel:"Research brief",chips:["5 sources","Key findings","Citations"]},
    {id:"image",title:"Image Studio",desc:"Turn ideas into original visual concepts.",prompt:"Create a cinematic mountain landscape",reply:"Your visual concept is ready. I can refine the lighting, style, composition or generate another direction.",panel:"Image concept",chips:["Generate","Edit prompt","Variations"]},
    {id:"agents",title:"AI Agents",desc:"Let AIRA coordinate multi-step work.",prompt:"Handle this project from start to finish",reply:"I’ll break the goal into steps, choose the right capabilities and keep the results together in this chat.",panel:"Task progress",chips:["Plan","Execute","Review"]},
    {id:"study",title:"Study Planner",desc:"Build a schedule and track learning progress.",prompt:"Make a study plan for C programming",reply:"Your study plan is organized into focused sessions, practice and revision checkpoints.",panel:"Study progress",chips:["C basics","Arrays","Pointers"]},
    {id:"pdf",title:"PDF Knowledge",desc:"Ask questions and summarize your documents.",prompt:"Summarize my uploaded notes",reply:"I’ve organized the document into key points and notes using the content you provided.",panel:"Document summary",chips:["Key points","Definitions","Notes"]},
    {id:"voice",title:"Voice",desc:"Talk naturally and listen to replies.",prompt:"AIRA, help me plan my day",reply:"Voice mode is ready. Speak your request and continue the conversation in the same workspace.",panel:"Voice session",chips:["Listening","Transcript","Speak reply"]},
    {id:"builder",title:"App Builder",desc:"Create and preview apps from a chat request.",prompt:"Build a simple student dashboard",reply:"I can turn the brief into an editable workspace and show you a preview before publishing.",panel:"Build preview",chips:["Workspace","Preview","Edit"]},
    {id:"writing",title:"Writing Studio",desc:"Draft, rewrite and polish your content.",prompt:"Write a professional project introduction",reply:"I’ve shaped your idea into a clear draft that you can review and refine.",panel:"Writing draft",chips:["Draft","Improve","Copy"]}
  ];
  const title=root.querySelector(".phone-feature-title"),desc=root.querySelector(".phone-feature-desc"),chat=root.querySelector(".phone-chat"),panel=root.querySelector(".phone-panel-head"),pills=root.querySelector(".phone-pills"),cards=[...root.querySelectorAll(".showcase-feature")],dots=root.querySelector(".showcase-dots");
  let active=0,timer=0,paused=false;
  function select(index){
    active=(index+features.length)%features.length;const f=features[active];
    title.textContent=f.title;desc.textContent=f.desc;panel.firstElementChild.textContent=f.panel;
    chat.replaceChildren();
    const user=document.createElement("div");user.className="phone-bubble user";user.textContent=f.prompt;
    const ai=document.createElement("div");ai.className="phone-bubble ai";ai.textContent=f.reply;
    chat.append(user,ai);pills.replaceChildren();
    f.chips.forEach(label=>{const chip=document.createElement("span");chip.textContent=label;pills.append(chip);});
    cards.forEach((card,i)=>{const on=i===active;card.classList.toggle("active",on);card.setAttribute("aria-pressed",String(on));});
    [...dots.children].forEach((dot,i)=>dot.setAttribute("aria-current",String(i===active)));
  }
  cards.forEach((card,i)=>card.addEventListener("click",()=>{select(i);restart();}));
  features.forEach((f,i)=>{const dot=document.createElement("button");dot.type="button";dot.setAttribute("aria-label","Show "+f.title);dot.addEventListener("click",()=>{select(i);restart();});dots.append(dot);});
  function restart(){clearInterval(timer);if(!reduce&&!paused)timer=setInterval(()=>select(active+1),3600);}
  root.addEventListener("mouseenter",()=>{paused=true;clearInterval(timer);});
  root.addEventListener("mouseleave",()=>{paused=false;restart();});
  select(0);restart();
  const canvas=root.querySelector(".showcase-canvas");
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(48,1,.1,100);camera.position.z=8;
  let renderer;
  try{renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:"low-power"});}catch(_){canvas.hidden=true;return;}
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.setClearColor(0,0);
  const group=new THREE.Group();scene.add(group);
  const orb=new THREE.Mesh(new THREE.IcosahedronGeometry(1.28,2),new THREE.MeshBasicMaterial({color:0x9468ff,wireframe:true,transparent:true,opacity:.18}));group.add(orb);
  const ringColors=[0x986bff,0x58baff,0xc18aff];
  ringColors.forEach((color,i)=>{const ring=new THREE.Mesh(new THREE.TorusGeometry(2.0+i*.34,.009,6,150),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.5-i*.08}));ring.rotation.set(.8+i*.47,.2+i*.3,.4+i*.5);group.add(ring);});
  const count=window.innerWidth<640?90:190,positions=new Float32Array(count*3);
  for(let i=0;i<count;i++){const radius=2.2+Math.random()*2.7,a=Math.random()*Math.PI*2;positions[i*3]=Math.cos(a)*radius;positions[i*3+1]=(Math.random()-.5)*5;positions[i*3+2]=(Math.random()-.5)*2;}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
  const stars=new THREE.Points(geometry,new THREE.PointsMaterial({color:0xcbb8ff,size:.025,transparent:true,opacity:.75}));group.add(stars);
  scene.add(new THREE.AmbientLight(0xffffff,1));
  const pointer={x:0,y:0},target={x:0,y:0};let raf=0,visible=false,disposed=false;
  function resize(){const r=root.getBoundingClientRect();const w=Math.max(1,r.width),h=Math.max(1,r.height);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
  function draw(){if(disposed||!visible||document.hidden)return;target.x+=(pointer.x-target.x)*.025;target.y+=(pointer.y-target.y)*.025;if(!reduce){group.rotation.y+=.0016;orb.rotation.x+=.002;orb.rotation.y-=.001;group.rotation.x=target.y*.06;group.rotation.z=target.x*.035;}renderer.render(scene,camera);if(!reduce)raf=requestAnimationFrame(draw);}
  function update(){visible=!!root.getBoundingClientRect().width&&!document.hidden;cancelAnimationFrame(raf);if(visible){resize();draw();}}
  root.addEventListener("pointermove",e=>{const r=root.getBoundingClientRect();pointer.x=(e.clientX-r.left)/r.width-.5;pointer.y=(e.clientY-r.top)/r.height-.5;},{passive:true});
  const observer=new IntersectionObserver(entries=>{root.classList.toggle("reveal",entries[0].isIntersecting);visible=entries[0].isIntersecting&&!document.hidden;cancelAnimationFrame(raf);if(visible){resize();draw();}else if(reduce){renderer.render(scene,camera);}}, {threshold:.08});
  observer.observe(root);new ResizeObserver(resize).observe(root);document.addEventListener("visibilitychange",update);
  window.addEventListener("pagehide",()=>{disposed=true;cancelAnimationFrame(raf);observer.disconnect();renderer.dispose();geometry.dispose();orb.geometry.dispose();group.children.forEach(obj=>{if(obj.geometry)obj.geometry.dispose();if(obj.material)obj.material.dispose();});},{once:true});
  if(reduce){resize();renderer.render(scene,camera);}
})();