// AIRA projection chamber. Cross sections are [height, half-width, depth, lateral offset, forward offset].
(()=>{
"use strict";
const {sin,cos,PI}=Math,T=2*PI;
const blooms=new WeakMap();
function bloom(c){
 const src=c.canvas;
 let b=blooms.get(src);
 if(!b){b=document.createElement("canvas");blooms.set(src,b)}
 const w=Math.ceil(src.width/7),h=Math.ceil(src.height/7);
 if(b.width!==w||b.height!==h){b.width=w;b.height=h}
 const q=b.getContext('2d');
 q.drawImage(src,0,0,w,h);
 c.save();c.resetTransform();c.globalCompositeOperation='lighter';
 c.globalAlpha=.36;c.drawImage(b,0,0,src.width,src.height);
 q.drawImage(b,0,0,Math.ceil(w/3),Math.ceil(h/3));
 c.globalAlpha=.25;c.drawImage(b,0,0,Math.ceil(w/3),Math.ceil(h/3),0,0,src.width,src.height);
 c.restore()
}
function frame(c,w,h,t,mode,rotation,tilt,compact){
 const u=Math.min(h/9.5,w/4.95),cx=w/2,ground=h*.5+3.5*u;
 const voice=mode===3?.5+.28*sin(t*17)+.22*sin(t*31):0;
 const breathe=.035*sin(t*2.2),angle=.2+rotation+.095*sin(t*.73);
 const ca=cos(angle),sa=sin(angle),head=mode===1?-.12:mode===2?.14:0;
 const color=mode===2?'112,182,255':'52,231,255';
 const aqua=a=>'rgba('+color+','+a+')';
 function glow(x,y,r,a,sy=1,rgb=color){
  c.save();c.translate(x,y);c.scale(1,sy);
  const g=c.createRadialGradient(0,0,0,0,0,r);
  for(const [stop,m] of [[0,1],[.25,.51],[.63,.13],[1,0]])g.addColorStop(stop,'rgba('+rgb+','+a*m+')');
  c.fillStyle=g;c.fillRect(-r,-r,2*r,2*r);c.restore()
 }
 function stroke(points,style,l=1,close=false,fill=null){
  c.beginPath();for(const p of points)c.lineTo(p[0],p[1]);
  if(close)c.closePath();
  if(fill){c.fillStyle=fill;c.fill()}
  c.strokeStyle=style;c.lineWidth=l;c.stroke()
 }
 c.fillStyle='#020810';c.fillRect(0,0,w,h);
 c.lineJoin='round';c.lineCap='round';
 glow(cx,h*.42,u*5,.31,1,'19,108,147');
 let seed=128;
 const rnd=()=> (seed=seed*16807%2147483647)/2147483647;
 for(let i=0;i<26;i++){
  const x=cx+(rnd()-.5)*u*12+.5*u*sin(t*.17+i),y=h*rnd();
  glow(x,y,u*(.6+rnd()*2.3),.055,.45,'43,143,184');
 }
 for(let i=0;i<15;i++){
  const x=cx+(i-7)*u*.77+.16*u*sin(t*.23+i),y=rnd()*h*.53;
  if(Math.abs(x-cx)<u*1.6)continue;
  stroke([[x,y-u],[x,ground]],aqua(.07),.6);
  for(let j=0;j<8;j++){
   const yy=y+j*u*.55,dx=rnd()*1.1*u;
   stroke([[x,yy],[x+dx,yy-dx*.05]],aqua(.13),.6);
   glow(x,yy,.13*u,.65,.58);c.fillStyle=aqua(.75);c.fillRect(x-1,yy-1,2,2)
  }
 }
 c.globalCompositeOperation='lighter';
 glow(cx,ground,u*5.8,.44,.23);
 glow(cx,ground,u*2.8,.69,.19);
 function ring(r,a,b,opacity,l){
  c.beginPath();c.ellipse(cx,ground,r*u,r*u*.205,0,a,b);
  c.strokeStyle=aqua(opacity);c.lineWidth=l;c.stroke()
 }
 for(let j=0;j<39;j++)ring(1.05+j*.09,0,T,j%6?.1:.51,j%6?.6:1.15);
 for(let j=0;j<54;j++){
  const a=t*(j%2?1:-1)*(.15+.22*rnd())+j*2.4;
  ring(1.1+3.7*rnd(),a,a+.15+rnd()*.94,.23+.48*rnd(),.6+1.5*rnd())
 }
 for(let j=0;j<144;j++){
  const a=j*T/144+t*.09,r=u*3.27,v=r+(j%6===0?.33:.1)*u;
  stroke([[cx+r*cos(a),ground+r*.205*sin(a)],[cx+v*cos(a),ground+v*.205*sin(a)]],aqua(.4),.8)
 }
 for(let i=0;i<230;i++){
  const x=cx+(rnd()-.5)*w*1.16,y=h*((rnd()+10-t*(.012+.024*rnd()))%1);
  const b=.68+.31*sin(i+t*1.9);
  if(i%7===0)glow(x,y,u*.104,b*.55);
  c.fillStyle=aqua(b);c.fillRect(x,y,rnd()*1.7+.3,rnd()*1.7+.3)
 }
 glow(cx,ground-4.8*u,u*2.15,.19,2);
 c.globalCompositeOperation='source-over';
 const N=compact?20:32;
 function project(x,y,z){
  const X=x*ca+z*sa,Z=z*ca-x*sa,k=26/(26-Z);
  return [cx+u*k*X,ground-u*(3.95+(y-3.95)*k-Z*(.07+tilt*.24)),Z];
 }
 // Smooth lofts with cloth folds, edge light and a fine UV grid.
 function shell(profile,side=1,part='',intensity=1){
  const rings=[],rows=profile.length-1,seg=part==='finger'?1:compact?3:5;
  const sideSway=side*.038*sin(t*1.8);
  const shape=(row,q)=>{
   const p=profile[row],n=profile[row+1],prev=profile[Math.max(0,row-1)],next=profile[Math.min(rows,row+2)];
   return p.map((v,k)=>v+.5*q*(n[k]-prev[k]+q*(2*prev[k]-5*v+4*n[k]-next[k]+q*(3*(v-n[k])+next[k]-prev[k]))))
  };
  for(let j=0;j<=rows*seg;j++){
   const [y,rx,rz,x,z]=j===rows*seg?profile[rows]:shape(Math.floor(j/seg),j/seg%1);
   const ring=[];
   for(let i=0;i<N;i++){
    const v=i*T/N,arm=part==='arm'||part==='finger';
    const crease=part==='cloth'||part==='arm'?1+.047*sin(7*v+3*y)+.033*sin(y*23+sin(v*3)*1.5):1;
    const offset=arm?sideSway*Math.max(0,6-y):0;
    const X=side*x+rx*sin(v)*crease+offset;
    const Y=y+(y>4?breathe*Math.min(1,y-4):0)+(part==='hood'?head*rz*cos(v):0);
    ring.push(project(X,Y,z+rz*cos(v)*crease))
   }
   rings.push(ring)
  }
  const front=Math.round(-angle*N/T),at=(r,i)=>r[(i+N*4)%N],left=front-N/4,right=front+N/4;
  const edge1=rings.map(r=>at(r,left)),edge2=rings.map(r=>at(r,right));
  const outline=[...edge1,...edge2.slice().reverse()];
  const coords=outline.map(p=>p[0]);
  const g=c.createLinearGradient(Math.min(...coords),0,Math.max(...coords)+.01,0);
  for(const [p,col] of [[0,'#68f8ffbb'],[.08,'#1abbd395'],[.28,'#095169db'],[.55,'#072636dd'],[.84,'#087b98ae'],[1,'#89ffffc9']])g.addColorStop(p,col);
  stroke(outline,aqua(.8*intensity),.85,true,g);
  c.globalCompositeOperation='lighter';
  for(let j=0;j<rings.length;j++){
   const r=rings[j];
   stroke(r,aqua((j%seg?.095:.33)*intensity),j%seg?.52:.75,true);
  }
  for(let i=left;i<=right;i++){
   stroke(rings.map(r=>at(r,i)),aqua((i%3?.2:.4)*intensity),.62);
   if(part!=='finger'&&i%2===0){
    const p=[];for(let j=0;j<rings.length;j+=seg)p.push(at(rings[j],i+(j/seg%2)));
    stroke(p,aqua(.21*intensity),.58)
   }
  }
  stroke(edge1,aqua(.56),1);stroke(edge2,aqua(.62),1);
  c.globalCompositeOperation='source-over'
 }
 function line(points,a=.82,b=.94,fill=null){stroke(points.map(p=>project(...p)),aqua(a),b,!!fill,fill)}
 function leg(s){
  const z=s*.115;
  shell([[0,.34,.54,.62,z+.14],[.11,.36,.58,.62,z+.14],[.27,.34,.51,.62,z+.12],[.43,.29,.34,.62,z],[.75,.31,.32,.61,z]],s);
  shell([[.45,.28,.28,.62,z],[.82,.34,.34,.61,z],[1.38,.38,.38,.59,z-.03],[1.88,.31,.32,.56,z+.01],[2.13,.35,.37,.56,z+.04],[2.39,.38,.4,.56,z],[3.15,.45,.45,.53,z],[3.78,.51,.49,.49,z],[4.15,.45,.42,.46,z]],s,'cloth');
  for(const y of [.18,.51,.73,1.71,2.38,3.39]){
   const x=s*(.63-y*.038),r=y>3?.455:y>2?.38:.32;
   line([[x-r,y,z],[x-r*.65,y-.06,z+r*.78],[x,y-.09,z+r],[x+r*.65,y-.06,z+r*.78],[x+r,y,z]],.77,1.2)
  }
  const x=s*.56;
  line([[x-.26,2.16,z+.33],[x,2.28,z+.44],[x+.26,2.16,z+.33],[x+.2,1.86,z+.37],[x,1.76,z+.39],[x-.2,1.86,z+.37]],.76,1,'#14678175');
  line([[s*.63,3.38,z+.45],[s*.92,3.32,z+.28],[s*.88,2.67,z+.26],[s*.63,2.73,z+.42]],.57,.9,'#0f547944')
 }
 function arm(s){
  shell([[3.65,.18,.19,1.48,.17],[4.05,.24,.24,1.48,.12],[4.5,.31,.31,1.45,.02],[4.95,.27,.3,1.38,-.06],[5.18,.31,.31,1.34,-.04],[5.73,.365,.4,1.25,0],[6.05,.38,.41,1.13,0],[6.37,.32,.35,1.02,0],[6.52,.14,.22,.89,0]],s,'arm');
  shell([[3.43,.135,.12,1.46,.22],[3.61,.205,.165,1.49,.19],[3.87,.18,.15,1.48,.17],[4.05,.16,.17,1.48,.11]],s,'arm');
  shell([[3.47,.042,.05,1.21,.31],[3.55,.065,.09,1.245,.29],[3.73,.085,.09,1.355,.23]],s,'finger');
  for(let i=0;i<4;i++){
   const x=1.34+i*.09,y=3.14+.049*Math.abs(i-1);
   shell([[y,.025,.035,x-.05,.29],[y+.16,.043,.055,x,.24],[3.55,.048,.056,x,.205]],s,'finger',.6)
  }
  for(const [y,x,r] of [[4.04,1.48,.25],[4.72,1.42,.3],[5.55,1.27,.36],[6,1.15,.4]]){
   const X=s*x+s*.038*sin(t*1.8)*(6-y);
   line([[X-r,y,0],[X,y-.08,r+.06],[X+r,y,0]],.86,1.3)
  }
 }
 const near=sa>=0?-1:1;
 leg(-near);leg(near);arm(-near);
 shell([[3.66,.29,.34,0,0],[3.95,.88,.49,0,0],[4.33,.92,.5,0,0],[4.72,.83,.45,0,0],[5.33,.99,.57,0,0],[5.89,1.11,.62,0,0],[6.24,1.09,.53,0,0],[6.45,.87,.45,0,0],[6.67,.47,.4,0,0]],1,'cloth');
 shell([[4.03,.94,.51,0,.01],[4.12,.98,.535,0,.01],[4.4,.94,.53,0,.01],[4.46,.9,.5,0,.01]]);
 for(const s of [-1,1]){
  const plate=[[.075,5.27,.59],[.79,5.38,.41],[.98,5.94,.29],[.72,6.27,.43],[.18,6.04,.65]];
  line(plate.map(([x,y,z])=>[x*s,y+breathe,z]),.77,1.1,'#0b476f52');
  for(let i=0;i<6;i++)line([[s*.17,5.43+i*.08+breathe,.64],[s*.76,5.51+i*.08+breathe,.47]],.41,.7);
  for(let i=0;i<3;i++){
   const x=i*.29+.09;
   line([[x*s,4.08,.56-x*x*.31],[(x+.24)*s,4.08,.54-x*x*.38],[(x+.24)*s,4.41,.54-x*x*.38],[x*s,4.41,.56-x*x*.31]],.65,.9,'#0d4a64b9')
  }
 }
 arm(near);
 shell([[6.13,.23,.36,0,.22],[6.4,.65,.55,0,.08],[6.68,.525,.53,0,0],[7.04,.56,.59,0,0],[7.55,.56,.56,0,0],[7.85,.38,.4,0,0],[7.99,.09,.12,0,0]],1,'hood');
 // Recessed face and nested illuminated hood seams.
 for(let j=4;j>=0;j--){
  const points=[];
  for(let i=0;i<60;i++){
   const v=T*i/60,x=(.393+.022*j)*sin(v)*(.96+.12*cos(v));
   points.push([x,7.19+breathe+head*.54+(.47+.041*j)*cos(v)-.052*cos(2*v),.627-.64*x*x-.086*Math.abs(cos(v))-.01*j])
  }
  line(points,j===1?1:.52,j===1?1.6:.74,j===0?'#02101cee':null)
 }
 for(let j=0;j<4;j++){
  const y=6.18+j*.058+breathe;
  line([[-.59,y+.28,.32],[-.32,y+.07,.53],[.06,y,.6],[.45,y+.12,.46],[.58,y+.23,.29]],.68,.78)
 }
 for(let i=0;i<4;i++){
  const y=5.83+breathe-i*.064;
  line([[.22,y,.668],[.53,y,.57]],.91,1.48)
 }
 const [hx,hy]=project(0,7.25+breathe,.63);
 glow(hx,hy,u*.37,.26+voice*.37,.62);
 for(let j=-5;j<=5;j++){
  const l=.005+(voice*.115+(mode===1?.09:.011))*(.55+.44*sin(j*3+t*12));
  line([[j*.039,7.19-l+breathe,.65],[j*.039,7.19+l+breathe,.65]],.25+voice*.45,1.1)
 }
 c.globalCompositeOperation='lighter';
 for(const y of [7.92,6.42,4.35,2.06,.34]){
  const [x,v]=project(0,y,.3);glow(x,v,u*1.55,.17,.16)
 }
 for(let k=0;k<6;k++)glow(cx+sin(t*.6+k*2)*u*1.8,ground-u*(.3+.25*cos(t+k)),u*.85,.12,.55);
 const scan=(t*(mode===2?.72:.39))%1;
 glow(cx,ground-u*scan*8.15,u*2,.19,.055);
 for(let i=0;i<85;i++){
  const x=cx+(rnd()-.5)*u*3.65,y=ground-u*8.16*((rnd()+t*.08)%1);
  c.fillStyle=aqua(rnd()*.77);c.fillRect(x,y,.7+rnd(),1.6)
 }
 glow(cx,ground,u*2.28,.37,.125);
 for(const s of [-1,1])glow(cx+s*u*.62,ground,u*.69,.45,.21);
 c.globalCompositeOperation='source-over';
 bloom(c);
}

window.AiraProjection=(canvas,status)=>{
 const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw Error("No canvas");
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let alive=true,raf=0,mode=0,speechActive=false,yaw=0,pitch=0,t=0,last=-100,paused=reduce.matches;
 const button=canvas.parentNode.querySelector('.projection-motion');
 function draw(now){
  raf=0;if(!alive||document.hidden)return;
  const w=canvas.clientWidth,h=canvas.clientHeight,compact=w<520;
  if(w&&h&&(paused||now-last>=(compact?40:31))){
   const d=Math.min(devicePixelRatio||1,compact?1.5:1.35,Math.sqrt(1550000/(w*h)));
   if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
    canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)
   }
   ctx.setTransform(d,0,0,d,0,0);
   if(!paused)t+=Math.min(64,now-last)/1000;
   last=now;frame(ctx,w,h,t,mode === 3 || speechActive ? 3 : mode,yaw,pitch,compact)
  }
  if(!paused&&w&&h)raf=requestAnimationFrame(draw)
 }
 function refresh(){if(raf)cancelAnimationFrame(raf);last=-100;raf=requestAnimationFrame(draw)}
 function toggle(){
  if(button){button.textContent=paused?'Play motion':'Pause motion';button.setAttribute('aria-pressed',String(paused))}
  refresh()
 }
 if(button)button.onclick=()=>{paused=!paused;toggle()};
 // Synchronize to actual chat utterance events, with cleanup when leaving the projection.
 function onSpeech(event){speechActive=event.detail?.speaking===true;refresh()}
 document.addEventListener("aira:avatar-speech",onSpeech);
 document.addEventListener('visibilitychange',refresh);toggle();
 status.textContent='HOLOGRAM ONLINE';
 return {setMode(m){mode=Number(m);if(paused)refresh()},
 setPointer(x,y){yaw=x;pitch=y;if(paused||!raf)refresh()},
 stop(){alive=false;cancelAnimationFrame(raf);document.removeEventListener('visibilitychange',refresh);document.removeEventListener('aira:avatar-speech',onSpeech);if(button)button.onclick=null}};
};
window.AiraProjection.frame=frame;
})();
