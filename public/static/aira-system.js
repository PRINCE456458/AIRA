(() => {
  "use strict";
  const descriptions={
    chat:["Conversation","Ask a question, draft a plan, or request code."],
    brain:["Intelligence","A configured model generates and streams a response."],
    code:["Builder","Review generated code in a preview before publishing."],
    study:["Study","Plan revision, practice, and track topics."],
    work:["Workspace","Organise projects, notes, tasks and files."],
    memory:["Memory","Review and remove saved information you choose to keep."],
    security:["Security","Account checks and specific approvals protect private actions."],
    dot:["DOT voice","Voice input and spoken output depend on available integrations."]
  };
  const coordinates={chat:[15,49],brain:[44,43],code:[73,18],study:[22,14],work:[76,46],memory:[56,78],security:[88,79],dot:[14,80]};
  const flows=[
    {label:"ASK AIRA",steps:[["chat","Start with your question","Type naturally in the AIRA chat. No special assistant to select."],["brain","Think and respond","The configured model generates an answer using the context available to it."],["chat","Keep the conversation going","Read the answer, ask a follow-up or request a more detailed explanation."]]},
    {label:"BUILD A WEBSITE",steps:[["chat","Describe what you want","Explain the website, layout, features and constraints in a normal AIRA message."],["code","Review the generated code","Open the code preview. Check desktop and mobile before making changes."],["security","Decide what to publish","AIRA must not publish or submit external changes without the required permission."]]},
    {label:"STUDY SMARTER",steps:[["study","Start with a learning goal","Choose the topic, your level and how much time you can study."],["brain","Understand through examples","Ask for explanations, practice and hints in the language you use."],["work","Keep your progress organised","Use the study planner, notes and workspace to record what you have learned."]]},
    {label:"YOUR DATA",steps:[["memory","Choose what to keep","Account memory and saved chats are separate from a temporary conversation."],["work","Review your saved work","Open your account's projects, files and chat records when authorised."],["security","Stay in control","View privacy settings and deletion controls. Sensitive actions require confirmation."]]}
  ];
  const maps=[...document.querySelectorAll("[data-map]")],motion=matchMedia("(prefers-reduced-motion: reduce)");
  let paused=false,activeIndex=-1;
  function highlight(map,key,zoom=false){
    const stage=map.querySelector(".map-stage");
    stage.classList.toggle("focused",!!key);
    const linked=new Set(key?[key]:[]);
    map.querySelectorAll("[data-edge]").forEach(line=>{
      const pair=line.dataset.edge.split(" "),hot=key&&pair.includes(key);
      line.classList.toggle("hot",!!hot);
      if(hot)pair.forEach(k=>linked.add(k));
    });
    map.querySelectorAll("[data-node]").forEach(node=>node.classList.toggle("hot",linked.has(node.dataset.node)));
    const tooltip=map.querySelector(".map-tooltip");
    tooltip.querySelector("b").textContent=key?descriptions[key][0]:"One connected workspace.";
    tooltip.querySelector("span").textContent=key?descriptions[key][1]:"Tap or hover a node to explore.";
    const xy=key?coordinates[key]:[50,50];
    const focus=zoom&&!paused&&!motion.matches;
    stage.style.setProperty("--zoom",focus?"1.12":"1");
    stage.style.setProperty("--tx",focus?((50-xy[0])*.12)+"%":"0%");
    stage.style.setProperty("--ty",focus?((50-xy[1])*.10)+"%":"0%");
  }
  for(const map of maps){
    const stage=map.querySelector(".map-stage");let dragging=false,x=0,y=0,rx=0,ry=0;
    const defaultNode=()=>map.dataset.map==="journey"&&activeIndex>=0?flows[Math.floor(activeIndex/3)].steps[activeIndex%3][0]:null;
    map.querySelectorAll("[data-node]").forEach(node=>{
      node.addEventListener("pointerenter",()=>highlight(map,node.dataset.node));
      node.addEventListener("focus",()=>highlight(map,node.dataset.node));
      node.addEventListener("click",()=>highlight(map,node.dataset.node,map.dataset.map==="journey"));
    });
    map.addEventListener("pointerleave",()=>{if(!dragging)highlight(map,defaultNode(),map.dataset.map==="journey")});
    map.addEventListener("pointerdown",e=>{if(e.target.closest("button")||motion.matches||paused||e.pointerType==="touch")return;dragging=true;x=e.clientX;y=e.clientY;map.setPointerCapture(e.pointerId)});
    map.addEventListener("pointermove",e=>{if(!dragging)return;rx=Math.max(-18,Math.min(18,rx+(e.clientY-y)*-.13));ry=Math.max(-26,Math.min(26,ry+(e.clientX-x)*.15));x=e.clientX;y=e.clientY;stage.style.setProperty("--rx",rx+"deg");stage.style.setProperty("--ry",ry+"deg")});
    const release=()=>dragging=false;map.addEventListener("pointerup",release);map.addEventListener("pointercancel",release);map.addEventListener("lostpointercapture",release);
    map.querySelector(".map-reset").addEventListener("click",()=>{rx=ry=0;stage.style.setProperty("--rx","0deg");stage.style.setProperty("--ry","0deg");highlight(map,defaultNode(),map.dataset.map==="journey")});
  }
  const track=document.querySelector(".journey-track"),sticky=track.querySelector(".journey-sticky"),journeyMap=maps[1];
  const total=flows.reduce((n,f)=>n+f.steps.length,0);
  function draw(index,force=false){
    index=Math.max(0,Math.min(total-1,index));if(index===activeIndex&&!force)return;
    activeIndex=index;
    const flow=Math.floor(index/3),step=index%3,[node,title,detail]=flows[flow].steps[step];
    document.querySelector("#step-index").textContent=flows[flow].label+" / "+String(step+1).padStart(2,"0")+" OF 03";
    document.querySelector("#step-title").textContent=title;
    document.querySelector("#step-text").textContent=detail;
    document.querySelector("#step-bar").style.width=((step+1)/3*100)+"%";
    document.querySelector("#step-count").textContent=String(index+1).padStart(2,"0")+" / "+total;
    document.querySelector("#step-prev").disabled=index===0;document.querySelector("#step-next").disabled=index===total-1;
    document.querySelectorAll("[data-flow]").forEach(b=>b.setAttribute("aria-pressed",String(Number(b.dataset.flow)===flow)));
    highlight(journeyMap,node,true);
  }
  let frame=0;
  function fromScroll(){frame=0;const rect=track.getBoundingClientRect();const range=track.offsetHeight-sticky.offsetHeight;if(rect.top<=0&&rect.bottom>=sticky.offsetHeight&&range>0)draw(Math.min(total-1,Math.floor(-rect.top/range*total)));else if(rect.top>0)draw(0);else draw(total-1)}
  function schedule(){if(!frame)frame=requestAnimationFrame(fromScroll)}
  function go(index){index=Math.max(0,Math.min(total-1,index));draw(index);const range=track.offsetHeight-sticky.offsetHeight;const top=scrollY+track.getBoundingClientRect().top+Math.min(range,range*(index+.45)/total);scrollTo({top,behavior:"instant"})}
  document.querySelectorAll("[data-flow]").forEach(b=>b.addEventListener("click",()=>go(Number(b.dataset.flow)*3)));
  document.querySelector("#step-prev").addEventListener("click",()=>go(activeIndex-1));
  document.querySelector("#step-next").addEventListener("click",()=>go(activeIndex+1));
  const toggle=document.querySelector("#pause-motion");
  toggle.addEventListener("click",()=>{paused=!paused;document.body.classList.toggle("paused",paused);toggle.setAttribute("aria-pressed",String(paused));toggle.textContent=paused?"Resume motion":"Pause motion";draw(activeIndex,true)});
  motion.addEventListener("change",()=>{for(const map of maps)map.querySelector(".map-reset").click();draw(activeIndex,true)});
  addEventListener("scroll",schedule,{passive:true});addEventListener("resize",schedule);draw(0,true);schedule();
})();
