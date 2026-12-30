"use strict";
const $ = (q) => document.querySelector(q),
  view = $("#view"),
  actions = $("#actions"),
  dialog = $("dialog");
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const options = (items, value) =>
  items
    .map((x) => `<option ${x === value ? "selected" : ""}>${esc(x)}</option>`)
    .join("");
const input = (label, id, value = "", attr = "") =>
  `<label>${label}<input id="${id}" value="${esc(value)}" ${attr}></label>`;
const button = (id, label, cls = "primary") =>
  `<button id="${id}" class="${cls}">${label}</button>`;
const date = (t) => (t ? new Date(t * 1000).toISOString().slice(0, 10) : "—");
let me,
  profile,
  editor,
  admin,
  serial = 0,
  timer;
function notice(msg) {
  const out = $("output");
  (dialog.open ? dialog : document.body).append(out);
  out.textContent = msg;
  out.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (out.hidden = true), 4200);
}
window.addEventListener("unhandledrejection", (e) => {
  notice(e.reason.message);
  if (e.reason.api) e.preventDefault();
});
let authBlocked=false;
function showSessionGate(){
  if(authBlocked)return;
  authBlocked=true;
  if(dialog.open)dialog.close();
  actions.replaceChildren();
  $("nav").replaceChildren();
  const panel=document.createElement("article"),heading=document.createElement("h2"),message=document.createElement("p");
  heading.textContent="Sign in to open AIRA Business";
  message.textContent="Your AIRA session was not verified. Business stays private. In a temporary preview, sessions may not survive a new server instance.";
  const retry=document.createElement("button");retry.textContent="Retry session";retry.type="button";retry.onclick=()=>location.reload();
  const login=document.createElement("a");login.href="/login?next=/tracker";login.textContent="Sign in to AIRA";
  const back=document.createElement("a");back.href="/chat";back.textContent="Return to chat";
  const links=document.createElement("div");links.className="bar";links.append(login,retry,back);
  panel.append(heading,message,links);view.replaceChildren(panel);
  $("#account").textContent="Not signed in";$("#company").textContent="Business workspace";
}
async function api(path, method = "GET", body) {
  const r = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) showSessionGate();
  if (!r.ok)
    throw Object.assign(new Error(d.error || "Unable to complete request."), {
      api: true,
    });
  return d;
}
function popup(title, body, wide = false) {
  dialog.className = wide ? "wide" : "";
  $("#panel").innerHTML =
    `<div class="row"><h2>${esc(title)}</h2>${button("close", "Close", "")}</div>` +
    body;
  $("#close").onclick = () => dialog.close();
  if (!dialog.open) dialog.showModal();
}
function identity() {
  const name = me.name || me.email;
  $("#account").textContent = Array.from(name)[0].toUpperCase() + " · " + name;
  $("#company").textContent = profile?.company || "Personal workspace";
}
function onboarding() {
  popup(
    "Set up your workspace",
    `<p id="step"></p><progress max="3"></progress>
    <section>${input("Company name", "org", profile?.company, 'required maxlength="120"')}${input("Team size", "size", profile?.team_size, 'required type="number" min="1" max="1000000"')}</section>
    <section><label>Role template<select id="template">${options(["Project manager", "Designer", "Developer", "Writer", "Other"], profile?.template)}</select></label>
    <small>This preference does not change your account permissions.</small></section>
    <section>${input("Primary use case", "use", profile?.use_case, 'required maxlength="300"')}</section>
    <div class="bar">${button("back", "Back", "")}${button("next", "Continue")}</div>`,
  );
  let n = 0;
  const steps = [...dialog.querySelectorAll("section")];
  function show() {
    steps.forEach((el, i) => (el.hidden = i !== n));
    $("#step").textContent = "Step " + (n + 1) + " of 3";
    $("progress").value = n + 1;
    $("#back").disabled = !n;
    $("#next").textContent = n === 2 ? "Finish setup" : "Continue";
  }
  $("#back").onclick = () => {
    n--;
    show();
  };
  $("#next").onclick = async () => {
    for (const el of steps[n].querySelectorAll("input"))
      if (!el.reportValidity() || !el.value.trim()) {
        el.focus();
        return;
      }
    if (n < 2) {
      n++;
      show();
      return;
    }
    profile = (
      await api("onboarding", "PUT", {
        company: $("#org").value,
        team_size: +$("#size").value,
        template: $("#template").value,
        use_case: $("#use").value,
      })
    ).profile;
    identity();
    dialog.close();
    render();
  };
  show();
}
const pages = {
  Dashboard: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  Projects: "M2 5h8l2 3h10v12H2z",
  Team: "M9 4a4 4 0 1 0 .01 0 M2 21a7 7 0 0 1 14 0 M16 5q7 3 0 7 M17 15q5 1 5 6",
  Settings: "M2 7h6m5 0h9M2 17h10m5 0h5M8 4h5v6H8zM12 14h5v6h-5z",
  Reports: "M3 3v18h19M8 17v-6M13 17V4M18 17V8",
};
const fields = {
  name: "Project",
  status: "Status",
  owner: "Owner",
  created: "Created",
  due_date: "Due date",
  tasks: "Tasks",
  done: "Completed",
};
const values = (r) =>
  Object.keys(fields).map((k) =>
    k === "created" ? date(r[k]) : (r[k] ?? "—"),
  );
const statuses = ["Active", "On hold", "Completed", "Archived"];
function csv(rows) {
  const quote = (x) =>
    '"' +
    String(x)
      .replace(/^(\s*[=+\-@]|\t|\r)/, "'$1")
      .replaceAll('"', '""') +
    '"';
  const data = [Object.values(fields), ...rows.map(values)]
    .map((r) => r.map(quote).join(","))
    .join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\ufeff", data], { type: "text/csv;charset=utf-8" }),
  );
  link.download = "aira-projects.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
async function listing(page, params, id) {
  const d = await api("tracker?" + params);
  if (id !== serial) return;
  const dash = page === "Dashboard",
    report = page === "Reports";
  if (dash)
    $("#metrics").innerHTML = [
      "Projects",
      "Active projects",
      "Total tasks",
      "Completed tasks",
    ]
      .map(
        (s, i) =>
          `<article><small>${s}</small><strong>${[d.total, d.active, d.tasks, d.done][i]}</strong></article>`,
      )
      .join("");
  const rows = dash ? d.rows.slice(0, 5) : d.rows;
  $("#list").innerHTML =
    (rows.length
      ? `<div class="scroll"><table><thead><tr>${Object.values(fields)
          .map((x) => `<th>${x}</th>`)
          .join("")}</tr></thead>
  <tbody>${rows
    .map(
      (r) =>
        `<tr>${values(r)
          .map(
            (v, i) =>
              `<td data-label="${Object.values(fields)[i]}">${i === 0 ? `<button class="link" data-project="${esc(r.id)}">${esc(v)}</button>` : i === 1 ? `<span class="tag ${v === "Active" ? "active" : v === "On hold" ? "hold" : ""}">${esc(v)}</span>` : esc(v)}</td>`,
          )
          .join("")}</tr>`,
    )
    .join("")}</tbody></table></div>`
      : "<p>No projects to show.</p>") +
    (!dash && d.total > 12
      ? `<div class="bar">${button("prev", "Previous", "")} Page ${d.page} of ${Math.ceil(d.total / 12)} ${button("more", "Next", "")}</div>`
      : "");
  view
    .querySelectorAll("[data-project]")
    .forEach((b) => (b.onclick = () => project(b.dataset.project)));
  if ($("#prev")) {
    $("#prev").disabled = d.page <= 1;
    $("#more").disabled = d.page * 12 >= d.total;
    for (const [sel, dir] of [
      ["#prev", -1],
      ["#more", 1],
    ])
      $(sel).onclick = () => {
        params.set("page", d.page + dir);
        listing(page, params, ++serial);
      };
  }
  if (report)
    $("#export").onclick = async () =>
      csv((await api("tracker?" + filters() + "&all=1")).rows);
}
function filters() {
  return new URLSearchParams({
    status: $("#status")?.value || "",
    start: $("#start")?.value || "",
    end: $("#end")?.value || "",
  });
}
async function render() {
  if(authBlocked)return;
  const id = ++serial;
  const page =
    Object.keys(pages).find(
      (p) => p.toLowerCase() === location.hash.slice(1),
    ) || "Dashboard";
  if (dialog.open) dialog.close();
  document.title = page + " · AIRA";
  $("h1").textContent = page;
  $("nav").innerHTML = Object.entries(pages)
    .map(
      ([p, path]) =>
        `<a href="#${p.toLowerCase()}" ${p === page ? 'aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>${p}</a>`,
    )
    .join("");
  actions.replaceChildren();
  view.innerHTML = "Loading…";
  if (page === "Settings") return settings(id);
  if (page === "Team") return team(id);
  const dash = page === "Dashboard",
    report = page === "Reports";
  actions.innerHTML = report
    ? button("export", "Export")
    : editor
      ? button("new", "＋ New project")
      : '<span class="tag">Read only</span>';
  if ($("#new")) $("#new").onclick = () => projectForm();
  view.innerHTML =
    (dash ? '<div id="metrics" class="cards"></div>' : "") +
    `<article><div class="row"><h2>${dash ? "Recent projects" : report ? "Project activity" : "All projects"}</h2>${dash ? '<a href="#projects">View all →</a>' : ""}</div>
    ${dash ? "" : `<div class="bar"><label>Status<select id="status"><option value="">All statuses</option>${options(statuses)}</select></label>${report ? input("Created from (UTC)", "start", "", "type=date") + input("Through (UTC)", "end", "", "type=date") : ""}</div>`}
    <div id="list"></div></article>` +
    (dash
      ? `<article><h2>Publishing</h2><div class="bar"><a href="/posts">Public posts ↗</a> <a href="/chat">Open AIRA chat ↗</a>${editor ? button("posts", "Manage posts", "") + button("design", "Email templates", "") : ""}</div></article>`
      : "");
  if (dash && editor) {
    $("#posts").onclick = posts;
    $("#design").onclick = () => studio();
  }
  view
    .querySelectorAll("select,input")
    .forEach((el) => (el.onchange = () => listing(page, filters(), ++serial)));
  await listing(page, filters(), id);
}
function projectForm(p = {}) {
  popup(
    p.id ? "Edit project" : "New project",
    `<form id="projectForm">${input("Project name", "name", p.name, 'required maxlength="80"')}
    <label>Status<select id="state">${options(statuses, p.status)}</select></label>${input("Due date", "due", p.due_date, "type=date")}
    ${button("saveProject", p.id ? "Save changes" : "Create project")}</form>`,
  );
  $("#projectForm").onsubmit = async (e) => {
    e.preventDefault();
    const r = await api(
      "projects" + (p.id ? "/" + p.id : ""),
      p.id ? "PATCH" : "POST",
      {
        name: $("#name").value,
        status: $("#state").value,
        due_date: $("#due").value,
      },
    );
    await render();
    await project(p.id || r.project.id);
  };
}
async function project(id) {
  const endpoint = "team/projects/" + id;
  const { project: p, tasks, members } = await api(endpoint);
  const write = editor && ["owner", "editor"].includes(p.role);
  popup(
    p.name,
    `<div class="bar"><span class="tag">${esc(p.status)}</span>${write && p.role === "owner" ? button("edit", "Edit project", "") + button("delete", "Delete project", "danger") : ""}</div>
    <h2>Tasks</h2>${tasks.length ? "" : "<p>No tasks yet. Add the first step for your team.</p>"}
    ${write ? button("first", tasks.length ? "Add task" : "Create First Task") : ""}
    <form id="add" hidden>${input("Task title", "taskTitle", "", "required maxlength=120")}
    <label>Description<textarea id="description"></textarea></label>
    <label>Priority<select id="priority">${options(["Low", "Medium", "High"], "Medium")}</select></label>
    <label>Assign to<select id="assign"><option value="">Unassigned</option>${members.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join("")}</select></label>${button("createTask", "Create task")}</form>
    ${tasks
      .map(
        (
          t,
        ) => `<div class="row"><div><button class="link" data-task="${t.id}">${esc(t.title)}</button><small>${esc(t.priority)} · ${esc(t.assignee || "Unassigned")}</small></div>
    <select aria-label="Task status" data-state="${t.id}" ${write ? "" : "disabled"}>${options(["Backlog", "In progress", "Completed"], t.status)}</select></div>`,
      )
      .join("")}`,
  );
  if ($("#edit")) {
    $("#edit").onclick = () => projectForm(p);
    $("#delete").onclick = async () => {
      if (confirm("Delete this project, its tasks and comments?")) {
        await api("projects/" + id, "DELETE");
        render();
      }
    };
  }
  if (write) {
    $("#first").onclick = () => {
      $("#add").hidden = false;
      $("#taskTitle").focus();
    };
    $("#add").onsubmit = async (e) => {
      e.preventDefault();
      await api(endpoint + "/tasks", "POST", {
        title: $("#taskTitle").value,
        description: $("#description").value,
        priority: $("#priority").value,
        assigned_to: $("#assign").value,
      });
      await render();
      await project(id);
    };
    dialog.querySelectorAll("[data-state]").forEach(
      (el) =>
        (el.onchange = async () => {
          await api("team/tasks/" + el.dataset.state, "PATCH", {
            status: el.value,
          });
          await render();
          await project(id);
        }),
    );
  }
  dialog.querySelectorAll("[data-task]").forEach(
    (el) =>
      (el.onclick = () =>
        comments(
          tasks.find((t) => t.id === +el.dataset.task),
          write,
        )),
  );
}
async function comments(t, write) {
  const path = "team/tasks/" + t.id + "/comments",
    data = await api(path);
  popup(
    t.title,
    `<p>${esc(t.description)}</p><h2>Comments</h2>` +
      data.comments
        .map(
          (c) =>
            `<div class="row"><small>${esc(c.author)} · ${date(c.created)}</small><p>${esc(c.text)}</p></div>`,
        )
        .join("") +
      (write
        ? input("Comment", "comment") + button("send", "Add comment")
        : "") +
      button("return", "Back to tasks", "link"),
  );
  $("#return").onclick = () => project(t.project_id);
  if (write)
    $("#send").onclick = async () => {
      await api(path, "POST", { text: $("#comment").value });
      comments(t, write);
    };
}

async function team(id) {
  const { projects } = await api("team/projects");
  if (id !== serial) return;
  view.innerHTML =
    `<article><h2>Project members</h2>${projects.length ? `<label>Project<select id="pick">${projects.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></label><div id="people"></div>` : "No shared projects yet."}</article>` +
    (editor
      ? `<article>${input("Invitation code", "token")}${button("join", "Join project")}</article>`
      : "") +
    (admin
      ? `<article><h2>Account permissions</h2>${input("User ID", "uid", "", "type=number min=1")}<label>Workspace role<select id="role">${options(["viewer", "editor", "admin"])}</select></label>${button("grant", "Update role")}</article>`
      : "");
  if (admin)
    $("#grant").onclick = async () => {
      const role = $("#role").value,
        uid = +$("#uid").value;
      if (uid && confirm(`Give user ${uid} ${role} access?`)) {
        await api(`users/${uid}/role`, "PUT", { role });
        notice("Account role updated");
      }
    };
  if (editor)
    $("#join").onclick = async () => {
      await api("team/invites/accept", "POST", {
        token: $("#token").value.trim(),
      });
      render();
    };
  if (!projects.length) return;
  $("#pick").onchange = async () => {
    const pid = $("#pick").value,
      endpoint = "team/projects/" + pid;
    const { members, project, tasks } = await api(endpoint);
    if (id !== serial || $("#pick").value !== pid) return;
    $("#people").innerHTML =
      members
        .map(
          (m) =>
            `<div class="row"><b>${esc(m.name)} · #${m.id}</b><span>${esc(m.role)} · ${tasks.filter((t) => t.assigned_to === m.id).length} assigned</span></div>`,
        )
        .join("") +
      (editor && project.role === "owner"
        ? button("invite", "Create invitation code")
        : "");
    if ($("#invite"))
      $("#invite").onclick = async () => {
        const result = await api(endpoint + "/invite", "POST", {});
        popup(
          "Single-use invitation",
          input(
            "Share privately with an editor. Valid for 7 days.",
            "code",
            result.invite_token,
            "readonly",
          ),
        );
      };
  };
  $("#pick").onchange();
}
function money(i) {
  const fmt = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: i.currency,
  });
  return fmt.format(
    i.amount / (fmt.resolvedOptions().maximumFractionDigits === 0 ? 1 : 100),
  );
}
async function settings(id) {
  const sid = new URLSearchParams(location.search).get("session_id");
  let order;
  if (sid)
    try {
      order = await api("order/" + encodeURIComponent(sid));
    } catch (e) {
      notice(e.message);
    }
  const d = await api("billing");
  if (id !== serial) return;
  const plan = d.subscriptions.find((s) => s.id === order?.subscription);
  view.innerHTML =
    (order
      ? `<article><h2>${order.status === "paid" ? "Payment confirmed" : "Payment pending"}</h2>
    ${esc(plan?.plan_name)} ${esc(plan?.billing_cycle)} · ${money(order)}<p>Invoice ${esc(order.invoice || "pending")} · ${esc(order.subscription)}</p></article>`
      : "") +
    `<article><h2>Profile</h2><p>${esc(me.email)} · ${esc(me.role)} · User #${me.id}</p>
    ${input("Display name", "display", me.name, "maxlength=40")}<div class="bar">${button("saveName", "Save profile")}${button("setup", "Workspace setup", "")}${button("logout", "Log out", "")}</div></article>
    <article><h2>Subscriptions</h2>${
      d.subscriptions
        .map(
          (
            s,
          ) => `<div class="row"><b>${esc(s.plan_name)} · ${esc(s.billing_cycle)}</b><span>${esc(s.status)} · ${esc(s.payment_status)}</span></div>
    <p>Started ${date(s.start_date)} · Renewal ${date(s.renewal_date)}</p><h3>Invoice history</h3>
    ${s.invoices.map((i) => `<p>${date(i.created)} · ${esc(i.id)} · ${money(i)} · ${esc(i.status)}</p>`).join("") || "No invoices yet."}`,
        )
        .join("") || "<p>No subscriptions yet.</p>"
    }
    ${d.cycles.length ? `<div class="bar"><label>AIRA Pro<select id="cycle">${d.cycles.map(c => `<option value="${esc(c)}">${esc(d.plans[c])}</option>`).join("")}</select></label>${button("subscribe", "Subscribe")}</div>` : `<p>AIRA Pro · ${esc(d.plans.monthly)} or ${esc(d.plans.yearly)}</p><small>Checkout is currently unavailable.</small>`}</article>`;
  $("#setup").onclick = onboarding;
  $("#logout").onclick = async () => {
    await api("logout", "POST", {});
    location.replace("/login");
  };
  $("#saveName").onclick = async () => {
    const r = await api("settings", "PUT", { name: $("#display").value });
    me.name = r.settings.name;
    identity();
    notice("Profile saved");
  };
  if ($("#subscribe"))
    $("#subscribe").onclick = async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      try {
        location.assign(
          (await api("checkout", "POST", { cycle: $("#cycle").value })).url,
        );
      } catch (err) {
        b.disabled = false;
        throw err;
      }
    };
}
async function posts() {
  const { pages } = await api("pages");
  popup(
    "Publishing",
    button("draft", "New post") +
      pages
        .map(
          (p) =>
            `<div class="row"><button class="link" data-post="${p.id}">${esc(p.title)}</button><span class="tag">${esc(p.status)}</span></div>`,
        )
        .join(""),
  );
  $("#draft").onclick = () => post();
  dialog
    .querySelectorAll("[data-post]")
    .forEach((b) => (b.onclick = () => post(b.dataset.post)));
}
async function post(id) {
  const path = "pages" + (id ? "/" + id : "");
  const p = id ? (await api(path)).page : {},
    history = id ? (await api(path + "/history")).events : [];
  const pending = p.status === "pending review";
  popup(
    p.status || "New draft",
    input("Title", "title", p.title, pending ? "readonly" : "") +
      `<label>Post content<textarea id="body" ${pending ? "readonly" : ""}>${esc(p.body)}</textarea></label>` +
      (pending
        ? admin
          ? input("Review comments", "note") +
            button("approve", "Approve") +
            button("reject", "Reject", "danger")
          : "Awaiting admin review"
        : button("saveDraft", "Save draft") +
          (p.status !== "published"
            ? button("submit", "Submit for review", "")
            : "")) +
      `<h3>History · UTC</h3>${history.map((h) => `<p>${esc(h.created)} · #${h.actor} ${esc(h.action)} ${esc(h.comment)}</p>`).join("")}`,
  );
  for (const action of ["approve", "reject"])
    if ($("#" + action))
      $("#" + action).onclick = async () => {
        await api(path + "/review", "POST", {
          action,
          revision: p.revision,
          comment: $("#note").value,
        });
        posts();
      };
  async function save(send) {
    const result = await api(path, id ? "PATCH" : "POST", {
      title: $("#title").value,
      body: $("#body").value,
    });
    if (send) await api("pages/" + result.page.id + "/submit", "POST", {});
    posts();
  }
  if ($("#saveDraft")) $("#saveDraft").onclick = () => save(false);
  if ($("#submit")) $("#submit").onclick = () => save(true);
}
async function studio(selected) {
  const { templates } = await api("templates");
  const types = ["Header", "Text block", "Image", "Button", "Footer"];
  let blocks = JSON.parse(selected?.blocks || "[]"),
    drag;
  popup(
    "Email templates",
    `<div class="bar"><select id="library" aria-label="Saved templates"><option value="">New template</option>${templates.map((t) => `<option value="${t.id}" ${selected?.id === t.id ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select>
    ${input("Template name", "designName", selected?.name, "maxlength=100")}${button("store", "Save template")}${selected ? button("copy", "Save as new", "") : ""}</div>
    <div class="studio"><div><label><span><input type="checkbox" id="advanced"> Edit HTML directly</span></label>
    <textarea id="raw" aria-label="Email HTML">${esc(selected?.html)}</textarea>
    <section id="visual"><small>Click to add a section. Drag to reorder or use the arrows.</small><div class="bar">${types.map((t) => `<button data-new="${t}">+ ${t}</button>`).join("")}</div><div id="blocks"></div></section></div>
    <div><div class="bar">${button("desktop", "Desktop", "")}${button("mobile", "Mobile", "")}</div><iframe title="Email preview" sandbox="" referrerpolicy="no-referrer"></iframe></div></div>`,
    true,
  );
  $("#library").onchange = (e) =>
    studio(templates.find((t) => t.id === +e.target.value));
  const frame = $("iframe"),
    raw = $("#raw"),
    advanced = $("#advanced");
  $("#desktop").onclick = () => frame.classList.remove("mobile");
  $("#mobile").onclick = () => frame.classList.add("mobile");
  const safe = (s) => (/^https:\/\//i.test(s) ? esc(s) : "");
  const html = () =>
    advanced.checked
      ? raw.value
      : blocks
          .map((b) => {
            const text = esc(b.text).replaceAll("\n", "<br>");
            switch (b.type) {
              case "Header":
                return `<h1>${text}</h1>`;
              case "Image":
                return safe(b.url)
                  ? `<img width="100%" alt="${esc(b.text)}" src="${safe(b.url)}">`
                  : text;
              case "Button":
                return `<p><a href="${safe(b.url)}">${text}</a></p>`;
              case "Footer":
                return `<footer><small>${text}</small></footer>`;
              default:
                return `<p>${text}</p>`;
            }
          })
          .join("\n");
  function preview() {
    frame.srcdoc =
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">` +
      html();
  }
  function move(i, j) {
    if (Number.isInteger(i) && j >= 0 && j < blocks.length) {
      blocks.splice(j, 0, blocks.splice(i, 1)[0]);
      draw();
    }
  }
  function draw() {
    $("#visual").hidden = advanced.checked;
    raw.hidden = !advanced.checked;
    $("#blocks").innerHTML = blocks
      .map(
        (
          b,
          i,
        ) => `<div class="block" draggable="true"><div class="row"><b>⠿ ${esc(b.type)}</b><div>
      <button aria-label="Move up">↑</button><button aria-label="Move down">↓</button><button aria-label="Remove section">×</button></div></div>
      <textarea aria-label="${b.type === "Image" ? "Alt text" : "Section text"}">${esc(b.text)}</textarea>
      ${["Button", "Image"].includes(b.type) ? input("HTTPS URL", "url" + i, b.url) : ""}</div>`,
      )
      .join("");
    dialog.querySelectorAll(".block").forEach((el, i) => {
      el.ondragstart = (e) => {
        drag = i;
        e.dataTransfer.setData("text/plain", String(i));
      };
      el.ondragend = () => (drag = null);
      el.ondragover = (e) => e.preventDefault();
      el.ondrop = (e) => {
        e.preventDefault();
        move(drag, i);
      };
      const [up, down, remove] = el.querySelectorAll("button");
      up.onclick = () => move(i, i - 1);
      down.onclick = () => move(i, i + 1);
      remove.onclick = () => {
        blocks.splice(i, 1);
        draw();
      };
      el.querySelector("textarea").oninput = (e) => {
        blocks[i].text = e.target.value;
        preview();
      };
      if ($("#url" + i))
        $("#url" + i).oninput = (e) => {
          blocks[i].url = e.target.value;
          preview();
        };
    });
    preview();
  }
  dialog.querySelectorAll("[data-new]").forEach(
    (b) =>
      (b.onclick = () => {
        blocks.push({ type: b.dataset.new, text: "", url: "" });
        draw();
      }),
  );
  raw.oninput = preview;
  advanced.checked = !!selected && !selected.blocks;
  advanced.onchange = () => {
    if (advanced.checked) {
      advanced.checked = false;
      raw.value = html();
      advanced.checked = true;
    } else if (
      raw.value !== html() &&
      !confirm("Return to visual sections and discard HTML edits?")
    )
      advanced.checked = true;
    draw();
  };
  function save(id) {
    return async () => {
      const r = await api("templates", "POST", {
        id,
        name: $("#designName").value,
        html: html(),
        blocks: advanced.checked ? null : JSON.stringify(blocks),
      });
      await studio({
        id: r.id,
        name: $("#designName").value,
        html: html(),
        blocks: advanced.checked ? null : JSON.stringify(blocks),
      });
      notice("Template saved");
    };
  }
  $("#store").onclick = save(selected?.id);
  if ($("#copy")) $("#copy").onclick = save();
  draw();
}
async function start() {
  me = await api("me");
  if (!me.email) {
    showSessionGate();
    return;
  }
  editor = me.pagePermissions.includes("edit");
  admin = me.role === "admin";
  profile = (await api("onboarding")).profile;
  identity();
  window.addEventListener("hashchange", render);
  await render();
  if (!profile && !location.search) onboarding();
}
start().catch(e=>{if(!authBlocked)notice(e.message||"Unable to open Business.");});
