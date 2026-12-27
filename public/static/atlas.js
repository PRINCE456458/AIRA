(()=>{
const $=id=>document.getElementById(id), hero=$('hero'), canvas=$('cosmos');
window.drawAira=function(ctx,scene,time,px,py,compact){
 const {sin,cos,PI}=Math, turns=2*PI,t=.66*time+px*.75,tilt=.74+.30*sin(time*.9)+py*.6;
 const N=compact?46:84,M=compact?96:168;
 const colors=[['#ff4c20','#ff9356','#ffdeac'],['#9675ff','#e489ff','#ffe5fc'],['#259dae','#59efe5','#d8fff1'],['#ff446b','#ff878b','#ffe8cb']][scene];
 ctx.globalCompositeOperation='lighter';ctx.lineWidth=compact?.005:.0036;
 for(let j=0;j<N;j++){
  const v=j/N*turns,ratio=j/N;
  ctx.beginPath();
  for(let i=0;i<=M;i++){
   const u=i/M*turns,angle=(scene===0?3:scene+1)*u+time*.74;
   const ripple=.22*cos(angle)+.03*sin(6*u+time);
   const tube= .38+.13*sin(2*u+time);
   const radius= .9+ripple+tube*cos(v+angle);
   let x=radius*cos(u),y=radius*sin(u),z=tube*sin(v+angle)+.46*sin(angle);
   if(scene===1){x=1.27*cos(u)*cos(v);y=1.27*cos(u)*sin(v);z=1.27*sin(u)+ripple}
   if(scene===2){x=1.26*sin(u);y=.72*sin(2*u+time*.25)+.35*cos(v);z=.63*cos(u)+.43*sin(v)}
   const X=x*cos(t)-z*sin(t),Z=x*sin(t)+z*cos(t),Y=y*cos(tilt)-Z*sin(tilt),k=5/(5-y*sin(tilt)-Z*cos(tilt));
   ctx.lineTo(k*(X*.91+Y*.414),k*(Y*.91-X*.414))
  }
  ctx.globalAlpha=.23+.46*(.5+.5*cos(3*v+time));
  ctx.strokeStyle=colors[ratio<.51?0:ratio<.87?1:2];ctx.stroke()
 }
 ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
};
if(!hero || !canvas) return;
let ctx=null;try{ctx=canvas.getContext('2d')}catch(_){}
hero.dataset.renderer=ctx?'canvas':'css';
const scenes=[
['PERSONAL AI WORKSPACE','Meet AIRA.','From your first question to a working website. Research, write and build in one conversation.','Open workspace','chat','#ff8042'],
['RESEARCH','Go deeper.','Explore a topic, compare ideas and turn your questions into research notes.','Start researching','research','#ffc287'],
['APP BUILDER','Make it.','Describe the website you have in mind and preview it in App Builder.','Open builder','builder','#b9a2ff'],
['INTERACTIVE AVATAR','In orbit.','Meet the interactive AIRA avatar and explore it in three dimensions.','View avatar','hologram','#86ffe0']
];
const {sin,cos,PI}=Math, tau=PI*2;
let scene=0,w,h,frame,time=0,last=0,px=0,py=0,inView=true,paused=false;
const gentle=matchMedia('(prefers-reduced-motion: reduce)');
paused=gentle.matches;
let seed=321;
const random=()=> (seed=seed*16807%2147483647)/2147483647;
const stars=Array.from({length:105},()=>[random(),random(),random()]);
function draw(){
 if(!ctx)return;
 const mobile=w<760, cx=w*(mobile?.5:.745),cy=h*(mobile?.222:.49),scale=Math.min(w*(mobile?.285:.142),h*(mobile?.118:.24));
 ctx.clearRect(0,0,w,h);
 const tint=scenes[scene][5], glow=ctx.createRadialGradient(cx,cy,0,cx,cy,scale*1.55);
 glow.addColorStop(0,tint+'30');glow.addColorStop(.58,tint+'15');glow.addColorStop(1,tint+'00');
 ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
 ctx.fillStyle='#fff';
 for(const [x,y,s] of stars){ctx.globalAlpha=.55*s;ctx.fillRect(x*w,y*h,s*1.6,s*1.6)}
 ctx.globalAlpha=1;
 ctx.save();ctx.translate(cx,cy);ctx.scale(scale,scale);window.drawAira(ctx,scene,time,px,py,mobile);ctx.restore();
}
function tick(now){
 if(now-last>=32){time+=Math.min(60,now-last)*.001;last=now;draw();hero.dataset.frame=String(Math.floor(time*1000))}
 frame=requestAnimationFrame(tick);
}
let timer;
function schedule(){
 clearInterval(timer);
 hero.querySelector('.story').setAttribute('aria-live',paused?'polite':'off');
 if(!paused && inView && !document.hidden){
   timer=setInterval(()=>{
     if(!hero.querySelector('.story:focus-within, .controls button:focus-visible')) change(1);
   },7000);
 }
}
function sync(){
 schedule();
 cancelAnimationFrame(frame);
 $('motion').textContent=paused?'Play motion':'Pause motion';
 $('motion').setAttribute('aria-pressed',String(paused));
 hero.dataset.motion=paused||!inView||document.hidden?'paused':'playing';
 if(inView&&!document.hidden){draw();if(!paused&&ctx){last=performance.now();frame=requestAnimationFrame(tick)}}
}
function resize(){
 w=hero.clientWidth;h=hero.clientHeight;
 if(ctx){const d=Math.min(devicePixelRatio,1.6);canvas.width=w*d;canvas.height=h*d;ctx.setTransform(d,0,0,d,0,0)}
 sync();
}
function change(step){
 schedule();
 scene=(scene+step+4)%4;
 const [tag,title,copy,label,url,color]=scenes[scene];
 $('category').textContent=tag;hero.querySelector('h1').textContent=title;$('intro').textContent=copy;
 $('launch').textContent=label+' ↗';$('launch').href='/'+url;$('position').textContent='0'+(scene+1)+' / 04';
 hero.style.setProperty('--ice',color);draw();
 if(!paused&&!gentle.matches)hero.querySelector('.story').animate?.([{opacity:.25,transform:'translateY(10px)'},{opacity:1,transform:'none'}],350);
}
$('prev').onclick=()=>change(-1);$('next').onclick=()=>change(1);
$('motion').onclick=()=>{paused=!paused;sync()};
hero.addEventListener('pointermove',e=>{if(!paused&&!gentle.matches){let bounds=hero.getBoundingClientRect();px=(e.clientX-bounds.left)/w-.5;py=(e.clientY-bounds.top)/h-.5}});
hero.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')change(-1);if(e.key==='ArrowRight')change(1)});
gentle.addEventListener?.('change',e=>{paused=e.matches;sync()});
addEventListener('resize',resize);document.addEventListener('visibilitychange',sync);
addEventListener('pageshow',sync);
resize();
if('IntersectionObserver' in window)new IntersectionObserver(([e])=>{inView=e.isIntersecting;sync()}).observe(hero);
})();
