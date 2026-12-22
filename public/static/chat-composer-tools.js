(() => {
  "use strict";
  const menu = document.getElementById("chatToolsMenu");
  if (!menu) return;
  const byId = id => document.getElementById(id);
  const photo = byId("toolPhoto"), file = byId("toolFile"), web = byId("toolWeb");
  const think = byId("thinkHarder"), status = byId("thinkStatus");
  const available = el => el && !el.hidden && !el.disabled;
  function sync() {
    photo.disabled = !available(byId("attachBtn"));
    file.disabled = !available(byId("docAttachBtn"));
    file.title = file.disabled ? "Log in to attach documents" : "Attach a document";
    web.disabled = !available(byId("searchWrap"));
    web.setAttribute("aria-pressed", String(!!byId("searchOn")?.checked));
    web.textContent = byId("searchOn")?.checked ? "◎ Web search on" : "◎ Web search";
  }
  photo.addEventListener("click", () => { menu.open = false; byId("attachBtn").click(); });
  file.addEventListener("click", () => { menu.open = false; byId("docAttachBtn").click(); });
  web.addEventListener("click", () => { const s = byId("searchOn"); if (s) { s.checked = !s.checked; s.dispatchEvent(new Event("change", {bubbles:true})); } sync(); menu.open = false; });
  menu.addEventListener("toggle", sync);
  think.addEventListener("click", () => {
    const on = think.getAttribute("aria-pressed") !== "true";
    think.setAttribute("aria-pressed", String(on));
    status.hidden = !on;
  });
  document.addEventListener("click", e => { if (!menu.contains(e.target)) menu.open = false; });
  sync();
})();
