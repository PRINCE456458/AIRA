// Render a small directed graph from plain-text edges. No HTML or external resources.
(() => {
  const ns="http://www.w3.org/2000/svg";
  function svgNode(root,tag,attrs){
    const item=document.createElementNS(ns,tag);
    for(const [key,value] of Object.entries(attrs))item.setAttribute(key,value);
    root.append(item);return item;
  }
  function layout(edges){
    const nodes=new Map();
    for(const [a,b] of edges){
      if(!nodes.has(a))nodes.set(a,{to:[],incoming:0,depth:0});
      if(!nodes.has(b))nodes.set(b,{to:[],incoming:0,depth:0});
      nodes.get(a).to.push(b);nodes.get(b).incoming++;
    }
    const ready=[...nodes.values()].filter(node=>!node.incoming);
    for(const node of ready){
      for(const name of node.to){
        const next=nodes.get(name);
        next.depth=Math.max(next.depth,node.depth+1);
        if(!--next.incoming)ready.push(next);
      }
    }
    if(ready.length!==nodes.size)return null;
    const rows=[];
    for(const n of nodes.values())(rows[n.depth]??=[]).push(n);
    const width=Math.max(...rows.map(r=>r.length))*242;
    rows.forEach((row,y)=>row.forEach((n,x)=>{
      n.x=(x+.5)*width/row.length;n.y=y*104+34;
    }));
    return {width,height:rows.length*104-34,nodes};
  }
  window.dotDiagrams=root=>{
    for(const code of root.querySelectorAll('code[data-language="diagram"]')){
      const block=code.closest(".codeblock");
      if(!block||block.querySelector("svg.dotDiagram"))continue;
      const edges=code.textContent.trim().split(/\r?\n/).map(line=>line.split("->").map(t=>t.trim()));
      if(edges.length>18||edges.some(e=>e.length!==2||e.some(t=>!t||t.length>28)))continue;
      const view=layout(edges);
      if(!view)continue;
      const {width,height,nodes}=view;
      const wrap=document.createElement("div");wrap.className="dotGraph";
      const svg=svgNode(wrap,"svg",{class:"dotDiagram",role:"img","aria-label":code.textContent,width,height,viewBox:"0 0 "+width+" "+height});
      for(const [from,to] of edges){
        const a=nodes.get(from),b=nodes.get(to),bottom=a.y+21,top=b.y-28;
        const mid=(bottom+top)/2;
        svgNode(svg,"path",{d:`M${a.x} ${bottom} C${a.x} ${mid} ${b.x} ${mid} ${b.x} ${top}`,fill:"none",stroke:"currentColor","stroke-width":1.6});
        svgNode(svg,"path",{d:`M${b.x-5} ${top}h10l-5 8z`,fill:"currentColor"});
      }
      for(const [label,n] of nodes){
        svgNode(svg,"rect",{x:n.x-110,y:n.y-20,width:220,height:40,rx:12,fill:"var(--soft)",stroke:"currentColor"});
        const text=svgNode(svg,"text",{x:n.x,y:n.y+5,fill:"currentColor","font-size":14,"text-anchor":"middle"});
        text.textContent=label;
      }
      const source=document.createElement("details");
      const summary=document.createElement("summary");summary.textContent="Diagram source";
      block.before(wrap,source);source.append(summary,block);
      for(const t of svg.querySelectorAll("text"))if(t.getComputedTextLength()>200){
        t.setAttribute("textLength",200);t.setAttribute("lengthAdjust","spacingAndGlyphs");
      }
    }
  };
})();
