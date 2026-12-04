(() => {
  "use strict";
  const $=id=>document.getElementById(id),root=$("learningAnalytics");if(!root)return;
  const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key)||JSON.stringify(fallback));}catch(_){return fallback;}};
  const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  const focusKey=d=>"aira-focus-"+d.toISOString().slice(0,10);
  function collect(){
    const neural=read("aira_neural_arena_v1",{}),xp=Math.max(0,Number(neural.xp)||0),streak=Math.max(0,Number(neural.streak)||0);
    const habits=read("aira_habit_tracker_v1",[]),habitList=Array.isArray(habits)?habits:[];
    const checkins=habitList.reduce((sum,h)=>sum+(Array.isArray(h.logs)?h.logs.length:0),0);
    const today=new Date(),days=[];
    for(let n=6;n>=0;n--){const d=new Date(today);d.setDate(d.getDate()-n);const key=focusKey(d);let count=0;try{count=Math.max(0,Number(localStorage.getItem(key))||0);}catch(_){}days.push({date:d,count});}
    const focusTotal=days.reduce((s,d)=>s+d.count,0),max=Math.max(1,...days.map(d=>d.count));
    const recentHabitSlots=habitList.length*7;
    const recentHabitDone=habitList.reduce((sum,h)=>sum+(Array.isArray(h.logs)?h.logs.filter(day=>{const d=new Date(day+"T12:00:00");const age=Math.floor((new Date(dateKey(today)+"T12:00:00")-d)/86400000);return age>=0&&age<7;}).length:0),0);
    const habitRate=recentHabitSlots?Math.min(100,Math.round(recentHabitDone/recentHabitSlots*100)):0;
    return {xp,streak,checkins,days,focusTotal,habitRate,recentHabitDone,recentHabitSlots,habitCount:habitList.length};
  }
  function render(){
    const d=collect();
    $("analyticsXp").textContent=d.xp.toLocaleString();$("analyticsFocus").textContent=d.focusTotal.toLocaleString();$("analyticsHabits").textContent=d.checkins.toLocaleString();$("analyticsStreak").textContent=d.streak+" day"+(d.streak===1?"":"s");
    $("analyticsFocusTotal").textContent=d.focusTotal+" SESSION"+(d.focusTotal===1?"":"S");
    const bars=$("analyticsFocusBars");bars.replaceChildren();const max=Math.max(1,...d.days.map(x=>x.count));d.days.forEach(x=>{const day=document.createElement("div");day.className="analytics-day";day.title=dateKey(x.date)+": "+x.count+" sessions";const count=document.createElement("b");count.textContent=x.count;const fill=document.createElement("i");fill.dataset.level=String(Math.max(1,Math.min(19,Math.round(x.count/max*19))));const label=document.createElement("small");label.textContent=x.date.toLocaleDateString(undefined,{weekday:"short"}).slice(0,2);day.append(count,fill,label);bars.append(day);});
    $("analyticsHabitRate").textContent=d.habitRate+"%";window.AiraProgress($("analyticsHabitMeter"),d.habitRate);
    $("analyticsHabitNote").textContent=d.habitCount?d.recentHabitDone+" check-ins across "+d.habitCount+" tracked habit"+(d.habitCount===1?"":"s")+" in the last 7 days.":"Add a habit in Habit Tracker to see your routine activity.";
    let insight="Your progress is built one small step at a time.";
    if(d.focusTotal>=5)insight="Strong focus rhythm: "+d.focusTotal+" completed sessions in the last seven days.";
    else if(d.habitRate>=70)insight="Your habit check-ins are consistent this week. Keep the routine realistic.";
    else if(d.xp>=100)insight="You've crossed "+d.xp+" Neural XP. Try pairing learning challenges with focused practice.";
    else if(d.focusTotal===0&&d.checkins===0)insight="Start with one short focus sprint or one habit check-in. Your dashboard will grow with you.";
    $("analyticsInsight").textContent=insight;
    $("analyticsStatus").textContent="Updated "+new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})+" · Read-only local summary.";
    return d;
  }
  $("analyticsRefresh").addEventListener("click",render);
  $("analyticsExport").addEventListener("click",()=>{
    const d=render(),report={generatedAt:new Date().toISOString(),source:"AIRA local browser activity",note:"Read-only summary; missing local activity is shown as zero.",neuralXP:d.xp,neuralStreakDays:d.streak,focusSessionsLast7Days:d.focusTotal,focusByDay:d.days.map(x=>({date:dateKey(x.date),sessions:x.count})),habitCheckinsAllTime:d.checkins,habitCheckinsLast7Days:d.recentHabitDone,trackedHabits:d.habitCount,habitCompletionRateLast7Days:d.habitRate};
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="aira-learning-progress.json";a.click();URL.revokeObjectURL(url);
    $("analyticsStatus").textContent="Progress report exported.";
  });
  window.addEventListener("storage",e=>{if(["aira_neural_arena_v1","aira_habit_tracker_v1"].includes(e.key)||String(e.key||"").startsWith("aira-focus-"))render();});
  render();
})();