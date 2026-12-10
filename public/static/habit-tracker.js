(() => {
  "use strict";
  const root = document.getElementById("habitTracker");
  if (!root || root.dataset.ready) return;
  root.dataset.ready = "1";
  const $ = (selector) => root.querySelector(selector);
  const STORE = "aira_habit_tracker_v1";
  const today = () => {
    const d = new Date();
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  };
  const shiftDate = (date, amount) => {
    const d = new Date(date + "T12:00:00");
    d.setDate(d.getDate()+amount);
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  };
  const defaults = () => [
    {id:"learn",name:"Learn something new",logs:[]},
    {id:"skill",name:"Practice a skill",logs:[]},
    {id:"read",name:"Read for 10 minutes",logs:[]}
  ];
  let habits = defaults();
  const safeText = (value) => String(value || "").trim().slice(0,48);
  const save = () => {
    try { localStorage.setItem(STORE,JSON.stringify(habits)); $("#habitStatus").textContent="Saved on this device."; }
    catch (_) { $("#habitStatus").textContent="Browser storage is unavailable; progress may not persist."; }
  };
  const streakFor = (habit) => {
    const set = new Set(habit.logs);
    let cursor = today();
    if (!set.has(cursor)) cursor = shiftDate(cursor,-1);
    let count=0;
    while(set.has(cursor) && count<3650){count++;cursor=shiftDate(cursor,-1);}
    return count;
  };
  const render = () => {
    const date=today();
    $("#habitToday").textContent=new Date().toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"}).toUpperCase();
    const list=$("#habitList"); list.replaceChildren();
    let done=0,weekDone=0,weekSlots=0,active=0;
    habits.forEach((habit,index)=>{
      const isDone=habit.logs.includes(date);
      if(isDone) done++;
      const streak=streakFor(habit);
      if(streak>0) active++;
      const item=document.createElement("div"); item.className="habit-item"+(isDone?" is-done":"");
      const main=document.createElement("label"); main.className="habit-main";
      const check=document.createElement("input"); check.type="checkbox";check.className="habit-check";check.checked=isDone;check.setAttribute("aria-label","Mark "+habit.name+" complete today");
      check.addEventListener("change",()=>{
        const current=new Set(habit.logs);
        if(check.checked) current.add(date); else current.delete(date);
        habit.logs=Array.from(current).sort();save();render();
      });
      const name=document.createElement("span");name.className="habit-name";name.textContent=habit.name;
      main.append(check,name);
      const meta=document.createElement("div");meta.className="habit-meta";
      const streakEl=document.createElement("span");streakEl.className="habit-streak";streakEl.textContent=streak+" day"+(streak===1?"":"s");
      const week=document.createElement("div");week.className="habit-week";week.setAttribute("aria-label","Last seven days");
      for(let offset=6;offset>=0;offset--){
        const day=shiftDate(date,-offset),hit=habit.logs.includes(day);
        if(hit) weekDone++;weekSlots++;
        const dot=document.createElement("i");dot.className="habit-day"+(hit?" is-done":"");dot.title=day+(hit?" · completed":" · not completed");week.append(dot);
      }
      const remove=document.createElement("button");remove.type="button";remove.className="habit-remove";remove.textContent="×";remove.setAttribute("aria-label","Remove "+habit.name);
      remove.addEventListener("click",()=>{habits=habits.filter((_,i)=>i!==index);save();render();});
      meta.append(streakEl,week,remove);item.append(main,meta);list.append(item);
    });
    $("#habitDoneCount").textContent=done;
    $("#habitStreakCount").textContent=active;
    $("#habitWeekRate").textContent=weekSlots?Math.round(weekDone/weekSlots*100)+"%":"0%";
    if(!habits.length){const empty=document.createElement("p");empty.className="workspace-empty";empty.textContent="No habits yet. Add one small routine above to get started.";list.append(empty);}
  };
  try {
    const stored=JSON.parse(localStorage.getItem(STORE)||"null");
    if(Array.isArray(stored)) habits=stored.filter(h=>h&&typeof h.id==="string"&&typeof h.name==="string"&&Array.isArray(h.logs)).slice(0,20).map(h=>({id:h.id,name:safeText(h.name),logs:h.logs.filter(d=>/^\\d{4}-\\d{2}-\\d{2}$/.test(d)).slice(-365)}));
  } catch (_) {}
  $("#habitAddForm").addEventListener("submit",(event)=>{
    event.preventDefault();
    const input=$("#habitNewName"),name=safeText(input.value);
    if(!name)return;
    if(habits.length>=20){$("#habitStatus").textContent="You can track up to 20 habits.";return;}
    if(habits.some(h=>h.name.toLowerCase()===name.toLowerCase())){$("#habitStatus").textContent="That habit is already on your list.";return;}
    habits.push({id:"h"+Date.now().toString(36),name,logs:[]});input.value="";save();render();input.focus();
  });
  $("#habitReset").addEventListener("click",()=>{
    if(!window.confirm("Reset all habits and their history on this device?"))return;
    habits=defaults();save();render();$("#habitStatus").textContent="Habit tracker reset.";
  });
  render();
})();