(() => {
  "use strict";
  const root = document.getElementById("focusStudio");
  if (!root) return;
  const $ = (id) => document.getElementById(id);
  const time = $("focusTime"), phase = $("focusPhase"), start = $("focusStart");
  const progress = $("focusProgress"), hint = $("focusHint");
  const presets = Array.from(root.querySelectorAll("[data-minutes]"));
  const todayKey = () => "aira-focus-" + new Date().toISOString().slice(0,10);
  let minutes = 25, remaining = 25 * 60, timer = null, startedAt = 0, elapsedBeforePause = 0;
  let sessions = 0;
  try { sessions = Number(localStorage.getItem(todayKey()) || 0); } catch (_) {}
  function paint() {
    time.textContent = String(Math.floor(remaining / 60)).padStart(2,"0") + ":" + String(remaining % 60).padStart(2,"0");
    window.AiraProgress(progress, ((minutes * 60 - remaining) / (minutes * 60) * 100));
    $("focusSessions").textContent = sessions + (sessions === 1 ? " SESSION TODAY" : " SESSIONS TODAY");
  }
  function stop() { if (timer) clearInterval(timer); timer = null; }
  function reset() { stop(); remaining = minutes * 60; elapsedBeforePause = 0; startedAt = 0; start.textContent = "Start focus"; phase.textContent = "FOCUS SPRINT"; paint(); }
  function complete() {
    stop(); remaining = 0; paint(); sessions += 1;
    try { localStorage.setItem(todayKey(), String(sessions)); } catch (_) {}
    start.textContent = "Start next sprint"; phase.textContent = "SPRINT COMPLETE";
    const task = $("focusIntention").value.trim();
    hint.textContent = "Nice work. Take a short break, then choose your next task." + (task ? " Finished: " + task : "");
    if ("Notification" in window && Notification.permission === "granted") new Notification("AIRA Focus", { body: "Your focus sprint is complete. Take a short break." });
  }
  function tick() {
    const elapsed = Math.floor((Date.now() - startedAt) / 1000) + elapsedBeforePause;
    remaining = Math.max(0, minutes * 60 - elapsed);
    paint();
    if (remaining <= 0) complete();
  }
  start.addEventListener("click", () => {
    if (timer) { elapsedBeforePause += Math.floor((Date.now() - startedAt) / 1000); stop(); start.textContent = "Resume focus"; return; }
    if (remaining <= 0) reset();
    startedAt = Date.now(); start.textContent = "Pause"; phase.textContent = "STAY FOCUSED";
    timer = setInterval(tick, 250);
  });
  $("focusReset").addEventListener("click", reset);
  presets.forEach((button) => button.addEventListener("click", () => {
    if (timer) return;
    minutes = Number(button.dataset.minutes) === 50 ? 50 : 25;
    presets.forEach((item) => { const selected = item === button; item.classList.toggle("is-selected", selected); item.setAttribute("aria-pressed", selected ? "true" : "false"); });
    reset();
  }));
  document.addEventListener("visibilitychange", () => { if (!document.hidden && timer) tick(); });
  paint();
})();