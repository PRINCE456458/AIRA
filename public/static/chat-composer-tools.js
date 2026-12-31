(() => {
  "use strict";
  const menu = document.getElementById("chatToolsMenu");
  if (!menu) return;
  const byId = id => document.getElementById(id);
  const photo = byId("toolPhoto"), file = byId("toolFile");
  for (const id of ["reasoningMode","answerSize"]) {
    const control = byId(id);
    const key = "aira.preference." + id;
    try {
      const stored = localStorage.getItem(key);
      if (stored!=="cross" && [...control.options].some(option => option.value === stored)) control.value = stored;
    } catch {}
    control.addEventListener("change", () => {
      try { if(control.value!=="cross")localStorage.setItem(key, control.value); } catch {}
      menu.open = false;
    });
  }
  const reasoning = byId("reasoningMode"), deeper = byId("thinkDeeper");
  if (reasoning && deeper) {
    const preset=byId("chatThinkingPreset");
    function syncDeeper(){deeper.setAttribute("aria-pressed",String(reasoning.value==="deep"));if(preset)preset.value=reasoning.value;}
    preset?.addEventListener("change",()=>{reasoning.value=preset.value;reasoning.dispatchEvent(new Event("change"));});
    deeper.addEventListener("click",()=>{reasoning.value=reasoning.value==="deep"?"auto":"deep";reasoning.dispatchEvent(new Event("change"));syncDeeper();});
    reasoning.addEventListener("change",syncDeeper);syncDeeper();
  }
  const available = el => el && !el.hidden && !el.disabled;
  function sync() {
    photo.disabled = !available(byId("attachBtn"));
    file.disabled = !available(byId("docAttachBtn"));
    file.title = file.disabled ? "Log in to attach documents" : "Attach a document";
  }
  photo.addEventListener("click", () => { menu.open = false; byId("attachBtn").click(); });
  file.addEventListener("click", () => { menu.open = false; byId("docAttachBtn").click(); });
  menu.addEventListener("toggle", sync);
  document.addEventListener("click", e => { if (!menu.contains(e.target)) menu.open = false; });
  sync();
})();
