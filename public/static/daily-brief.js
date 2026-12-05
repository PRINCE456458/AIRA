(() => {
  "use strict";
  const root = document.getElementById("dailyBrief");
  if (!root || root.dataset.ready) return;
  root.dataset.ready = "1";
  const $ = (selector) => root.querySelector(selector);
  const tasks = Array.from(root.querySelectorAll(".daily-task"));
  const checks = Array.from(root.querySelectorAll(".daily-done"));
  const reflection = $("#dailyReflection");
  const status = $("#dailyBriefStatus");
  const dateKey = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
  };
  const key = () => "aira_daily_brief_v1_" + dateKey();
  const updateProgress = () => {
    const done = checks.filter((box, i) => box.checked && tasks[i].value.trim()).length;
    const total = tasks.filter((input) => input.value.trim()).length;
    const percent = total ? Math.round(done / total * 100) : 0;
    $("#dailyProgressLabel").textContent = done + " of " + total + " completed";
    $("#dailyProgressPercent").textContent = percent + "%";
    window.AiraProgress($("#dailyProgressBar"), percent);
    checks.forEach((box, i) => box.closest(".daily-priority").classList.toggle("is-done", box.checked));
  };
  const save = () => {
    try {
      const data = { tasks: tasks.map((input, i) => ({ text: input.value, done: checks[i].checked })), reflection: reflection.value };
      localStorage.setItem(key(), JSON.stringify(data));
      status.textContent = "Saved on this device · " + new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});
    } catch (_) { status.textContent = "Browser storage is unavailable. Your entries may not persist."; }
    updateProgress();
  };
  const load = () => {
    $("#dailyBriefDate").textContent = new Date().toLocaleDateString(undefined, {weekday:"short",month:"short",day:"numeric"}).toUpperCase();
    try {
      const data = JSON.parse(localStorage.getItem(key()) || "null");
      if (data && Array.isArray(data.tasks)) data.tasks.slice(0,3).forEach((item,i) => {
        if (!tasks[i]) return;
        tasks[i].value = typeof item.text === "string" ? item.text : "";
        checks[i].checked = !!item.done;
      });
      reflection.value = data && typeof data.reflection === "string" ? data.reflection : "";
    } catch (_) { status.textContent = "Could not load this day's saved brief."; }
    updateProgress();
  };
  tasks.forEach((input) => input.addEventListener("input", save));
  checks.forEach((input) => input.addEventListener("change", save));
  reflection.addEventListener("input", save);
  $("#dailyBriefReset").addEventListener("click", () => {
    if (!window.confirm("Clear today's priorities and reflection?")) return;
    tasks.forEach((input) => input.value = "");
    checks.forEach((input) => input.checked = false);
    reflection.value = "";
    try { localStorage.removeItem(key()); } catch (_) {}
    status.textContent = "Today's brief has been cleared.";
    updateProgress();
  });
  $("#dailyBriefExport").addEventListener("click", () => {
    const lines = ["AIRA DAILY BRIEF · " + dateKey(), "", "PRIORITIES", ...tasks.map((input,i) => (checks[i].checked ? "[x] " : "[ ] ") + (input.value.trim() || "(empty)")), "", "REFLECTION", reflection.value.trim() || "(none)"];
    const blob = new Blob([lines.join("\n")], {type:"text/plain;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = "aira-daily-brief-" + dateKey() + ".txt";
    document.body.appendChild(link); link.click(); link.remove();
    URL.revokeObjectURL(url);
    status.textContent = "Your brief export is ready.";
  });
  load();
})();