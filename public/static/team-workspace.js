(() => {
  "use strict";
  const K = window.AiraKit, V = window.AiraViews;
  const { el, call, card, field, input, select, button, status, say, empty, needLogin, pageHead, copy } = K;

  function inviteFromHash() {
    const query = String(location.hash.split("?")[1] || "");
    return new URLSearchParams(query).get("invite") || "";
  }

  V.team = {
    mount() {},
    async show(root) {
      root.replaceChildren();
      root.className = "view page-wrap team-page";
      pageHead(root, "Team Workspace", "Collaborate on shared project tasks with invited members. Saved chat conversations remain private to their original owner.");
      if (!K.user()) return needLogin(root, "Log in to use Team Workspace");

      const inviteToken = inviteFromHash();
      const inviteCard = card("Join a shared workspace", "Only accept an invite from someone you trust. The invite can be used once and expires after seven days.");
      const inviteMsg = status();
      const accept = button("Accept invitation", "primary");
      inviteCard.append(accept, inviteMsg);
      if (inviteToken) {
        root.appendChild(inviteCard);
        accept.addEventListener("click", async () => {
          accept.disabled = true; say(inviteMsg, "Checking invitation...");
          const r = await call("/api/team/invites/accept", "POST", { token: inviteToken });
          accept.disabled = false;
          if (!r.ok) return say(inviteMsg, r.data.error || "Could not accept this invitation.", true);
          history.replaceState(null, "", location.pathname + location.search + "#/team");
          say(inviteMsg, "You joined the workspace.");
          await loadProjects();
        });
      }

      const layout = el("div", "team-layout");
      const side = card("Your workspaces", "Projects you own and projects shared with you.");
      const projectSelect = select([["", "Choose a workspace"]]);
      const refresh = button("↻ Refresh", "ghost small");
      const projectMeta = el("p", "muted small", "Select a workspace to view its shared task board.");
      side.append(projectSelect, refresh, projectMeta);
      const main = el("div", "team-main");
      const overview = card("Workspace overview", "Select a workspace to begin.");
      const taskForm = card("Add a shared task", "Tasks are visible to all members of this workspace.");
      const taskTitle = input("text", { maxlength: "120", placeholder: "What needs to be done?" });
      const priority = select([["Low", "Low priority"], ["Medium", "Medium priority"], ["High", "High priority"]], "Medium");
      const due = input("date");
      const assignee = select([["", "Unassigned"]]);
      const addTask = button("Add task", "primary");
      const taskMsg = status();
      const taskFields = el("div", "team-task-fields");
      taskFields.append(field("Task", taskTitle), field("Priority", priority), field("Due date", due), field("Assign to", assignee));
      taskForm.append(taskFields, addTask, taskMsg);
      const board = card("Shared task board", "Move tasks through Backlog, In progress and Completed.");
      const columns = el("div", "team-columns");
      board.appendChild(columns);
      const people = card("Members & invitations", "The owner can create one-time invitation links and remove members.");
      const memberList = el("div", "team-members");
      const inviteBtn = button("Create invite link", "primary");
      const inviteStatus = status();
      const inviteLink = el("a", "team-invite-url"); inviteLink.hidden = true; inviteLink.target = "_blank"; inviteLink.rel = "noopener noreferrer";
      people.append(memberList, inviteBtn, inviteStatus, inviteLink);
      const privacy = el("p", "team-privacy", "Privacy boundary: members can see this workspace's name, instructions, member names and shared tasks. They cannot open the owner's saved chats or read chat messages.");
      main.append(overview, taskForm, board, people, privacy);
      layout.append(side, main);
      root.appendChild(layout);

      let projects = [], active = null, members = [];
      async function loadProjects() {
        refresh.disabled = true;
        const r = await call("/api/team/projects");
        refresh.disabled = false;
        if (!r.ok) { say(projectMeta, r.data.error || "Could not load workspaces.", true); return; }
        projects = Array.isArray(r.data.projects) ? r.data.projects : [];
        const previous = projectSelect.value;
        projectSelect.replaceChildren();
        projectSelect.appendChild(new Option("Choose a workspace", ""));
        projects.forEach(p => projectSelect.appendChild(new Option(p.name + (p.role === "owner" ? " · Owner" : " · Shared"), p.id)));
        projectSelect.value = projects.some(p => p.id === previous) ? previous : (active && projects.some(p => p.id === active.id) ? active.id : "");
        if (!projects.length) {
          overview.replaceChildren(el("h3", "", "No team workspaces yet"), el("p", "muted", "Create a regular project first, then invite teammates here."));
          const link = el("a", "team-project-link", "Open Projects"); link.href = "#/projects"; overview.appendChild(link);
          columns.replaceChildren(empty("Your shared tasks will appear here."));
          memberList.replaceChildren(empty("No team members yet."));
          return;
        }
        if (projectSelect.value) await loadProject(projectSelect.value);
        else projectMeta.textContent = projects.length + " workspace(s) available.";
      }
      async function loadProject(id) {
        if (!id) return;
        const r = await call("/api/team/projects/" + encodeURIComponent(id));
        if (!r.ok) { say(projectMeta, r.data.error || "Could not open this workspace.", true); return; }
        active = r.data.project; members = r.data.members || [];
        projectMeta.textContent = active.role === "owner" ? "You own this workspace." : "Shared with you as an editor.";
        overview.replaceChildren(el("h3", "", active.name), el("p", "muted", active.instructions || "No project instructions added."));
        taskForm.hidden = false; board.hidden = false; people.hidden = false;
        const canInvite = active.role === "owner";
        inviteBtn.hidden = !canInvite;
        inviteStatus.textContent = "";
        assignee.replaceChildren(new Option("Unassigned", ""));
        members.forEach(m => assignee.appendChild(new Option(m.name + (m.role === "owner" ? " · Owner" : ""), String(m.id))));
        renderTasks(r.data.tasks || []);
        renderMembers();
      }
      function renderTasks(tasks) {
        columns.replaceChildren();
        if (!tasks.length) {
          const first = button("Create First Task", "primary");
          first.onclick = () => taskTitle.focus();
          columns.append(empty("No tasks yet. Start with one small step."), first);
          return;
        }
        const statuses = ["Backlog", "In progress", "Completed"];
        statuses.forEach(value => {
          const col = el("section", "team-column");
          const group = tasks.filter(t => t.status === value);
          col.append(el("h4", "", value), el("small", "team-column-count", String(group.length)));
          if (!group.length) col.appendChild(empty("No tasks"));
          group.forEach(task => {
            const item = el("article", "team-task");
            item.append(el("b", "", task.title), el("span", "team-task-priority priority-" + task.priority.toLowerCase(), task.priority + " priority"));
            const meta = el("small", "muted", (task.due_date ? "Due " + task.due_date : "No due date") + (task.assignee ? " · " + task.assignee : ""));
            const controls = el("div", "team-task-controls");
            const state = select(statuses.map(s => [s, s]), task.status);
            state.setAttribute("aria-label", "Task status");
            state.addEventListener("change", async () => {
              const update = await call("/api/team/tasks/" + task.id, "PATCH", { status: state.value });
              if (!update.ok) { say(taskMsg, update.data.error || "Could not update task.", true); return; }
              await loadProject(active.id);
            });
            const remove = button("Delete", "ghost small danger", async () => {
              if (!confirm("Delete this shared task?")) return;
              const result = await call("/api/team/tasks/" + task.id, "DELETE");
              if (!result.ok) return say(taskMsg, result.data.error || "Could not delete task.", true);
              await loadProject(active.id);
            });
            controls.append(state, remove); item.append(meta, controls); col.appendChild(item);
          });
          columns.appendChild(col);
        });
      }
      function renderMembers() {
        memberList.replaceChildren();
        members.forEach(member => {
          const row = el("div", "team-member");
          row.append(el("span", "team-avatar", member.name.slice(0,1).toUpperCase()), el("b", "", member.name), el("small", "", member.role));
          if (active.role === "owner" && member.role !== "owner") {
            row.appendChild(button("Remove", "ghost small danger", async () => {
              if (!confirm("Remove " + member.name + " from this workspace?")) return;
              const r = await call("/api/team/projects/" + active.id + "/members/" + member.id, "DELETE");
              if (!r.ok) { say(inviteStatus, r.data.error || "Could not remove member.", true); return; }
              await loadProject(active.id);
            }));
          }
          memberList.appendChild(row);
        });
      }
      addTask.addEventListener("click", async () => {
        if (!active) return say(taskMsg, "Choose a workspace first.", true);
        const title = taskTitle.value.trim();
        if (title.length < 2) return say(taskMsg, "Enter a task title.", true);
        addTask.disabled = true;
        const r = await call("/api/team/projects/" + active.id + "/tasks", "POST", {
          title, priority: priority.value, due_date: due.value || null, assigned_to: assignee.value || null
        });
        addTask.disabled = false;
        if (!r.ok) return say(taskMsg, r.data.error || "Could not add task.", true);
        taskTitle.value = ""; due.value = ""; say(taskMsg, "Shared task added.");
        await loadProject(active.id);
      });
      inviteBtn.addEventListener("click", async () => {
        if (!active || active.role !== "owner") return;
        inviteBtn.disabled = true; say(inviteStatus, "Creating one-time invite link...");
        const r = await call("/api/team/projects/" + active.id + "/invite", "POST", {});
        inviteBtn.disabled = false;
        if (!r.ok) return say(inviteStatus, r.data.error || "Could not create invite.", true);
        const url = location.origin + location.pathname + location.search + "#/team?invite=" + encodeURIComponent(r.data.invite_token);
        inviteLink.href = url; inviteLink.textContent = url; inviteLink.hidden = false;
        await copy(url);
        say(inviteStatus, "One-time invite link created. Share the link shown below; it expires in seven days.");
      });
      projectSelect.addEventListener("change", () => loadProject(projectSelect.value));
      refresh.addEventListener("click", loadProjects);
      taskForm.hidden = true; board.hidden = true; people.hidden = true;
      await loadProjects();
    }
  };
})();