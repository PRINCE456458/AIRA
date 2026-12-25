// Draw a toroidal ribbon as independently projected strands.
(()=>{
 const canvas=document.querySelector('#loom');if(!canvas)return;
 const ctx=canvas.getContext('2d');if(!ctx)return;
 let size=0,raf,last=0,phase=.2;
 function redraw(now){
  if(now-last>34){
   phase+=Math.min(50,now-last)*.00036;last=now;
   const d=Math.min(2,devicePixelRatio);size=canvas.clientWidth;
   if(canvas.width!==Math.round(size*d)){canvas.width=canvas.height=Math.round(size*d)}
   ctx.setTransform(canvas.width/3.7,0,0,canvas.height/3.7,canvas.width/2,canvas.height/2);
   ctx.clearRect(-2,-2,4,4);window.drawAira(ctx,0,phase,0,0,size<520);
  }
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)raf=requestAnimationFrame(redraw)
 }
 window.addEventListener("resize",()=>{cancelAnimationFrame(raf);redraw(performance.now()+40)});redraw(performance.now()+40)
})();