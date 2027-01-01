(() => {
  "use strict";
  const root = document.documentElement;
  const cosmic = root.dataset.airaCosmic==="1";
  const cinematic = root.dataset.airaCinematic==="1";
  const key = cinematic ? "aira_cinematic_theme_preference_v1" : cosmic ? "aira_cosmic_theme_preference_v1" : "aira_theme_preference_v2";
  const button = document.getElementById("themeToggle");
  const meta = document.querySelector('meta[name="theme-color"]');

  function applyTheme(theme) {
    const selected = theme === "dark" ? "dark" : "light";
    root.dataset.theme = selected;
    if (meta) meta.setAttribute("content", selected === "dark" ? (cosmic?"#05070e":"#171916") : (cinematic?"#ffffff":"#F7F4EE"));
    if (button) {
      const next = selected === "dark" ? "light" : "dark";
      button.textContent = selected === "dark" ? "☼" : "☾";
      button.setAttribute("aria-label", "Switch to " + next + " theme");
      button.setAttribute("title", "Switch to " + next + " theme");
      button.setAttribute("aria-pressed", String(selected === "dark"));
    }
  }

  let saved = cinematic ? "light" : cosmic ? "dark" : "light";
  try {
    const value = localStorage.getItem(key);
    if (value === "dark" || value === "light") saved = value;
  } catch (error) {
    /* Storage can be unavailable in private browsing; keep the cream default. */
  }
  applyTheme(saved);

  if (button) {
    button.addEventListener("click", () => {
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      applyTheme(next);
      try { localStorage.setItem(key, next); } catch (error) { /* Theme still changes for this page. */ }
    });
  }
})();