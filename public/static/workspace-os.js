(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const root = $("#workspaceOS");
  if (!root) return;
  const status = $("#workspaceOSStatus");
  let loading = false;
  const today = () => {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  };
  async function get(path) {
    const response = await fetch(path, { credentials: "same-origin", headers: { Accept: "application/json" } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Could not load " + path);
    return data;
  }
  function set(id, value) { const node = $("#" + id); if (node) node.textContent = String(value); }
  function action(title, detail, href, tag) {
    const a = document.createElement("a");
    a.className = "workspace-action";
    a.href = href;
    const copy = document.createElement("span");
    copy.className = "workspace-action-copy";
    const b = document.createElement("b"); b.textContent = title;
    const small = document.createElement("small"); small.textContent = detail;
    copy.append(b, small);
    const badge = document.createElement("span"); badge.className = "workspace-action-tag"; badge.textContent = tag;
    a.append(copy, badge);
    return a;
  }
  function guest() {
    set("osProjects", "—"); set("osTasks", "—"); set("osOverdue", "—"); set("osPlans", "—");
    set("osProjectsNote", "Sign in to sync projects"); set("osTasksNote", "Your personal task list"); set("osOverdueNote", "Stay on top of deadlines"); set("osPlansNote", "Your learning goals");
    const box = $("#osNextActions"); box.replaceChildren();
    const p = document.createElement("p"); p.className = "workspace-empty"; p.textContent = "Log in to see your projects, tasks and study plans together. Your existing tools remain available.";
    const a = document.createElement("a"); a.href = "#/projects"; a.className = "workspace-action"; a.textContent = "Explore your workspace ↗";
    box.append(p, a);
    status.textContent = "Workspace sync becomes available after login.";
  }
  async function load() {
    if (loading) return;
    const user = window.AiraApp && window.AiraApp.state && window.AiraApp.state.user;
    if (!user) { guest(); return; }
    loading = true;
    const refresh = $("#workspaceRefresh"); if (refresh) refresh.disabled = true;
    status.textContent = "Syncing workspace data…";
    try {
      const [projectData, taskData] = await Promise.all([get("/api/projects"), get("/api/tasks")]);
      const projects = Array.isArray(projectData.projects) ? projectData.projects : [];
      const tasks = Array.isArray(taskData.tasks) ? taskData.tasks : [];
      const openTasks = tasks.filter((t) => t.kind === "task" && !t.done);
      const overdue = openTasks.filter((t) => t.due && t.due.slice(0, 10) < today());
      const plans = new Set(tasks.filter((t) => t.tag).map((t) => t.tag));
      set("osProjects", projects.length);
      set("osTasks", openTasks.length);
      set("osOverdue", overdue.length);
      set("osPlans", plans.size);
      set("osProjectsNote", projects.length ? projects.reduce((n, p) => n + (Number(p.chats) || 0), 0) + " chats across your projects" : "Create your first focused space");
      set("osTasksNote", openTasks.filter((t) => t.due && t.due.slice(0, 10) === today()).length + " due today");
      set("osOverdueNote", overdue.length ? "Review these when you can" : "Nothing past due");
      set("osPlansNote", plans.size ? "Study plans connected to tasks" : "No study plan created yet");
      const box = $("#osNextActions"); box.replaceChildren();
      const upcoming = openTasks.slice().sort((a, b) => {
        const ad = a.due || "9999-12-31", bd = b.due || "9999-12-31";
        return ad.localeCompare(bd);
      }).slice(0, 4);
      if (upcoming.length) {
        upcoming.forEach((t) => {
          const due = t.due ? (t.due.slice(0, 10) < today() ? "Overdue · " : "Due · ") + t.due.replace("T", " ").slice(0, 16) : "No due date";
          box.appendChild(action(t.title || "Untitled task", due, "#/tasks", t.priority === 2 ? "HIGH" : "TASK"));
        });
      } else {
        const p = document.createElement("p"); p.className = "workspace-empty"; p.textContent = "No open tasks. Create one to give your next idea a clear action.";
        box.appendChild(p);
      }
      status.textContent = "Synced just now · Data from your existing AIRA Projects and Tasks.";
    } catch (error) {
      status.textContent = "Workspace data could not be synced. Open Projects or Tasks to check your connection.";
      console.warn("[AIRA Workspace]", error);
    } finally {
      loading = false;
      if (refresh) refresh.disabled = false;
    }
  }
  $("#workspaceRefresh").addEventListener("click", load);
  document.addEventListener("aira:update", load);
  load();
})();