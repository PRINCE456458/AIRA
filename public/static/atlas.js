(()=>{
const $=id=>document.getElementById(id), hero=$('hero'), canvas=$('cosmos');
if(!hero || !canvas) return;
const ctx=canvas.getContext('2d');
const scenes=[
['PERSONAL AI WORKSPACE','Meet AIRA.','Ask a question, explore a new subject or build your next project with AI.','Start chatting','chat','#80dfff'],
['RESEARCH','Go deeper.','Explore a topic, compare ideas and turn your questions into research notes.','Start researching','research','#ffc287'],
['APP BUILDER','Make it.','Describe the website you have in mind and preview it in App Builder.','Open builder','builder','#b9a2ff'],
['INTERACTIVE AVATAR','In orbit.','Meet the interactive AIRA avatar and explore it in three dimensions.','View avatar','hologram','#86ffe0']
];
const {sin,cos,PI}=Math, tau=PI*2;
let scene=0,w,h,frame,time=0,last=0,px=0,py=0,inView=true,paused=false;
const gentle=matchMedia('(prefers-reduced-motion: reduce)');
let seed=321;
const random=()=> (seed=seed*16807%2147483647)/2147483647;
const stars=Array.from({length:420},()=>[random(),random(),random()]);
function draw(){
 if(!ctx)return;
 const mobile=w<760, cx=w*(mobile?.5:.72),cy=h*(mobile?.222:.49),scale=Math.min(w*(mobile?.296:.18),h*(mobile?.127:.295));
 ctx.clearRect(0,0,w,h);
 const tint=scenes[scene][5], glow=ctx.createRadialGradient(cx,cy,0,cx,cy,scale*1.55);
 glow.addColorStop(0,tint+'30');glow.addColorStop(.58,tint+'15');glow.addColorStop(1,tint+'00');
 ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
 ctx.fillStyle='#fff';
 for(const [x,y,s] of stars){ctx.globalAlpha=.55*s;ctx.fillRect(x*w,y*h,s*1.6,s*1.6)}
 ctx.globalAlpha=1;
 const a=.55+time*.21+px*.7,b=.45+py*.55+.17*sin(time*.4),ca=cos(a),sa=sin(a),cb=cos(b),sb=sin(b);
 const count=mobile?6200:13500;
 ctx.globalCompositeOperation='lighter';
 for(let layer=0;layer<2;layer++){
 ctx.fillStyle=layer?'#fff':tint;
 for(let i=layer;i<count;i+=2){
 const u=tau*i/count,v=tau*((i*0.61803399)%1),r=.24+.09*cos(9*u+time);
 let x,y,z;
 if(scene===0){
 const d=.81+.32*cos(3*u)+r*cos(v);
 x=d*cos(2*u);y=d*sin(2*u);z=.46*sin(3*u)+r*sin(v);
 }else if(scene===1){
 const d=Math.sqrt(i/count)*1.32,angle=d*6+i%5*tau/5+sin(v)*.21;
 x=d*cos(angle);y=.15*cos(v);z=d*sin(angle);
 }else if(scene===2){
 x=(u/PI-1)*1.28;y=.62*sin(u*1.6+time)+.42*cos(v);z=.53*sin(v+u);
 }else{
 y=u/PI-1;const d=Math.sqrt(1-y*y)*(.97+.08*sin(7*v+time+6*y));x=d*cos(v);z=d*sin(v);
 }
 const X=x*ca-z*sa,Z=z*ca+x*sa,Y=y*cb-Z*sb,depth=y*sb+Z*cb,k=4/(4-depth);
 const size=k*(i%53===0?2.2:mobile?1:1.55);
 ctx.globalAlpha=Math.min(1,.72*k*k*(.72+.28*cos(v*4+time)));
 ctx.fillRect(cx+scale*k*X,cy+scale*k*Y,size,size);
 }}
 ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
}
function tick(now){
 if(now-last>=32){time+=Math.min(60,now-last)*(gentle.matches?.00022:.001);last=now;draw()}
 frame=requestAnimationFrame(tick);
}
let timer;
function schedule(){
 clearInterval(timer);
 hero.querySelector('.story').setAttribute('aria-live',paused?'polite':'off');
 if(!paused && inView && !document.hidden){
   timer=setInterval(()=>{
     if(!hero.querySelector('.story:hover, .story:focus-within, .controls:focus-visible, .controls button:focus-visible')) change(1);
   },7000);
 }
}
function sync(){
 schedule();
 cancelAnimationFrame(frame);
 $('motion').textContent=paused?'Play motion':'Pause motion';
 if(inView&&!document.hidden){draw();if(!paused&&ctx)frame=requestAnimationFrame(tick)}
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
hero.addEventListener('pointermove',e=>{if(!paused&&!gentle.matches){px=e.clientX/w-.5;py=e.clientY/h-.5}});
hero.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')change(-1);if(e.key==='ArrowRight')change(1)});
addEventListener('resize',resize);document.addEventListener('visibilitychange',sync);
addEventListener('pageshow',sync);
resize();
if('IntersectionObserver' in window)new IntersectionObserver(([e])=>{inView=e.isIntersecting;sync()}).observe(hero);
})();
