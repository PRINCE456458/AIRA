(() => {
  "use strict";

  const api = async (path, method, body) => {
    try {
      const response = await fetch(path, {
        method: method || "GET",
        headers: body ? { "Content-Type": "application/json" } : {},
        body: body ? JSON.stringify(body) : undefined,
        credentials: "same-origin",
      });
      const data = await response.json().catch(() => ({}));
      return { ok: response.ok, status: response.status, data };
    } catch (_error) {
      return { ok: false, status: 0, data: { error: "Could not reach AIRA. Check your connection and retry." } };
    }
  };

  const el = (tag, className, value) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  };

  const pill = (value, className) => el("span", "ca-pill " + (className || ""), value);
  const note = (value) => el("p", "ca-note", value);

  function button(label, className, handler) {
    const node = el("button", className || "ghost", label);
    node.type = "button";
    node.addEventListener("click", handler);
    return node;
  }

  function toast(message, bad) {
    if (window.AiraKit && typeof window.AiraKit.toast === "function") window.AiraKit.toast(message, !!bad);
  }

  function renderPermissions(value) {
    const wrap = el("div", "ca-permissions");
    [["Code", value.contents], ["Pull requests", value.pull_requests], ["Actions", value.actions]].forEach(([name, access]) => {
      const row = el("span", "ca-permission");
      row.append(el("b", "", name), el("small", "", String(access || "none")));
      wrap.appendChild(row);
    });
    return wrap;
  }

  function renderRepositories(root, repositories) {
    const list = root.querySelector("[data-repositories]");
    list.replaceChildren();
    const count = root.querySelector("[data-repo-count]");
    count.textContent = repositories.length + (repositories.length === 1 ? " repository" : " repositories") + " accessible";
    if (!repositories.length) {
      list.appendChild(note("No repositories are available to this GitHub App installation. Update the installation to grant access to a repository."));
      return;
    }
    repositories.forEach((repo) => {
      const card = el("article", "ca-repo");
      const main = el("div", "ca-repo-main");
      const name = el("a", "ca-repo-name", repo.full_name);
      if (/^https:\/\//.test(repo.html_url || "")) {
        name.href = repo.html_url;
        name.target = "_blank";
        name.rel = "noopener noreferrer";
      }
      const desc = el("p", "ca-repo-description", repo.description || "No description");
      const meta = el("div", "ca-repo-meta");
      meta.append(
        pill(repo.private ? "Private" : "Public", repo.private ? "ca-private" : ""),
        pill("Default: " + (repo.default_branch || "main"))
      );
      main.append(name, desc, meta);
      card.append(main, renderPermissions(repo.permissions || {}));
      list.appendChild(card);
    });
  }

  function renderShell(section) {
    section.classList.add("codeagent-view");
    section.innerHTML = [
      '<div class="ca-header">',
      '  <div><span class="ca-eyebrow">DEVELOPMENT WORKSPACE</span><h2>Code Agent</h2>',
      '  <p>Connect a GitHub repository and prepare it for AIRA\'s cloud coding workflow.</p></div>',
      '  <span class="ca-mark">A / CODE</span>',
      '</div>',
      '<div class="ca-grid">',
      '  <section class="ca-card ca-primary-card" data-connection-card aria-live="polite"></section>',
      '  <section class="ca-card ca-runner-card"><span class="ca-eyebrow">EXECUTION ENGINE</span>',
      '    <h3>Isolated cloud runner</h3><p>Repository commands will run in a short-lived GitHub Actions environment, not inside AIRA\'s Vercel web request.</p>',
      '    <div class="ca-runner-state"><span class="ca-state-dot"></span><div><b>Not enabled yet</b><small>Phase 2 · runner and task orchestration</small></div></div>',
      '    <p class="ca-note">No code is being changed or executed from this page yet. The next phase will add task planning, file patches, test runs and pull requests with review before merge.</p>',
      '  </section>',
      '</div>',
      '<section class="ca-card ca-task-section"><div class="ca-repo-heading"><div><span class="ca-eyebrow">AI CODING WORKFLOW · PHASE 2</span><h3>Give AIRA a coding task</h3></div><span class="ca-pill">Review before changes</span></div>',
      '  <form data-task-form class="ca-task-form"><label class="ca-label" for="ca-repository">Repository</label><select id="ca-repository" name="repository" required disabled><option value="">Connect GitHub first</option></select>',
      '  <label class="ca-label" for="ca-task">What should AIRA change?</label><textarea id="ca-task" name="task" rows="4" minlength="15" maxlength="4000" placeholder="Example: Fix the chat response bug. Inspect the relevant backend and frontend code, preserve existing routes and features, and add appropriate error handling." required></textarea>',
      '  <button class="primary" type="submit" data-task-submit disabled>Plan coding task</button><p class="ca-note">AIRA reads a limited set of relevant text files and creates a proposed full-file patch. No source changes are made until you approve the proposal.</p></form>',
      '  <div class="ca-task-result" data-task-result aria-live="polite"></div><div class="ca-task-history" data-task-history></div>',
      '</section>',
      '<section class="ca-card ca-repo-section"><div class="ca-repo-heading"><div><span class="ca-eyebrow">CONNECTED SOURCE</span><h3>Your repositories</h3></div>',
      '  <div class="ca-repo-tools"><span data-repo-count class="ca-note">Not loaded</span><button type="button" class="ghost" data-refresh hidden>Refresh</button></div></div>',
      '  <div class="ca-repositories" data-repositories><p class="ca-note">Connect GitHub to list repositories you have granted access to.</p></div>',
      '</section>',
      '<p class="ca-footnote">Security: AIRA stores the GitHub App installation ID, not a permanent GitHub access token. Installation tokens are requested only when needed and are never sent to the browser.</p>'
    ].join("");
  }

  async function show(section) {
    if (!section.querySelector("[data-connection-card]")) renderShell(section);
    const card = section.querySelector("[data-connection-card]");
    const refresh = section.querySelector("[data-refresh]");
    const repoList = section.querySelector("[data-repositories]");
    card.replaceChildren(el("p", "ca-note", "Checking your AIRA account and GitHub connection…"));
    refresh.hidden = true;
    repoList.replaceChildren(note("Connect GitHub to list repositories."));

    const me = await api("/api/me");
    if (!me.ok || !me.data.email) {
      card.replaceChildren();
      card.append(pill("Sign-in required", "ca-warn"), el("h3", "", "Log in to AIRA"), note("A GitHub connection is private to your AIRA account. Log in first, then return here."));
      card.appendChild(button("Open login", "primary", () => document.querySelector("#accountBtn")?.click()));
      return;
    }

    const status = await api("/api/code-agent/status");
    if (!status.ok) {
      card.replaceChildren(pill("Service unavailable", "ca-warn"), el("h3", "", "Could not load Code Agent"), note(status.data.error || "Please retry."));
      card.appendChild(button("Retry", "primary", () => show(section)));
      return;
    }

    if (!status.data.configured) {
      card.replaceChildren();
      card.append(pill("Setup required", "ca-warn"), el("h3", "", "GitHub App is not configured"), note("AIRA needs its own GitHub App before users can connect repositories."));
      const steps = el("ol", "ca-setup-list");
      [
        "Create a GitHub App named AIRA Code Agent.",
        "Set its Setup URL to the callback address below.",
        "Grant repository permissions: Contents read/write, Pull requests read/write, Actions read/write, and Metadata read-only.",
        "Install the App only on the repositories you want AIRA to access.",
        "Add the App ID, App slug and private key as Vercel environment variables. Keep the private key secret."
      ].forEach((value) => steps.appendChild(el("li", "", value)));
      card.append(steps, el("label", "ca-label", "GitHub App Setup URL"));
      const callback = el("code", "ca-code", status.data.callbackUrl);
      card.appendChild(callback);
      card.appendChild(note("Required environment variables: GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_APP_PRIVATE_KEY, and the existing SESSION_SECRET. This feature remains disabled until those values are configured."));
      return;
    }

    if (!status.data.connected) {
      card.replaceChildren(pill("Ready to connect", "ca-good"), el("h3", "", "Connect your GitHub account"), note("AIRA will only see repositories explicitly granted to this GitHub App installation. You can remove access later from GitHub or disconnect here."));
      card.appendChild(button("Connect GitHub", "primary", () => { window.location.href = "/api/code-agent/github/connect"; }));
      return;
    }

    card.replaceChildren();
    card.append(pill("GitHub connected", "ca-good"), el("h3", "", status.data.account || "Connected account"));
    card.appendChild(note("AIRA can list the repositories granted to this installation. No source files are changed during this phase."));
    const actions = el("div", "ca-actions");
    actions.append(
      button("Refresh repositories", "primary", () => loadRepositories(section)),
      button("Disconnect", "ghost ca-danger", async () => {
        if (!window.confirm("Disconnect this GitHub installation from your AIRA account?")) return;
        const result = await api("/api/code-agent/github/disconnect", "POST", {});
        if (result.ok) { toast("GitHub disconnected."); await show(section); }
        else toast(result.data.error || "Could not disconnect GitHub.", true);
      })
    );
    card.appendChild(actions);
    refresh.hidden = false;
    refresh.onclick = () => loadRepositories(section);
    await loadRepositories(section);
    bindTaskForm(section);
  }

  async function loadRepositories(section) {
    const list = section.querySelector("[data-repositories]");
    const count = section.querySelector("[data-repo-count]");
    list.replaceChildren(note("Loading repositories from GitHub…"));
    count.textContent = "Loading…";
    const response = await api("/api/code-agent/repositories");
    if (!response.ok) {
      list.replaceChildren(note(response.data.error || "Could not load repositories."));
      count.textContent = "Unavailable";
      return;
    }
    renderRepositories(section, response.data.repositories || []);
    const selector = section.querySelector("#ca-repository");
    const submit = section.querySelector("[data-task-submit]");
    if (selector) {
      const previous = selector.value;
      selector.replaceChildren(new Option("Choose a repository", ""));
      (response.data.repositories || []).forEach((repo) => selector.add(new Option(repo.full_name, repo.full_name)));
      if ((response.data.repositories || []).some((repo) => repo.full_name === previous)) selector.value = previous;
      selector.disabled = !(response.data.repositories || []).length;
    }
    if (submit) submit.disabled = !(response.data.repositories || []).length;
    loadTaskHistory(section);
  }

  function showTask(section, task) {
    const box = section.querySelector("[data-task-result]");
    box.replaceChildren();
    const title = el("h3", "", task.summary || "Coding proposal");
    const meta = el("p", "ca-note", task.repository + " · " + task.status + " · " + task.branch);
    box.append(title, meta);
    if (Array.isArray(task.plan) && task.plan.length) {
      const list = el("ol", "ca-setup-list");
      task.plan.forEach((step) => list.appendChild(el("li", "", step)));
      box.appendChild(list);
    }
    const files = Array.isArray(task.files) ? task.files : [];
    files.forEach((file) => {
      const details = el("details", "ca-patch");
      const summary = el("summary", "", file.path + " — " + (file.reason || "Proposed change"));
      const pre = el("pre", "ca-patch-content", file.content || "");
      details.append(summary, pre);
      box.appendChild(details);
    });
    if (task.status === "awaiting_approval") {
      box.appendChild(note("Review every proposed file above. Approving creates a new branch and a draft pull request; it does not merge or deploy."));
      box.appendChild(button("Approve changes & create draft PR", "primary", async () => {
        if (!window.confirm("Apply these proposed files to a new GitHub branch and open a draft pull request?")) return;
        const approve = button("Applying changes…", "primary");
        approve.disabled = true;
        box.appendChild(approve);
        const result = await api("/api/code-agent/tasks/" + encodeURIComponent(task.id) + "/approve", "POST", {});
        approve.remove();
        if (result.ok) {
          box.appendChild(pill("Draft PR created", "ca-good"));
          const link = el("a", "ca-repo-name", "Open draft pull request");
          link.href = result.data.pullRequest;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          box.appendChild(link);
          toast("Changes applied to a new branch and draft PR created.");
          loadTaskHistory(section);
        } else {
          box.appendChild(note(result.data.error || "Could not apply the proposal."));
          toast(result.data.error || "Could not apply the proposal.", true);
        }
      }));
    }
  }

  async function loadTaskHistory(section) {
    const history = section.querySelector("[data-task-history]");
    if (!history) return;
    history.replaceChildren(note("Loading coding task history…"));
    const result = await api("/api/code-agent/tasks");
    if (!result.ok) { history.replaceChildren(note(result.data.error || "Could not load tasks.")); return; }
    history.replaceChildren();
    if (!(result.data.tasks || []).length) { history.appendChild(note("No coding tasks yet.")); return; }
    history.appendChild(el("h4", "", "Recent coding tasks"));
    result.data.tasks.forEach((task) => {
      const item = el("button", "ca-task-item", (task.status || "task") + " · " + task.repository + " · " + task.task);
      item.type = "button";
      item.addEventListener("click", async () => {
        const detail = await api("/api/code-agent/tasks/" + encodeURIComponent(task.id));
        if (detail.ok) showTask(section, detail.data.task);
        else toast(detail.data.error || "Could not load task.", true);
      });
      history.appendChild(item);
    });
  }

  function bindTaskForm(section) {
    const form = section.querySelector("[data-task-form]");
    if (!form || form.dataset.bound) return;
    form.dataset.bound = "1";
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const repository = form.elements.repository.value;
      const task = form.elements.task.value.trim();
      if (!repository || task.length < 15) { toast("Choose a repository and describe the task in at least 15 characters.", true); return; }
      const submit = form.querySelector("[data-task-submit]");
      submit.disabled = true;
      submit.textContent = "AIRA is analysing the repository…";
      const result = await api("/api/code-agent/tasks", "POST", { repository, task });
      submit.disabled = false;
      submit.textContent = "Plan coding task";
      if (!result.ok) { toast(result.data.error || "Could not create coding task.", true); return; }
      showTask(section, result.data.task);
      loadTaskHistory(section);
      toast("Coding proposal is ready for review.");
    });
  }

  window.AiraViews = window.AiraViews || {};
  window.AiraViews.codeagent = {
    mount(section) { renderShell(section); bindTaskForm(section); },
    show,
  };

  const params = new URLSearchParams((location.hash.split("?")[1] || ""));
  const result = params.get("github");
  if (result) {
    const messages = {
      connected: "GitHub connected successfully.",
      "login-required": "Log in to AIRA, then connect GitHub again.",
      "state-error": "The GitHub connection expired or could not be verified. Please retry.",
      cancelled: "GitHub connection was cancelled.",
      "connect-error": "GitHub could not complete the installation. Check the App settings and permissions.",
    };
    toast(messages[result] || "GitHub connection finished.", result !== "connected");
    history.replaceState(null, "", location.pathname + location.search + "#/codeagent");
  }
})();