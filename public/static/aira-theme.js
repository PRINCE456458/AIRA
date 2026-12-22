(() => {
  "use strict";
  const root = document.documentElement;
  const key = "aira_theme_preference_v1";
  const button = document.getElementById("themeToggle");
  const meta = document.querySelector('meta[name="theme-color"]');
  function applyTheme(theme) {
    const selected = theme === "soft" ? "soft" : "light";
    root.dataset.theme = selected;
    if (meta) meta.setAttribute("content", "#F7F2E8");
    if (button) {
      const next = selected === "soft" ? "light" : "soft";
      button.textContent = selected === "soft" ? "◐" : "◑";
      button.setAttribute("aria-label", "Switch to " + (next === "soft" ? "soft cream" : "classic cream") + " theme");
      button.setAttribute("title", "Switch to " + (next === "soft" ? "soft cream" : "classic cream") + " theme");
      button.setAttribute("aria-pressed", String(selected === "soft"));
    }
  }
  let saved = "light";
  try { const value = localStorage.getItem(key); if (value === "soft" || value === "light") saved = value; } catch (error) {}
  applyTheme(saved);
  if (button) button.addEventListener("click", () => {
    const next = root.dataset.theme === "soft" ? "light" : "soft";
    applyTheme(next);
    try { localStorage.setItem(key, next); } catch (error) {}
  });
})();