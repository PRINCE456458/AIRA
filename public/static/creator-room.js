(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const root = $("creatorRoom");
  if (!root) return;
  const STORE = "aira_creator_room_v1";
  const stage = $("roomStage"), avatar = $("roomAvatar");
  const safe = (v, allowed, fallback) => allowed.includes(v) ? v : fallback;
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem(STORE) || "{}") || {}; } catch (_) {}
  const rooms = {nebula:"NEBULA STATION",cyber:"CYBER CITY",zen:"ZEN LAB"};
  const apply = () => {
    prefs.room = safe(prefs.room,["nebula","cyber","zen"],"nebula");
    prefs.light = safe(prefs.light,["violet","cyan","gold"],"violet");
    prefs.avatar = safe(prefs.avatar,["orb","prism","pulse"],"orb");
    stage.dataset.theme = prefs.room; stage.dataset.light = prefs.light; avatar.dataset.avatar = prefs.avatar;
    $("roomSceneName").textContent = rooms[prefs.room];
    root.querySelectorAll("[data-room]").forEach(b=>{const on=b.dataset.room===prefs.room;b.classList.toggle("is-active",on);b.setAttribute("aria-pressed",String(on));});
    root.querySelectorAll("[data-light]").forEach(b=>{const on=b.dataset.light===prefs.light;b.classList.toggle("is-active",on);b.setAttribute("aria-pressed",String(on));});
    root.querySelectorAll("button[data-avatar]").forEach(b=>{const on=b.dataset.avatar===prefs.avatar;b.classList.toggle("is-active",on);b.setAttribute("aria-pressed",String(on));});
    try { localStorage.setItem(STORE,JSON.stringify(prefs)); } catch (_) {}
    $("roomStatus").textContent = "Room saved on this device · " + rooms[prefs.room].toLowerCase();
  };
  root.querySelectorAll("[data-room]").forEach(b=>b.addEventListener("click",()=>{prefs.room=b.dataset.room;apply();}));
  root.querySelectorAll("[data-light]").forEach(b=>b.addEventListener("click",()=>{prefs.light=b.dataset.light;apply();}));
  root.querySelectorAll("button[data-avatar]").forEach(b=>b.addEventListener("click",()=>{prefs.avatar=b.dataset.avatar;apply();}));
  function syncProfile(){
    let xp=0;
    try { const arena=JSON.parse(localStorage.getItem("aira_neural_arena_v1")||"{}");xp=Math.max(0,Number(arena.xp)||0); } catch(_){}
    const level=Math.floor(xp/100)+1, rank=level>=10?"MASTERMIND":level>=6?"STRATEGIST":level>=3?"THINKER":"ROOKIE";
    $("roomRank").textContent=rank; $("roomXp").textContent="LEVEL "+level+" · "+xp+" XP";
    $("roomAchievementText").textContent= xp>=500?"500+ XP · Elite thinker":xp>=200?"200+ XP · Rising strategist":xp>=50?"Your first milestones unlocked":"Your journey starts here";
  }
  apply(); syncProfile();
  window.addEventListener("storage",e=>{if(e.key==="aira_neural_arena_v1")syncProfile();});
})();