import {Cloud,DOTS} from './cloud';
export type MorphMode='portrait'|'core'|'brain'|'research'|'design'|'dot'|'spaces'|'business'|'agents';
export const modes:MorphMode[]=['portrait','core','brain','research','design','dot','spaces','business','agents'];
export const modeMeta:Record<MorphMode,{label:string;title:string;line:string;tag:string}>={portrait:{label:'AIRA',title:'AIRA 2.0',line:'Intelligence,\nreimagined.',tag:'One connected AI.'},core:{label:'Avatar',title:'AIRA Core',line:'An identity,\nmade of light.',tag:'Original AIRA avatar concept'},brain:{label:'Brain',title:'AIRA Brain',line:'Think\ndeeper.',tag:'Reasoning · memory · tools'},research:{label:'Research',title:'AIRA Research',line:'Discover\nmore.',tag:'Evidence · sources · insights'},design:{label:'Design',title:'AIRA Design',line:'Create\nfreely.',tag:'Ideas · visual design · iteration'},dot:{label:'Voice',title:'AIRA Voice',line:'Talk\nnaturally.',tag:'Voice · context · connection'},spaces:{label:'Spaces',title:'AIRA Spaces',line:'Keep it all\ntogether.',tag:'Files · projects · context'},business:{label:'Business',title:'AIRA Business',line:'Work\nsmarter.',tag:'Analysis · decisions · workflows'},agents:{label:'Agents',title:'AIRA Agents',line:'Make\nit happen.',tag:'Plan · delegate · deliver'}};
type V=[number,number,number];type Sample={p:V;n:V};
const T=Math.PI*2,R=()=>Math.random(),jitter=(s:number)=>(R()-.5)*s;
const norm=(x:number,y:number,z:number):V=>{let l=Math.hypot(x,y,z)||1;return [x/l,y/l,z/l]};
function sphere(center:V,r:number,scale:V=[1,1,1]):Sample{let a=R()*T,v=R()*2-1,q=Math.sqrt(1-v*v),n:V=[q*Math.cos(a),v,q*Math.sin(a)];return {p:[center[0]+r*n[0]*scale[0],center[1]+r*n[1]*scale[1],center[2]+r*n[2]*scale[2]],n:norm(n[0]/scale[0],n[1]/scale[1],n[2]/scale[2])}}
function line(a:V,b:V,r=.035):Sample{let u=R(),n=norm(jitter(2),jitter(2),jitter(2));return{p:[a[0]+(b[0]-a[0])*u+n[0]*r,a[1]+(b[1]-a[1])*u+n[1]*r,a[2]+(b[2]-a[2])*u+n[2]*r],n}}
function ring(center:V,major:number,minor:number,tilt=0,azimuth=0):Sample{let t=R()*T,w=R()*T,rr=major+minor*Math.cos(w),x=rr*Math.cos(t),y=rr*Math.sin(t),z=minor*Math.sin(w),nx=Math.cos(w)*Math.cos(t),ny=Math.cos(w)*Math.sin(t),nz=Math.sin(w),s=Math.sin(tilt),c=Math.cos(tilt),sy=Math.sin(azimuth),cy=Math.cos(azimuth);const rot=(a:number,b:number,c0:number):V=>{let Y=b*c-c0*s,Z=b*s+c0*c;return[a*cy+Z*sy,Y,Z*cy-a*sy]};let pp=rot(x,y,z),nn=rot(nx,ny,nz);return {p:[pp[0]+center[0],pp[1]+center[1],pp[2]+center[2]],n:nn}}
function box(center:V,extent:V):Sample{let axis=Math.floor(R()*3),side=R()<.5?-1:1,p:V=[jitter(extent[0]),jitter(extent[1]),jitter(extent[2])],n:V=[0,0,0];p[axis]=extent[axis]*.5*side;n[axis]=side;return{p:[p[0]+center[0],p[1]+center[1],p[2]+center[2]],n}}
function roundedBox(center:V,extent:V,r=.06):Sample{let q=box(center,extent);let n=q.n;for(let a=0;a<3;a++){const d=q.p[a]-center[a],limit=extent[a]*.5-r;if(Math.abs(d)>limit&&r>0){q.p[a]=center[a]+Math.sign(d)*(limit+(Math.abs(d)-limit)*.8);n[a]=Math.sign(d)}}q.n=norm(...n);return q}
export function makeShape(mode:Exclude<MorphMode,'portrait'>):{p:Float32Array;n:Float32Array}{
 const p=new Float32Array(DOTS*3),n=new Float32Array(DOTS*3);
 // Prepare a stable set of organic network hubs intrinsic to each shape.
 const hubs:V[]=[[-1.08,.6,0],[1.08,.6,0],[0,1.16,.12],[-.92,-.64,.2],[.92,-.64,.2],[0,-1.12,-.05],[0,0,.65]];
 const nodes:V[]=[[-1.1,.62,.05],[0,1.12,-.13],[1.1,.62,.05],[-.98,-.58,.17],[.98,-.58,.17],[0,-1.05,-.1],[0,0,.5]];
 const edges=[[0,1],[1,2],[0,3],[2,4],[3,5],[4,5],[0,6],[1,6],[2,6],[3,6],[4,6],[5,6]];
 for(let i=0;i<DOTS;i++){
 let q:Sample,u=R();
 if(mode==='core'){
  if(u<.43){q=sphere([0,.56,.0],1,[.56,.77,.43]);q.p[0]*=(.86+.14*Math.max(0,q.p[1]));}
  else if(u<.57){q=sphere([0,-.94,-.04],1,[1.03,.51,.37]);if(q.p[1]<-1.12)q.p[1]=-1.12+jitter(.04)}
  else if(u<.67){let a=R()*T,v=R(),r=.13+.055*v;q={p:[r*Math.cos(a),-.55+.42*v,.13*Math.sin(a)],n:norm(Math.cos(a),.08,Math.sin(a))}}
  else if(u<.83){let x=jitter(.99),y=.62+jitter(.14),z=.47-1.1*x*x;q={p:[x,y,z],n:norm(x*2.2,0,1)}}else if(u<.87){let stroke=Math.floor(R()*3);q=stroke===0?line([-.16,-1.02,.37],[0,-.69,.37],.014):stroke===1?line([0,-.69,.37],[.16,-1.02,.37],.014):line([-.09,-.9,.37],[.09,-.9,.37],.014)}
  else if(u<.95){let side=R()<.5?-1:1;q=ring([side*.54,.55,0],.21,.035,0,Math.PI/2)}
  else{q=ring([0,.52,0],.72,.016,.21,.1)}
 }else if(mode==='brain'){
  if(u<.52){let side=R()<.5?-1:1,a=R()*T,v=R()*2-1,rad=Math.sqrt(1-v*v),fold=1+Math.sin(a*9+v*14)*.08+Math.cos(v*19-a*3)*.04;let nx=rad*Math.cos(a),ny=v,nz=rad*Math.sin(a);q={p:[side*.48+.64*nx*fold,.91*ny*fold+.09,.64*nz*fold],n:norm(nx,ny,nz)}}
  else if(u<.72){let a=hubs[Math.floor(R()*hubs.length)],b=hubs[Math.floor(R()*hubs.length)];q=line(a,b,.025)}
  else if(u<.86){q=sphere(hubs[Math.floor(R()*hubs.length)],.09)}
  else{q=ring([0,.05,0],1.38,.018,Math.PI/5+Math.floor(R()*3)*.65,Math.floor(R()*3)*Math.PI/3)}
 }else if(mode==='research'){
   if(u<.46){const side=R()<.5?-1:1,x=R()*1.15,y=(R()-.5)*1.62,z=.3*Math.sin(x*1.8)-.18+Math.floor(R()*4)*.028; q={p:[side*x,y+.06*Math.sin(x*3)-.08,z],n:norm(-side*.54*Math.cos(x*1.8),0,1)}}
   else if(u<.7){let side=R()<.5?-1:1,row=Math.floor(R()*8),x=.1+R()*.94,y=.57-row*.16; q={p:[side*x,y+.06*Math.sin(x*3)-.08,.3*Math.sin(x*1.8)-.025],n:[0,0,1]}}
   else if(u<.78){q=line([0,-.87,-.18],[0,.8,-.18],.045)}
   else if(u<.94){q=ring([.47,.56,.57],.43,.025,-.15,.15)}
   else{q=line([.78,.23,.58],[1.2,-.25,.58],.045)}
 }else if(mode==='design'){
   if(u<.50){let layer=Math.floor(R()*3),x=jitter(1.65),y=jitter(1.06);let angle=-.13+layer*.07,ca=Math.cos(angle),sa=Math.sin(angle);q={p:[x*ca-y*sa+layer*.13-.13,x*sa+y*ca+layer*.23-.23,-layer*.19],n:[0,0,1]}}
   else if(u<.72){let x=jitter(1.40),y=.41,side=Math.floor(R()*4);q=side===0?line([-.7,-.45,.09],[-.7,.45,.09],.018):side===1?line([.7,-.45,.09],[.7,.45,.09],.018):side===2?line([-.7,y,.09],[.7,y,.09],.018):line([-.7,-y,.09],[.7,-y,.09],.018)}
   else if(u<.87){let cx=[-.48,-.15,.18,.51][Math.floor(R()*4)];q=sphere([cx,-.62,.16],.10,[1,1,.37])}
   else{q=ring([.65,.65,.1],.29,.025,.1,.0)}
 }else if(mode==='spaces'){
   let i=Math.floor(R()*4),x=(i%2?1:-1)*.55,y=(i<2?1:-1)*.49;
   if(u<.78){q=roundedBox([x,y,.05],[.89,.78,.36],.065)}
   else if(u<.94){q=line([-1.0,-1.05,-.21],[1.0,-1.05,-.21],.022)}
   else{q=ring([0,0,-.3],1.37,.018,.25,.17)}
 }else if(mode==='business'){
   if(u<.65){let i=Math.floor(R()*5),h=[.38,.65,.88,1.18,1.57][i],x=-.95+i*.47;q=box([x,-.82+h/2,0],[.27,h,.24])}
   else if(u<.87){let i=Math.floor(R()*4),h=[.38,.65,.88,1.18,1.57];q=line([-.95+i*.47,-.7+h[i],.19],[-.95+(i+1)*.47,-.7+h[i+1],.19],.025)}
   else{q=R()<.5?line([-1.25,-.9,.03],[1.25,-.9,.03],.027):line([-1.25,-.9,.03],[-1.25,1.05,.03],.027)}
 }else if(mode==='dot'){
   if(u<.30){let a=R()*T;if(R()<.58){q={p:[.275*Math.cos(a),.30+jitter(.51),.1+.245*Math.sin(a)],n:norm(Math.cos(a),0,Math.sin(a))}}else{let side=R()<.5?-1:1,v=R(),rr=Math.sqrt(1-v*v);q={p:[.275*rr*Math.cos(a),.30+side*(.255+.265*v),.1+.245*rr*Math.sin(a)],n:norm(rr*Math.cos(a),side*v,rr*Math.sin(a))}}}
   else if(u<.48){let t=Math.PI+R()*Math.PI,x=.51*Math.cos(t),y=.51*Math.sin(t)+.2,z=.08+jitter(.045);q={p:[x,y,z],n:norm(x,y-.2,.3)}}
   else if(u<.58){q=R()<.5?line([0,-.32,.08],[0,-.82,.08],.048):line([-.41,-.82,.08],[.41,-.82,.08],.038)}
   else if(u<.91){let b=Math.floor(R()*6),side=R()<.5?-1:1,x=side*(.75+b*.13),height=.18+.7*Math.sin((b+1)/7*Math.PI);q=box([x,0,-.08],[.055,height,.06])}
   else{q=ring([0,0,0],1.37,.018,.25,.1)}
 }else{
   if(u<.56){let center=nodes[Math.floor(R()*nodes.length)];q=sphere(center,center===nodes[6]?.29:.18)}
   else if(u<.86){let pair=edges[Math.floor(R()*edges.length)];q=line(nodes[pair[0]],nodes[pair[1]],.028)}
   else{q=ring([0,0,0],1.4,.018,.6,Math.floor(R()*3)*Math.PI/3)}
 }
 // Keep feature symbols centered in the same perspective as the portrait.
 const scale=mode==='research'?1.16:1.13;p.set([q.p[0]*scale,q.p[1]*scale-.15,q.p[2]*scale],i*3);n.set(q.n,i*3)
 }
 return{p,n}
}
