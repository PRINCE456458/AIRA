/* AIRA feature phone showcase. UI animation works even if the optional WebGL CDN is unavailable. */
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
  const visual=document.createElement("div");visual.className="phone-visual";visual.setAttribute("aria-hidden","true");
  root.querySelector(".phone-mini-panel").before(visual);
  let active=0,timer=0,paused=false;
  function select(index){
    active=(index+features.length)%features.length;const f=features[active];
    visual.dataset.kind=f.id;visual.replaceChildren();
    for(let i=0;i<7;i++){const bar=document.createElement("i");bar.style.animationDelay=(-i*.13)+"s";visual.append(bar);}
    title.textContent=f.title;desc.textContent=f.desc;panel.firstElementChild.textContent=f.panel;
    chat.replaceChildren();
    const user=document.createElement("div");user.className="phone-bubble user";user.textContent=f.prompt;
    const ai=document.createElement("div");ai.className="phone-bubble ai";ai.textContent=f.reply;
    chat.append(user,ai);pills.replaceChildren();
    f.chips.forEach(label=>{const chip=document.createElement("span");chip.textContent=label;pills.append(chip);});
    cards.forEach(card=>{const on=card.dataset.feature===f.id;card.classList.toggle("active",on);card.setAttribute("aria-pressed",String(on));});
    [...dots.children].forEach((dot,i)=>dot.setAttribute("aria-current",String(i===active)));
  }
  function restart(){clearInterval(timer);if(!reduce&&!paused)timer=setInterval(()=>select(active+1),3400);}
  cards.forEach(card=>card.addEventListener("click",()=>{const i=features.findIndex(f=>f.id===card.dataset.feature);if(i>=0)select(i);restart();}));
  features.forEach((f,i)=>{const dot=document.createElement("button");dot.type="button";dot.setAttribute("aria-label","Show "+f.title);dot.addEventListener("click",()=>{select(i);restart();});dots.append(dot);});
  root.addEventListener("focusin",()=>{paused=true;clearInterval(timer);});
  root.addEventListener("focusout",e=>{if(!root.contains(e.relatedTarget)){paused=false;restart();}});
  select(0);restart();
  const canvas=root.querySelector(".showcase-canvas");
  const observer=new IntersectionObserver(entries=>{const visible=entries[0].isIntersecting;root.classList.toggle("reveal",visible);if(visible)start3D();else stop3D();},{threshold:.08});
  observer.observe(root);
  let renderer=null,raf=0,scene=null,camera=null,group=null,resizeObserver=null,started=false;
  function stop3D(){if(raf)cancelAnimationFrame(raf);raf=0;}
  function start3D(){
    if(reduce||started||!canvas)return;
    started=true;
    import("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js").then(THREE=>{
      if(!root.isConnected)return;
      try{
        scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(48,1,.1,100);camera.position.z=8;
        renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:"low-power"});
        renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.setClearColor(0,0);
        group=new THREE.Group();scene.add(group);
        const orb=new THREE.Mesh(new THREE.IcosahedronGeometry(1.28,2),new THREE.MeshBasicMaterial({color:0x9468ff,wireframe:true,transparent:true,opacity:.18}));group.add(orb);
        [0x986bff,0x58baff,0xc18aff].forEach((color,i)=>{const ring=new THREE.Mesh(new THREE.TorusGeometry(2+i*.34,.009,6,150),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.5-i*.08}));ring.rotation.set(.8+i*.47,.2+i*.3,.4+i*.5);group.add(ring);});
        const count=innerWidth<640?70:150,positions=new Float32Array(count*3);
        for(let i=0;i<count;i++){const radius=2.2+Math.random()*2.7,a=Math.random()*Math.PI*2;positions[i*3]=Math.cos(a)*radius;positions[i*3+1]=(Math.random()-.5)*5;positions[i*3+2]=(Math.random()-.5)*2;}
        const geometry=new THREE.BufferGeometry();geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
        group.add(new THREE.Points(geometry,new THREE.PointsMaterial({color:0xcbb8ff,size:.025,transparent:true,opacity:.75})));
        function resize(){const r=root.getBoundingClientRect();if(!r.width)return;renderer.setSize(r.width,r.height,false);camera.aspect=r.width/r.height;camera.updateProjectionMatrix();}
        resize();resizeObserver=new ResizeObserver(resize);resizeObserver.observe(root);
        const pointer={x:0,y:0},target={x:0,y:0};
        root.addEventListener("pointermove",e=>{const r=root.getBoundingClientRect();pointer.x=(e.clientX-r.left)/r.width-.5;pointer.y=(e.clientY-r.top)/r.height-.5;},{passive:true});
        function draw(){if(!root.isConnected||document.hidden)return;target.x+=(pointer.x-target.x)*.025;target.y+=(pointer.y-target.y)*.025;group.rotation.y+=.0016;orb.rotation.x+=.002;orb.rotation.y-=.001;group.rotation.x=target.y*.06;group.rotation.z=target.x*.035;renderer.render(scene,camera);raf=requestAnimationFrame(draw);}
        draw();
        document.addEventListener("visibilitychange",()=>{if(document.hidden)stop3D();else if(root.getBoundingClientRect().width)draw();});
      }catch(error){canvas.hidden=true;console.warn("AIRA 3D showcase fallback active",error);}
    }).catch(error=>{canvas.hidden=true;console.warn("AIRA 3D module unavailable; CSS feature animation remains active.",error);});
  }
  if(reduce){root.classList.add("reveal");}
  window.addEventListener("pagehide",()=>{stop3D();resizeObserver?.disconnect();renderer?.dispose();},{once:true});
})();
