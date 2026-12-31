/* AIRA Voice Orbit — procedural, network-free illustration; no microphone access. */
(() => {
 "use strict";
 const TAU=Math.PI*2,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const rnd=(seed)=>{let n=seed;return()=>{n=(n*1664525+1013904223)>>>0;return n/4294967296}};
 function mount(panel){
  const sky=panel.querySelector(".orbitSky"),orb=panel.querySelector(".orbitOrb");
  const ctx=sky.getContext("2d"),oc=orb.getContext("2d"),pref=matchMedia("(prefers-reduced-motion: reduce)");
  let paused=pref.matches,destroyed=false,raf=0,last=0,t=0,level=0,energy=0,target=0,levelAt=0,state="idle",sw=1,sh=1,ow=1,oh=1,px=0,py=0;
  const random=rnd(62914);
  const stars=Array.from({length:150},()=>({x:random(),y:random(),z:random(),r:.3+random()*1.1,p:random()*TAU}));
  const nodes=Array.from({length:40},()=>({x:random(),y:random(),z:.3+random()*.7,p:random()*TAU}));
  const links=[];for(let i=0;i<nodes.length;i++){const a=nodes[i];const near=nodes.map((b,j)=>({j,d:Math.hypot(a.x-b.x,a.y-b.y)})).filter(o=>o.j!==i&&o.d<.23).sort((a,b)=>a.d-b.d).slice(0,3);for(const b of near)if(b.j>i)links.push([i,b.j])}
  const heading=panel.querySelector(".orbitGreeting h1 em"),glyph=panel.querySelector(".orbitState"),caption=panel.querySelector(".orbitCaption"),motion=panel.querySelector("[data-do=motion]");
  function size(c){const r=c.getBoundingClientRect(),d=Math.min(1.65,Math.max(1,window.devicePixelRatio||1));const w=Math.max(1,Math.round(r.width*d)),h=Math.max(1,Math.round(r.height*d));if(c.width!==w||c.height!==h){c.width=w;c.height=h}return [w,h]}
  function resize(){const [nsw,nsh]=size(sky),[now,noh]=size(orb),changed=nsw!==sw||nsh!==sh||now!==ow||noh!==oh;sw=nsw;sh=nsh;ow=now;oh=noh;if(changed)draw(t);start();return changed}
  const observer=new ResizeObserver(resize);observer.observe(sky);observer.observe(orb);
  function glow(c,x,y,r,stops){const g=c.createRadialGradient(x,y,0,x,y,r);for(const s of stops)g.addColorStop(s[0],s[1]);c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2)}
  function background(time){
   if(!ctx)return;ctx.clearRect(0,0,sw,sh);ctx.fillStyle="#050810";ctx.fillRect(0,0,sw,sh);
   const u=Math.min(sw,sh);
   glow(ctx,sw*.22+px*8,sh*.87,u*.9,[[0,"rgba(13,76,92,.25)"],[1,"rgba(8,22,35,0)"]]);
   glow(ctx,sw*.75,sh*.09,u*.95,[[0,"rgba(81,40,134,.2)"],[1,"rgba(25,12,48,0)"]]);
   glow(ctx,sw*.48,sh*.46,u*.6,[[0,"rgba(16,45,86,.17)"],[1,"rgba(5,9,17,0)"]]);
   for(const s of stars){const x=(s.x*sw+Math.sin(time*.12+s.p)*5+px*s.z*8+sw)%sw,y=(s.y*sh+Math.cos(time*.09+s.p)*6+py*s.z*8+sh)%sh;const a=.2+.48*(.5+.5*Math.sin(time*(.45+s.z*.9)+s.p));ctx.fillStyle="rgba(188,220,255,"+a+")";ctx.beginPath();ctx.arc(x,y,s.r*(sw<600?.7:1),0,TAU);ctx.fill()}
   const loc=nodes.map(n=>({x:n.x*sw+12*Math.sin(time*.09+n.p)+px*n.z*10,y:n.y*sh+10*Math.cos(time*.13+n.p)+py*n.z*10}));
   ctx.lineWidth=.8;for(const [a,b] of links){const A=loc[a],B=loc[b],p=(Math.sin(time*.35+nodes[a].p)+1)*.5;ctx.strokeStyle="rgba(125,147,239,"+(.068+.14*p)+")";ctx.beginPath();ctx.moveTo(A.x,A.y);ctx.lineTo(B.x,B.y);ctx.stroke()}
   loc.forEach((n,i)=>{const p=.4+.6*(.5+.5*Math.sin(time*.8+nodes[i].p)),color=i%3===0?"#a48aff":i%3===1?"#55d9ed":"#8daaff";ctx.globalAlpha=p*.72;ctx.shadowBlur=9;ctx.shadowColor=color;ctx.fillStyle=color;ctx.beginPath();ctx.arc(n.x,n.y,1.5,0,TAU);ctx.fill()});ctx.globalAlpha=1;ctx.shadowBlur=0;
   // A few slow traveling points illuminate actual constellation edges.
   for(let i=0;i<links.length;i+=9){const [a,b]=links[i],A=loc[a],B=loc[b],p=(time*.065+i*.137)%1;ctx.fillStyle="rgba(110,213,255,"+Math.sin(p*Math.PI)*.65+")";ctx.beginPath();ctx.arc(A.x+(B.x-A.x)*p,A.y+(B.y-A.y)*p,1.6,0,TAU);ctx.fill()}
  }
  function core(time){
   if(!oc)return;oc.clearRect(0,0,ow,oh);const R=Math.min(ow,oh)*.5;const cx=ow*.5,cy=oh*.5;oc.save();oc.translate(cx,cy);oc.scale(R/292,R/292);
   const active=state==="speaking"||state==="listening",v=energy,base=state==="speaking"?1.04:state==="listening"?1.015:1;
   glow(oc,0,0,308,[[0,"rgba(41,106,197,.12)"],[.47,"rgba(64,190,241,.14)"],[.70,"rgba(85,102,237,.10)"],[1,"rgba(30,54,172,0)"]]);
   glow(oc,0,0,250,[[0,"rgba(99,223,255,.13)"],[.63,"rgba(40,142,229,.22)"],[.78,"rgba(76,113,211,.18)"],[1,"rgba(21,49,100,0)"]]);
   // Opposite, independently rotating outer diagnostic rings and light trails.
   function arc(r,a,b,color,width){oc.strokeStyle=color;oc.lineWidth=width;oc.beginPath();oc.arc(0,0,r,a,b);oc.stroke()}
   arc(270,0,TAU,"rgba(155,178,244,.10)",.7);arc(240,0,TAU,"rgba(128,178,230,.13)",1);
   const rot=time*.105;
   for(let i=0;i<144;i++){const a=i*TAU/144+time*.024,l=i%12===0?10:i%3===0?5:2;oc.strokeStyle=i%12===0?"rgba(167,216,255,.42)":"rgba(160,188,244,.16)";oc.lineWidth=i%12===0?1.2:.6;oc.beginPath();oc.moveTo(Math.cos(a)*263,Math.sin(a)*263);oc.lineTo(Math.cos(a)*(263+l),Math.sin(a)*(263+l));oc.stroke()}
   oc.shadowBlur=13;oc.shadowColor="#7bddff";arc(250,rot+2.1,rot+4.76,"rgba(93,218,255,.83)",2);oc.shadowColor="#b480ff";arc(250,rot+5.2,rot+7.1,"rgba(197,112,255,.60)",1.4);oc.shadowBlur=0;
   for(let i=0;i<120;i++){const a=i*TAU/120-time*.07+Math.sin(time*.3)*.03,p=.42+.32*Math.sin(a*4+time*.7);oc.fillStyle="rgba(163,223,255,"+p+")";oc.beginPath();oc.arc(Math.cos(a)*220,Math.sin(a)*220,i%12===0?1.9:1.1,0,TAU);oc.fill()}
   arc(205,rot*-.85,rot*-.85+2.7,"rgba(126,237,255,.22)",1.3);
   for(let i=0;i<3;i++){const a=rot*(i===1?-1:1)+i*TAU/3+.3,r=i===1?270:250,x=Math.cos(a)*r,y=Math.sin(a)*r;glow(oc,x,y,18,[[0,"rgba(164,250,255,.95)"],[.18,"rgba(79,220,255,.8)"],[.5,"rgba(104,147,255,.18)"],[1,"rgba(104,147,255,0)"]]);oc.fillStyle="#e8fbff";oc.beginPath();oc.arc(x,y,2.1,0,TAU);oc.fill()}
   function shape(scale,phase,amp){oc.beginPath();for(let i=0;i<=200;i++){const a=i*TAU/200;const ripple=11*Math.sin(a*5-time*.8+phase)+6*Math.sin(a*8+time*.67+phase)+5*Math.sin(a*3+time*.48);const r=(181+ripple*amp+v*13*Math.sin(a*6+time*2.3+phase))*scale*base;const x=Math.cos(a)*r,y=Math.sin(a)*r;i?oc.lineTo(x,y):oc.moveTo(x,y)}oc.closePath()}
   // Three overlapping liquid membranes; softly lit inner volume and white refracted rim.
   const gradient=oc.createRadialGradient(-28,-45,6,0,0,195);gradient.addColorStop(0,"rgba(184,255,248,.88)");gradient.addColorStop(.28,"rgba(105,223,234,.80)");gradient.addColorStop(.67,"rgba(89,159,211,.76)");gradient.addColorStop(.91,"rgba(119,165,229,.68)");gradient.addColorStop(1,"rgba(177,195,246,.85)");
   oc.shadowBlur=55+v*25;oc.shadowColor="#59c9ef";shape(1,0,1);oc.fillStyle=gradient;oc.fill();oc.shadowBlur=0;
   oc.save();shape(1,0,1);oc.clip();
   glow(oc,-18+22*Math.sin(time*.52),12+20*Math.cos(time*.38),180,[[0,"rgba(95,239,220,.42)"],[.6,"rgba(77,224,217,.10)"],[1,"rgba(29,163,207,0)"]]);
   glow(oc,92*Math.cos(time*.25),98*Math.sin(time*.25),135,[[0,"rgba(207,155,249,.28)"],[1,"rgba(163,152,251,0)"]]);
   for(let i=0;i<4;i++){let a=time*.34+i*TAU/4;glow(oc,Math.cos(a)*155,Math.sin(a)*155,67,[[0,"rgba(237,255,255,.9)"],[.24,"rgba(201,246,255,.52)"],[1,"rgba(197,239,255,0)"]])}
   oc.restore();
   for(let i=0;i<3;i++){shape(1-i*.012,i*.9,.91+i*.05);oc.shadowBlur=18-i*4;oc.shadowColor=i===1?"#b5a1ff":"#b0f6ff";oc.strokeStyle=i===0?"rgba(230,254,255,.90)":i===1?"rgba(195,190,255,.48)":"rgba(143,242,246,.35)";oc.lineWidth=i===0?4.2:1.3;oc.stroke()}oc.shadowBlur=0;
   // Refraction glints follow the changing membrane, rather than fixed highlights.
   for(let k=0;k<5;k++){
    const a0=time*.27+k*TAU/5,span=.24+.18*(.5+.5*Math.sin(time*.7+k));
    oc.beginPath();for(let j=0;j<=30;j++){const a=a0+j*span/30;const r=(181+11*Math.sin(a*5-time*.8)+6*Math.sin(a*8+time*.67)+5*Math.sin(a*3+time*.48)+v*13*Math.sin(a*6+time*2.3))*base;const x=Math.cos(a)*r,y=Math.sin(a)*r;j?oc.lineTo(x,y):oc.moveTo(x,y)}
    oc.lineWidth=8+v*3;oc.lineCap="round";oc.strokeStyle="rgba(195,249,255,.46)";oc.shadowBlur=24;oc.shadowColor="#a8f8ff";oc.stroke();oc.lineWidth=3;oc.strokeStyle="rgba(250,255,255,.85)";oc.shadowBlur=9;oc.stroke();oc.shadowBlur=0
   }
   glow(oc,0,1,63+v*9,[[0,"rgba(242,255,255,.98)"],[.20,"rgba(207,255,255,.94)"],[.42,"rgba(161,254,243,.56)"],[1,"rgba(139,252,237,0)"]]);
   if(active){for(let i=0;i<2;i++){const p=(time*.35+i*.5)%1;arc(180+p*65,0,TAU,"rgba(167,234,255,"+((1-p)*.13*(.4+v)) +")",1.1)}}
   oc.restore();
  }
  function draw(time){background(time);core(time)}
  function frame(now){raf=0;if(destroyed||paused||document.hidden||!panel.isConnected||panel.closest("#view-dot")?.hidden)return;if(now-last>=32){const dt=Math.min(.08,Math.max(.001,(now-last)/1000));last=now;t+=dt;if(now-levelAt>220)target=0;level+=(target-level)*.24;energy+=(clamp(level*3,0,1)-energy)*.12;draw(t)}raf=requestAnimationFrame(frame)}
  function start(){if(!raf&&!destroyed&&!paused&&!document.hidden&&panel.isConnected&&!panel.closest("#view-dot")?.hidden){last=performance.now();raf=requestAnimationFrame(frame)}}
  function toggle(value){paused=value;panel.classList.toggle("orbitReduced",paused);motion.setAttribute("aria-pressed",String(paused));motion.title=paused?"Resume animation":"Pause animation";motion.textContent=paused?"Motion off":"Motion on";if(paused){cancelAnimationFrame(raf);raf=0;if(!resize())draw(t)}else{resize();start()}}
  function visibility(){if(document.hidden){cancelAnimationFrame(raf);raf=0}else start()}
  function point(e){px=clamp(e.clientX/Math.max(1,innerWidth)-.5,-.5,.5);py=clamp(e.clientY/Math.max(1,innerHeight)-.5,-.5,.5)}
  const changed=e=>toggle(e.matches);pref.addEventListener?.("change",changed);panel.addEventListener("pointermove",point);document.addEventListener("visibilitychange",visibility);
  motion.onclick=()=>toggle(!paused);
  function update(next,text){const changed=state!==(next||"idle");state=next||"idle";panel.dataset.orbitState=state;
    const titles={idle:"I'm here.",connecting:"Connecting.",listening:"I'm listening.",speaking:"I'm speaking.",muted:"Mic is muted.",silent:"Voice is muted.",working:"On it.",interrupted:"I'm listening.",ended:"Until next time."};
    if(changed||heading.textContent!==titles[state])heading.textContent=titles[state]||"I'm here.";const labels={idle:"STANDBY",connecting:"CONNECTING",listening:"LISTENING",speaking:"SPEAKING",muted:"MIC MUTED",silent:"VOICE MUTED",working:"PROCESSING",interrupted:"INTERRUPTED",ended:"CALL ENDED"};glyph.textContent=labels[state]||"READY";if(text)glyph.title=text;if(paused)draw(t)}
  function setCaption(role,text){const clean=String(text||"").trim();if(!clean)return;const value=clean.length>260?"…"+clean.slice(-257).replace(/^\S*\s/,""):clean; if(caption.textContent===value)return;
    const previous=caption.textContent,oldRole=caption.dataset.role;
    const append=oldRole===role&&value.startsWith(previous)&&/\s$/.test(previous);
    const fragment=document.createDocumentFragment(),words=(append?value.slice(previous.length):value).match(/\S+|\s+/g)||[];
    let i=0;for(const word of words){if(/^\s+$/.test(word)){fragment.append(document.createTextNode(word));continue}const el=document.createElement("span");el.className="orbitWord";el.textContent=word;el.style.setProperty("--word-delay",Math.min(i++,12)*22+"ms");fragment.append(el)}
    if(append)caption.append(fragment);else caption.replaceChildren(fragment);
    caption.dataset.role=role;caption.classList.remove("orbitCaptionReveal");void caption.offsetWidth;caption.classList.add("orbitCaptionReveal")}
  function meter(v){target=clamp(Number(v)||0,0,1);levelAt=performance.now()}
  resize();toggle(paused);update("idle");
  return {update,caption:setCaption,meter,reset(){caption.textContent="Speak naturally. AIRA is ready when you are.";caption.dataset.role="";update("idle")},destroy(){destroyed=true;cancelAnimationFrame(raf);observer.disconnect();pref.removeEventListener?.("change",changed);panel.removeEventListener("pointermove",point);document.removeEventListener("visibilitychange",visibility)}};
 }
 window.AiraVoiceOrbit={mount};
})();
