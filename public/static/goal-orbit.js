(() => {
  "use strict";
  const root=document.getElementById("goalOrbit");
  if(!root||root.dataset.ready)return;
  root.dataset.ready="1";
  const $=id=>document.getElementById(id);
  const STORE="aira_goal_orbit_v1";
  let goals=[];
  try{const saved=JSON.parse(localStorage.getItem(STORE)||"[]");if(Array.isArray(saved))goals=saved.filter(g=>g&&typeof g.id==="string"&&typeof g.name==="string").slice(0,50);}catch(_){}
  const save=()=>{try{localStorage.setItem(STORE,JSON.stringify(goals));$("goalOrbitStatus").textContent="Saved on this device. Your goals are not uploaded.";return true;}catch(_){$("goalOrbitStatus").textContent="Browser storage is full. Export your goals and remove older items.";return false;}};
  const exportGoals=()=>{const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),goals},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="aira-goals.json";document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);};
  function render(){
    const list=$("goalOrbitList");list.replaceChildren();
    const active=goals.filter(g=>!g.complete).length,done=goals.length-active;
    $("goalOrbitCount").textContent=active;
    $("goalOrbitSummary").textContent=active+" active · "+done+" completed · saved on this device";
    $("goalOrbitExport").disabled=!goals.length;
    if(!goals.length){const empty=document.createElement("div");empty.className="goal-orbit-empty";empty.textContent="Your next milestone starts with one goal. Add a goal above to begin.";list.append(empty);return;}
    goals.forEach(goal=>{
      const card=document.createElement("article");card.className="goal-orbit-item"+(goal.complete?" is-complete":"");
      const head=document.createElement("div");head.className="goal-orbit-item-head";
      const title=document.createElement("h4");title.textContent=goal.name;
      const state=document.createElement("span");state.className="goal-orbit-state";state.textContent=goal.complete?"Completed":"In progress";head.append(title,state);
      const why=document.createElement("p");why.textContent=goal.why||"A goal worth working toward.";
      const meta=document.createElement("small");meta.textContent=goal.target?"Target: "+goal.target:"No target date set";
      const actions=document.createElement("div");actions.className="goal-orbit-item-actions";
      const toggle=document.createElement("button");toggle.type="button";toggle.textContent=goal.complete?"Reopen goal":"Mark complete";toggle.addEventListener("click",()=>{goal.complete=!goal.complete;goal.updatedAt=new Date().toISOString();save();render();});
      const remove=document.createElement("button");remove.type="button";remove.className="goal-orbit-delete";remove.textContent="Delete";remove.addEventListener("click",()=>{goals=goals.filter(g=>g.id!==goal.id);save();render();});
      actions.append(toggle,remove);card.append(head,why,meta,actions);list.append(card);
    });
  }
  $("goalOrbitForm").addEventListener("submit",event=>{
    event.preventDefault();
    const name=$("goalOrbitName").value.trim();
    if(!name){$("goalOrbitStatus").textContent="Enter a goal name first.";return;}
    if(goals.length>=50){$("goalOrbitStatus").textContent="Goal limit reached (50). Export and archive older goals.";return;}
    goals.unshift({id:Date.now().toString(36)+Math.random().toString(36).slice(2,7),name:name.slice(0,100),why:$("goalOrbitWhy").value.trim().slice(0,180),target:$("goalOrbitDate").value,complete:false,createdAt:new Date().toISOString()});
    save();render();$("goalOrbitForm").reset();$("goalOrbitStatus").textContent="Goal created and saved locally.";
  });
  $("goalOrbitExport").addEventListener("click",exportGoals);
  render();
})();