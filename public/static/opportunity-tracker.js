(() => {
  "use strict";
  const K = window.AiraKit, V = window.AiraViews;
  const { el, call, card, field, input, textarea, select, button, status, say, empty, needLogin, pageHead } = K;

  const TYPES = ["Internship", "Hackathon", "Scholarship", "Competition", "Course", "Program", "Other"];
  const STAGES = ["Interested", "Preparing", "Applied", "Shortlisted", "Selected", "Not selected", "Withdrawn"];
  const PRIORITIES = ["Low", "Normal", "High"];
  const today = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  };
  const dateValue = value => {
    if (!value) return null;
    const p = String(value).split("-").map(Number);
    return p.length === 3 && p.every(Number.isFinite) ? new Date(p[0], p[1] - 1, p[2], 12) : null;
  };
  const dateLabel = value => {
    const d = dateValue(value);
    return d ? d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "Not set";
  };
  const dayDiff = value => {
    const d = dateValue(value), t = dateValue(today());
    return d && t ? Math.round((d.getTime() - t.getTime()) / 86400000) : null;
  };
  const dateHint = value => {
    const n = dayDiff(value);
    if (n === null) return "No date set";
    if (n < 0) return "Overdue by " + Math.abs(n) + " day" + (n === -1 ? "" : "s");
    if (n === 0) return "Today";
    if (n === 1) return "Tomorrow";
    return "In " + n + " days";
  };
  const slug = value => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const safeUrl = value => {
    try {
      const u = new URL(value);
      return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password ? u.href : "";
    } catch (_) { return ""; }
  };

  V.opportunities = {
    mount() {},
    async show(root) {
      root.replaceChildren();
      root.className = "view page-wrap ot-page";
      pageHead(root, "Opportunity Tracker", "Keep internships, hackathons, scholarships, competitions and programs organised in one private workspace.");
      if (!K.user()) return needLogin(root, "Log in to use Opportunity Tracker");

      let records = [], editingId = "", loading = false;
      const overview = el("div", "ot-overview");
      [["Saved", "otSaved"], ["In progress", "otActive"], ["Deadlines · 30 days", "otDeadlines"], ["Applications sent", "otApplied"]].forEach(([label, id]) => {
        const tile = el("div", "ot-stat");
        tile.append(el("span", "", label), el("strong", "", "—"));
        tile.lastElementChild.id = id;
        overview.appendChild(tile);
      });

      const formCard = card("Add an opportunity", "Save the official link, deadline and next follow-up. Update its stage as you progress.");
      formCard.classList.add("ot-form-card");
      const form = el("form", "ot-form");
      const title = input("text", { maxlength: "120", required: "", placeholder: "Example: AI internship or college hackathon" });
      const organization = input("text", { maxlength: "120", placeholder: "Organisation / organiser" });
      const kind = select(TYPES.map(x => [x, x]), "Internship");
      const stage = select(STAGES.map(x => [x, x]), "Interested");
      const deadline = input("date");
      const appliedOn = input("date");
      const followUp = input("date");
      const priority = select(PRIORITIES.map(x => [x, x]), "Normal");
      const url = input("url", { maxlength: "500", placeholder: "https://official-website.example" });
      const notes = textarea(3, { maxlength: "2000", placeholder: "Eligibility, required documents, idea notes or next steps..." });
      const fields = el("div", "ot-form-grid");
      fields.append(
        field("Opportunity title", title),
        field("Organisation", organization),
        field("Type", kind),
        field("Application stage", stage),
        field("Deadline", deadline),
        field("Applied on", appliedOn),
        field("Follow-up date", followUp),
        field("Priority", priority),
        field("Official website", url)
      );
      const notesField = field("Notes", notes);
      notesField.classList.add("ot-notes-field");
      const formActions = el("div", "ot-form-actions");
      const save = button("Save opportunity", "primary");
      save.type = "submit";
      const clear = button("Clear form", "ghost");
      const formStatus = status();
      formActions.append(save, clear);
      form.append(fields, notesField, formActions, formStatus);
      formCard.appendChild(form);

      const listCard = card("Your opportunities", "Search, filter or edit a record. Records are private to your signed-in account.");
      listCard.classList.add("ot-list-card");
      const toolbar = el("div", "ot-toolbar");
      const search = input("search", { maxlength: "100", placeholder: "Search title, organiser or notes..." });
      const filter = select([["", "All stages"], ...STAGES.map(x => [x, x])]);
      const refresh = button("Refresh", "ghost small");
      const exportBtn = button("Export CSV", "ghost small");
      toolbar.append(search, filter, refresh, exportBtn);
      const listStatus = status();
      const list = el("div", "ot-list");
      listCard.append(toolbar, listStatus, list);
      root.append(overview, formCard, listCard);

      function clearForm() {
        editingId = "";
        form.reset();
        kind.value = "Internship";
        stage.value = "Interested";
        priority.value = "Normal";
        save.textContent = "Save opportunity";
        say(formStatus, "");
      }

      function startEdit(item) {
        editingId = item.id;
        title.value = item.title || "";
        organization.value = item.organization || "";
        kind.value = item.kind || "Other";
        stage.value = item.stage || "Interested";
        deadline.value = item.deadline || "";
        appliedOn.value = item.applied_on || "";
        followUp.value = item.follow_up || "";
        priority.value = item.priority || "Normal";
        url.value = item.url || "";
        notes.value = item.notes || "";
        save.textContent = "Update opportunity";
        say(formStatus, "Editing: " + item.title);
        formCard.scrollIntoView({ behavior: "smooth", block: "start" });
        title.focus();
      }

      function paintStats() {
        const active = records.filter(x => !["Selected", "Not selected", "Withdrawn"].includes(x.stage)).length;
        const sent = records.filter(x => ["Applied", "Shortlisted", "Selected"].includes(x.stage)).length;
        const dueSoon = records.filter(x => {
          const n = dayDiff(x.deadline);
          return n !== null && n >= 0 && n <= 30 && !["Selected", "Not selected", "Withdrawn"].includes(x.stage);
        }).length;
        document.getElementById("otSaved").textContent = String(records.length);
        document.getElementById("otActive").textContent = String(active);
        document.getElementById("otDeadlines").textContent = String(dueSoon);
        document.getElementById("otApplied").textContent = String(sent);
      }

      function makeRecord(item) {
        const box = el("article", "ot-record");
        const top = el("div", "ot-record-top");
        const copy = el("div", "ot-record-copy");
        copy.append(el("h4", "", item.title));
        copy.append(el("p", "ot-org", [item.organization, item.kind].filter(Boolean).join(" · ") || item.kind));
        top.append(copy, el("span", "ot-stage ot-stage-" + slug(item.stage), item.stage));
        const meta = el("div", "ot-meta");
        meta.appendChild(el("span", "ot-priority ot-priority-" + slug(item.priority), (item.priority || "Normal") + " priority"));
        if (item.deadline) {
          const d = el("span", "ot-date");
          d.append(el("b", "", "Deadline"), document.createTextNode(dateLabel(item.deadline) + " · " + dateHint(item.deadline)));
          meta.appendChild(d);
        }
        if (item.applied_on) {
          const d = el("span", "ot-date");
          d.append(el("b", "", "Applied"), document.createTextNode(dateLabel(item.applied_on)));
          meta.appendChild(d);
        }
        if (item.follow_up) {
          const d = el("span", "ot-date");
          d.append(el("b", "", "Follow up"), document.createTextNode(dateLabel(item.follow_up) + " · " + dateHint(item.follow_up)));
          meta.appendChild(d);
        }
        box.append(top, meta, el("p", "ot-notes", item.notes || "No notes added."));
        const actions = el("div", "ot-record-actions");
        const website = safeUrl(item.url);
        if (website) {
          const link = el("a", "ot-link", "Open official website ↗");
          link.href = website;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          actions.appendChild(link);
        }
        actions.append(
          button("Edit", "ghost small", () => startEdit(item)),
          button("Delete", "ghost small", async () => {
            if (!window.confirm("Delete this opportunity from your account?")) return;
            const result = await call("/api/opportunities/" + item.id, "DELETE");
            if (!result.ok) { say(listStatus, result.data.error || "Could not delete this record.", true); return; }
            if (editingId === item.id) clearForm();
            say(listStatus, "Opportunity deleted.");
            await load();
          })
        );
        box.appendChild(actions);
        return box;
      }

      function renderList() {
        paintStats();
        const q = search.value.trim().toLowerCase(), selectedStage = filter.value;
        const visible = records.filter(item => {
          const haystack = [item.title, item.organization, item.kind, item.stage, item.notes].join(" ").toLowerCase();
          return (!q || haystack.includes(q)) && (!selectedStage || item.stage === selectedStage);
        }).sort((a, b) => {
          const ad = a.deadline || "9999-12-31", bd = b.deadline || "9999-12-31";
          return ad.localeCompare(bd) || (Number(b.updated) || 0) - (Number(a.updated) || 0);
        });
        list.replaceChildren();
        if (!visible.length) {
          list.appendChild(empty(records.length ? "No opportunities match this search or stage." : "Nothing saved yet. Add your first internship, hackathon, scholarship or competition above."));
          return;
        }
        visible.forEach(item => list.appendChild(makeRecord(item)));
      }

      async function load() {
        if (loading) return;
        loading = true;
        refresh.disabled = true;
        say(listStatus, "Loading your saved opportunities...");
        const result = await call("/api/opportunities");
        loading = false;
        refresh.disabled = false;
        if (!result.ok) {
          records = [];
          renderList();
          say(listStatus, result.data.error || "Could not load opportunities.", true);
          return;
        }
        records = Array.isArray(result.data.opportunities) ? result.data.opportunities : [];
        renderList();
        say(listStatus, records.length + " of 250 records · Saved to your AIRA account.");
      }

      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (loading) return;
        const wasEditing = !!editingId;
        const payload = {
          title: title.value.trim(), organization: organization.value.trim(), kind: kind.value,
          stage: stage.value, deadline: deadline.value, applied_on: appliedOn.value,
          follow_up: followUp.value, priority: priority.value, url: url.value.trim(), notes: notes.value
        };
        if (!payload.title) { say(formStatus, "Add an opportunity title first.", true); title.focus(); return; }
        loading = true;
        save.disabled = true;
        say(formStatus, wasEditing ? "Updating record..." : "Saving record...");
        const path = wasEditing ? "/api/opportunities/" + editingId : "/api/opportunities";
        const result = await call(path, wasEditing ? "PATCH" : "POST", payload);
        loading = false;
        save.disabled = false;
        if (!result.ok) { say(formStatus, result.data.error || "Could not save this opportunity.", true); return; }
        clearForm();
        say(formStatus, wasEditing ? "Opportunity updated." : "Saved to your AIRA account.");
        await load();
      });

      clear.addEventListener("click", clearForm);
      search.addEventListener("input", renderList);
      filter.addEventListener("change", renderList);
      refresh.addEventListener("click", load);
      exportBtn.addEventListener("click", () => window.AiraKit.downloadFrom("/api/opportunities.csv","aira-opportunities.csv"));
      document.addEventListener("aira:update", load);
      await load();
    }
  };
})();