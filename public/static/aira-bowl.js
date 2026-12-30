(() => {
  "use strict";
  const clamp=x=>Math.min(1,Math.max(0,x)),smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
  const lerp=(a,b,t)=>a+(b-a)*t;
  const mix=(a,b,t)=>a.map((v,i)=>Math.round(lerp(v,b[i],t)));
  const rgb=c=>"rgb("+c.join(",")+")";
  const white=[255,255,255],rim=[210,218,255],cyan=[143,213,241],navy=[11,29,58],accent=[63,124,255],highlight=[85,120,237],darkGhost=[92,111,146],darkAccent=[143,230,244];
  const motion=matchMedia("(prefers-reduced-motion: reduce)");
  const canvas=document.getElementById("bowl"),nav=document.getElementById("nav"),statement=document.getElementById("platform"),split=document.getElementById("split"),stmt=document.getElementById("statement-text"),row=document.getElementById("split-row"),art=document.getElementById("art-focus");
  let ctx=null;
  try{ctx=canvas.getContext("2d",{alpha:false})}catch(_){}
  if(!ctx)canvas.hidden=true;
  const ascii=/\s+/;
  function splitText(el){
    const original=el.innerText.replace(/\s+/g," ").trim();
    el.setAttribute("aria-label",original);
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),nodes=[];
    while(walker.nextNode())nodes.push(walker.currentNode);
    const letters=[];
    nodes.forEach(node=>{
      const flagged=!!node.parentElement.closest(".hl");
      const fragment=document.createDocumentFragment();
      for(const token of node.nodeValue.split(/(\s+)/)){
        if(!token)continue;
        if(ascii.test(token)){fragment.append(document.createTextNode(token));continue}
        const word=document.createElement("span");word.className="word";word.setAttribute("aria-hidden","true");
        for(const ch of Array.from(token)){
          const letter=document.createElement("span");letter.className="letter";letter.textContent=ch;
          word.append(letter);letters.push({letter,flagged});
        }
        fragment.append(word);
      }
      node.replaceWith(fragment);
    });
    return letters;
  }
  const heroLetters=splitText(document.getElementById("hero-title")),statementLetters=splitText(stmt),splitLetters=splitText(document.getElementById("split-title"));
  function paint(letters,p,spread,final,mid,ghost){
    for(let i=0;i<letters.length;i++){
      const {letter,flagged}=letters[i],t=clamp((p*(1+spread)-i/Math.max(1,letters.length-1))/spread);
      let opacity=1,blur=0,color=flagged&&final===navy?highlight:final;
      if(!motion.matches){
        if(t<.35){const x=smooth(t/.35);opacity=x;blur=lerp(7,1.5,x);color=ghost}
        else if(t<.70){const x=smooth((t-.35)/.35);blur=lerp(1.5,0,x);color=mix(ghost,mid,x)}
        else color=mix(mid,color,smooth((t-.70)/.30));
      }
      letter.style.opacity=String(opacity);letter.style.filter=blur>.1?"blur("+blur.toFixed(1)+"px)":"none";letter.style.color=rgb(color);
    }
  }
  const keys=[0,.03,.08,.18,.40,.66,.87,1.15,1.43,1.8];
  const tips=[.30,.45,.65,.80,.95,1.05,1.05,1.10,1.30,2.40];
  const halves=[.34,.38,.38,.38,.38,.46,.66,.90,1.60,3];
  const softs=[.22,.26,.22,.22,.19,.16,.13,.10,.10,.10];
  function sample(q,values){if(q<=0)return values[0];for(let i=1;i<keys.length;i++)if(q<=keys[i])return lerp(values[i-1],values[i],(q-keys[i-1])/(keys[i]-keys[i-1]));return values.at(-1)}
  let cur=[-.30,.30,.10],image=ctx?ctx.createImageData(canvas.width,canvas.height):null;
  function draw(t,params){
    if(!ctx)return;
    const [tip,half,soft]=params,w=canvas.width,h=canvas.height,aspect=innerWidth/Math.max(1,innerHeight);
    if(tip<=-.28){ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);return}
    const tipSafe=Math.max(.035,tip),points=[];
    for(let i=0;i<=48;i++){const y=lerp(-.3,tipSafe,i/48);points.push([half*aspect*Math.pow(Math.max(0,1-y/tipSafe),.72),y])}
    const segments=[];
    for(let i=1;i<points.length;i++){const [ax,ay]=points[i-1],[bx,by]=points[i],dx=bx-ax,dy=by-ay;segments.push([ax,ay,dx,dy,Math.max(1e-9,dx*dx+dy*dy)])}
    const data=image.data;
    for(let y=0;y<h;y++){
      const py=(y+.5)/h;
      for(let x=0;x<w/2;x++){
        const px=Math.abs((x+.5)/w-.5)*aspect;
        let nearest=Infinity;
        for(const [ax,ay,dx,dy,len] of segments){
          const k=clamp(((px-ax)*dx+(py-ay)*dy)/len),ex=px-ax-dx*k,ey=py-ay-dy*k;
          nearest=Math.min(nearest,ex*ex+ey*ey);
        }
        const inside=py<tipSafe&&px<half*aspect*Math.pow(Math.max(0,1-py/tipSafe),.72);
        const sd=(inside?-1:1)*Math.sqrt(nearest)-.25;
        const g=1-smooth((sd+soft)/(2*soft));
        const color=g<.38?mix(white,rim,smooth(g/.38)):mix(rim,cyan,smooth((g-.38)/.62));
        for(const xx of [x,w-1-x]){const i=(y*w+xx)*4;data[i]=color[0];data[i+1]=color[1];data[i+2]=color[2];data[i+3]=255}
      }
    }
    ctx.putImageData(image,0,0);
  }
  let begun=performance.now(),lastDraw=-Infinity,raf=0,lastQ=-1,lastSplit=-2,lastP=-1,reduced=false;
  function frame(now){
    raf=0;
    if(document.hidden)return;
    const q=Math.max(0,scrollY/Math.max(1,innerHeight)),splitTop=split.getBoundingClientRect().top/innerHeight;
    const simple=motion.matches;
    if(simple){
      if(!reduced){reduced=true;cur=[.68,.46,.17];draw(now,cur);paint(heroLetters,1,.35,navy,accent,white);paint(statementLetters,1,.16,navy,accent,white);paint(splitLetters,1,.35,white,darkAccent,darkGhost);stmt.style.transform="none";row.style.opacity="1";row.style.transform="none";art.style.transform="none";nav.classList.add("on")}
      return;
    }
    reduced=false;
    const elapsed=now-begun,entry=smooth((elapsed-170)/1100),s=clamp((q-.69)/.74),p=clamp((q-.56)/2.03),p2=clamp((.8-splitTop)/.65);
    if(lastP<1||lastQ!==q||Math.abs(lastSplit-splitTop)>.001){
      paint(heroLetters,clamp(elapsed/1250),.35,navy,accent,white);
      paint(statementLetters,p,.16,navy,accent,white);
      paint(splitLetters,p2,.35,white,darkAccent,darkGhost);
      stmt.style.transform="translateY("+(0.205*(1-s)*(1-s)*innerHeight)+"px)";
      nav.classList.toggle("on",p>.4||q>2.7);
      row.style.opacity=p2>.92?"1":"0";row.style.transform=p2>.92?"none":"translateY(14px)";
      art.style.transform="scale("+(1.08-.08*clamp(1-splitTop))+")";
      lastP=clamp(elapsed/1250);lastQ=q;lastSplit=splitTop;
    }
    if(now-lastDraw>40&&q<3.65){
      const target=[sample(q,tips)+Math.sin(now*.00033+1.3)*.017,sample(q,halves)+Math.sin(now*.0005)*.013,sample(q,softs)];
      if(elapsed<1270)cur=[lerp(-.30,target[0],entry),lerp(.30,target[1],entry),lerp(.10,target[2],entry)];
      else cur=cur.map((v,i)=>lerp(v,target[i],.2));
      draw(now,cur);lastDraw=now;
    }
    if(q<3.65||elapsed<1270)raf=requestAnimationFrame(frame);
  }
  function start(){if(!raf&&!document.hidden)raf=requestAnimationFrame(frame)}
  motion.addEventListener("change",()=>{lastQ=-1;lastP=-1;reduced=false;start()});
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&raf){cancelAnimationFrame(raf);raf=0}else start()});
  addEventListener("resize",()=>{lastQ=-1;lastDraw=-Infinity;start()},{passive:true});
  addEventListener("scroll",start,{passive:true});
  start();
})();
