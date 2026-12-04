(() => {
  "use strict";
  const root=document.getElementById("achievementVault");
  if(!root||root.dataset.ready)return;
  root.dataset.ready="1";
  const $=id=>document.getElementById(id);
  const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key)||"null")??fallback;}catch(_){return fallback;}};
  const badges=[
    {name:"First Spark",description:"Earn your first 25 XP",test:s=>s.xp>=25},
    {name:"Quick Learner",description:"Reach 100 XP",test:s=>s.xp>=100},
    {name:"Strategic Mind",description:"Reach 250 XP",test:s=>s.xp>=250},
    {name:"Focus Builder",description:"Complete 3 focus sessions",test:s=>s.focus>=3},
    {name:"Habit Starter",description:"Log 5 habit check-ins",test:s=>s.habits>=5},
    {name:"Consistency",description:"Build a 3-day learning streak",test:s=>s.streak>=3}
  ];
  function snapshot(){
    const neural=read("aira_neural_arena_v1",{});
    const habits=read("aira_habit_tracker_v1",[]);
    let focus=0;
    try{for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key&&key.startsWith("aira-focus-"))focus+=Math.max(0,Number(localStorage.getItem(key))||0);}}catch(_){}
    const habitLogs=Array.isArray(habits)?habits.reduce((n,h)=>n+(Array.isArray(h.logs)?h.logs.length:0),0):0;
    return {xp:Math.max(0,Number(neural.xp)||0),focus,habits:habitLogs,streak:Math.max(0,Number(neural.streak)||0)};
  }
  function render(){
    const stats=snapshot(),unlocked=badges.map(b=>b.test(stats)),count=unlocked.filter(Boolean).length;
    $("vaultUnlocked").textContent=count+" / "+badges.length;
    const progress=$("vaultProgress");
    if(window.AiraProgress)window.AiraProgress(progress,count/badges.length*100);
    else{progress.classList.add("aira-progress-fill");progress.dataset.progress=String(Math.round(count/badges.length*20)*5);}
    const cards=root.querySelectorAll(".vault-badge");
    cards.forEach((card,index)=>{
      const on=!!unlocked[index];card.classList.toggle("is-unlocked",on);card.setAttribute("aria-label",badges[index].name+": "+(on?"unlocked":"locked"));
      const status=card.querySelector("small");if(status)status.textContent=on?"Unlocked · "+badges[index].description:badges[index].description;
      card.dataset.unlocked=String(on);
    });
    const next=badges.find((b,i)=>!unlocked[i]);
    $("vaultNext").textContent=next?"Next: "+next.name+" — "+next.description:"All six achievements unlocked. Keep building at your own pace.";
  }
  $("vaultRefresh").addEventListener("click",render);
  document.addEventListener("aira:update",render);
  window.addEventListener("storage",render);
  render();
})();