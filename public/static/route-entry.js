(() => {
  "use strict";
  const pathToView = {
    chat:"chat", "knowledge-hub":"knowledge-hub", create:"create", writing:"write", write:"write", image:"image", research:"research",
    pdf:"docs", docs:"docs", projects:"projects", life:"life", agents:"agents",
    builder:"builder", repair:"repair", voice:"voice", files:"files", planner:"planner",
    "study-planner":"planner", tasks:"tasks", reminders:"reminders", expenses:"expenses",
    library:"library", memory:"memory", toolbox:"toolbox", vision:"vision", activity:"activity",
    hologram:"hologram", guardian:"guardian", settings:"settings", backup:"backup", cloudsync:"cloudsync", calendar:"calendar", opportunities:"opportunities", pro:"pro", help:"help"
  };
  const parts = location.pathname.split("/").filter(Boolean);
  const view = pathToView[parts[0]];
  if (!view) return;
  if (!location.hash) {
    const suffix = view === "projects" && parts[1] ? "/" + parts[1] : "";
    location.replace("#/" + view + suffix);
  }
  document.addEventListener("click", (event) => {
    const link = event.target.closest('a[href^="#/"]');
    if (!link) return;
    const bits = link.getAttribute("href").slice(2).split("/");
    const target = bits[0];
    if (!pathToView[target]) return;
    event.preventDefault();
    // Knowledge and Create are client-side dashboard views, not Flask page routes.
    // Keep them on the hash router instead of navigating to a server URL (404).
    if (target === "knowledge-hub" || target === "create" || target === "activity") {
      location.hash = "#/" + target;
      return;
    }
    const slug = target === "write" ? "writing" : target === "docs" ? "pdf" : target;
    location.assign("/" + slug + (bits[1] ? "/" + bits[1] : ""));
  });
})();