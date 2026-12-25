// Tool sections, part 2: Voice, Tasks, Reminders, Study Planner, Expenses, Memory, Toolbox, Settings, Pro.
(() => {
  "use strict";
  const K = window.AiraKit, V = window.AiraViews;
  const { el, call, toast, card, field, input, textarea, select, button, busy, status, say, empty, needLogin, pageHead } = K;
  const todayStr = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const nowLocal = () => { const d = new Date(); return todayStr() + "T" + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };

  // ====================== Voice Studio (uses the browser's own speech tools) ======================
  V.voice = {
    mount() {},
    show(root) {
      root.replaceChildren();
      pageHead(root, "Voice Studio", "Speak to type, or hear any text read aloud. Voice runs in your browser, so nothing is sent for it.");
      const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
      const canSpeak = "speechSynthesis" in window;
      const c = card("Your text");
      const text = textarea(7, { maxlength: "5000", placeholder: "Press Start speaking, or type here..." });
      const msg = status();
      let rec = null, listening = false;
      const lang = select([["en-IN", "English (India)"], ["en-US", "English (US)"], ["en-GB", "English (UK)"], ["hi-IN", "Hindi"]]);
      const speak = button("Start speaking", "primary");
      if (!Rec) { speak.disabled = true; say(msg, "Speaking to type is not supported in this browser. Try Chrome or Edge.", true); }
      speak.addEventListener("click", () => {
        if (listening && rec) { rec.stop(); return; }
        rec = new Rec(); rec.lang = lang.value; rec.interimResults = false; rec.continuous = true;
        rec.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) text.value = (text.value + " " + e.results[i][0].transcript).trim().slice(0, 5000); };
        rec.onerror = (e) => { say(msg, e.error === "not-allowed" ? "Microphone permission was blocked. Allow the microphone in your browser and try again." : "Voice input stopped (" + e.error + ").", true); };
        rec.onend = () => { listening = false; speak.textContent = "Start speaking"; };
        try { rec.start(); listening = true; speak.textContent = "Stop"; say(msg, "Listening..."); } catch (e) { say(msg, "Could not start the microphone.", true); }
      });
      const voices = select([["", "Default voice"]]), rate = input("range", { min: "0.6", max: "1.5", step: "0.1", value: "1" });
      function loadVoices() { if (!canSpeak) return; const v = speechSynthesis.getVoices(); voices.replaceChildren(); const d = el("option", "", "Default voice"); d.value = ""; voices.appendChild(d); v.forEach((x, i) => { const o = el("option", "", x.name + " (" + x.lang + ")"); o.value = String(i); voices.appendChild(o); }); }
      if (canSpeak) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
      const read = button("Read aloud", "ghost"), stop = button("Stop reading", "ghost");
      if (!canSpeak) { read.disabled = true; stop.disabled = true; }
      read.addEventListener("click", () => {
        if (!text.value.trim()) { say(msg, "Type or speak some text first.", true); return; }
        speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text.value); u.rate = Number(rate.value);
        if (voices.value) u.voice = speechSynthesis.getVoices()[Number(voices.value)];
        u.onerror = () => say(msg, "Reading aloud failed in this browser.", true); speechSynthesis.speak(u); say(msg, "Reading...");
      });
      stop.addEventListener("click", () => { if (canSpeak) speechSynthesis.cancel(); say(msg, ""); });
      const toChat = button("Send to AI Chat", "ghost", () => {
        if (!text.value.trim()) { say(msg, "Type or speak a message first.", true); return; }
        window.AiraApp.newChat(); window.AiraApp.prefillInput(text.value.trim()); location.hash = "#/chat";
      });
      const row1 = el("div", "fieldrow"); row1.append(field("Language for speaking", lang), field("Voice for reading", voices), field("Reading speed", rate));
      const row2 = el("div", "row left"); row2.append(speak, read, stop, button("Copy", "ghost", () => K.copy(text.value)), toChat);
      c.append(text, row1, row2, msg);
      root.appendChild(c);
    },
  };

  // ====================== Tasks and Reminders (same list, two views) ======================
  function taskList(root, kind) {
    const isRem = kind === "reminder";
    pageHead(root, isRem ? "Reminders" : "Tasks", isRem ? "Pick a date and time. Aira shows an alert while this website is open in your browser." : "A simple to-do list. Tasks from your Study Planner show up here too.");
    if (!K.user()) return needLogin(root, "Log in to use " + (isRem ? "Reminders" : "Tasks"));
    const add = card(isRem ? "New reminder" : "New task");
    const title = input("text", { maxlength: "120", placeholder: isRem ? "What should I remind you about?" : "What do you need to do?" });
    const due = input(isRem ? "datetime-local" : "date"); if (isRem) due.value = nowLocal();
    const pr = select([["0", "Low"], ["1", "Normal"], ["2", "High"]], "1");
    const msg = status(), go = button("Add", "primary");
    const row = el("div", "fieldrow"); row.append(field("Title", title), field(isRem ? "When" : "Due date (optional)", due), field("Priority", pr), go);
    add.append(row, msg);
    const listCard = card(), tabs = el("div", "chiprow"), ul = el("ul", "tasks");
    let filter = "open", tasks = [];
    [["open", "To do"], ["done", "Done"], ["all", "All"]].forEach(([k, l]) => { const b = button(l, "tagchip btnchip" + (k === filter ? " on" : ""), () => { filter = k; tabs.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); draw(); }); tabs.appendChild(b); });
    if (!isRem) tabs.appendChild(button("Clear finished", "ghost small", async () => { if (confirm("Delete all finished tasks?")) { await call("/api/tasks", "DELETE"); load(); } }));
    function draw() {
      ul.replaceChildren();
      const shown = tasks.filter((t) => t.kind === kind && (filter === "all" || (filter === "done") === t.done));
      if (!shown.length) { ul.appendChild(empty(filter === "done" ? "Nothing finished yet." : isRem ? "No reminders. Add one above." : "Nothing to do. Add a task above.")); return; }
      shown.forEach((t) => {
        const li = el("li", "task" + (t.done ? " done" : ""));
        const cb = input("checkbox"); cb.checked = t.done; cb.setAttribute("aria-label", "Mark done");
        cb.addEventListener("change", async () => { const r = await call("/api/tasks/" + t.id, "PATCH", { done: cb.checked }); if (!r.ok) toast(r.data.error || "Could not update.", true); load(); });
        const main = el("div", "task-main"); main.appendChild(el("b", "", t.title));
        const dueText = t.due ? (isRem ? t.due.replace("T", " ") : t.due) : "";
        const overdue = !t.done && t.due && (isRem ? t.due < nowLocal() : t.due < todayStr());
        const meta = [dueText && "Due " + dueText, ["Low", "", "High"][t.priority] && ["Low", "", "High"][t.priority] + " priority", t.tag && "Plan: " + t.tag].filter(Boolean).join(" - ");
        main.appendChild(el("span", "muted small" + (overdue ? " late" : ""), (overdue ? "Overdue. " : "") + meta));
        const edit = button("Edit", "ghost small", () => {
          const i = input("text", { maxlength: "120" }); i.value = t.title; main.replaceChildren(i); i.focus();
          const save = async () => { if (i.value.trim() && i.value.trim() !== t.title) await call("/api/tasks/" + t.id, "PATCH", { title: i.value }); load(); };
          i.addEventListener("blur", save); i.addEventListener("keydown", (e) => { if (e.key === "Enter") i.blur(); if (e.key === "Escape") { i.value = t.title; i.blur(); } });
        });
        li.append(cb, main, edit, button("Delete", "ghost small", async () => { await call("/api/tasks/" + t.id, "DELETE"); load(); }));
        ul.appendChild(li);
      });
    }
    async function load() { const r = await call("/api/tasks"); tasks = r.ok ? r.data.tasks : []; draw(); if (window.AiraReminders) window.AiraReminders.refresh(tasks); }
    go.addEventListener("click", () => busy(go, "Adding...", async () => {
      const r = await call("/api/tasks", "POST", { title: title.value, kind, due: due.value, priority: Number(pr.value) });
      if (!r.ok) { say(msg, r.data.error || "Could not add.", true); return; }
      title.value = ""; say(msg, isRem ? "Reminder added." : "Task added."); if (isRem) { due.value = nowLocal(); try { Notification.requestPermission(); } catch (e) { /* not supported */ } } load();
    }));
    title.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go.click(); } });
    listCard.append(tabs, ul);
    root.append(add, listCard);
    load();
  }
  V.tasks = { mount() {}, show(root) { root.replaceChildren(); taskList(root, "task"); } };
  V.reminders = { mount() {}, show(root) { root.replaceChildren(); taskList(root, "reminder"); } };

  // Alerts for due reminders while the site is open (a website cannot ring when it is closed).
  const alerted = new Set();
  window.AiraReminders = {
    async refresh(tasks) {
      const user = K.user();
      const key = t => JSON.stringify([user,t.id,t.due]);
      const due = tasks.filter(t => t.kind === "reminder" && !t.done && t.due && t.due <= nowLocal() && !alerted.has(key(t)));
      if (!user || !due.length) return;
      const result = await call("/api/alerts/claim","POST",{event:"reminder"});
      if (!result.ok || !result.data.show || K.user() !== user) return;
      due.forEach(t => alerted.add(key(t)));
      const message = due.length === 1 ? due[0].title : due.length + " reminders due";
      try {
        if (Notification.permission === "granted") {
          new Notification("Aira reminder", {body: message});
          return;
        }
      } catch (_) {}
      toast("Reminder: " + message);
    },
  };
  setInterval(async () => { if (K.user() && !document.hidden) { const r = await call("/api/tasks"); if (r.ok) window.AiraReminders.refresh(r.data.tasks); } }, 60000);
  document.addEventListener("aira:update", () => { if (K.user() && !window.AiraReminders.started) { window.AiraReminders.started = true; call("/api/tasks").then((r) => { if (r.ok) window.AiraReminders.refresh(r.data.tasks); }); } else if (!K.user()) window.AiraReminders.started = false; });

  // ====================== Study Planner ======================
  V.planner = {
    mount() {},
    show(root) {
      root.replaceChildren();
      pageHead(root, "Study Planner", "Tell Aira your subjects and exam date. It builds a day-by-day schedule and adds it to your Tasks.");
      if (!K.user()) return needLogin(root, "Log in to use the Study Planner");
      const c = card("Make a plan");
      const name = input("text", { maxlength: "40", placeholder: "Example: Mid-sem exams" });
      const subjects = input("text", { maxlength: "300", placeholder: "Maths, Physics, Programming" });
      const exam = input("date"), tomorrow = new Date(Date.now() + 86400000); exam.min = tomorrow.toISOString().slice(0, 10);
      const hours = input("number", { min: "0.5", max: "12", step: "0.5", value: "3" });
      const msg = status(), out = el("div"), go = button("Create my plan", "primary");
      const row = el("div", "fieldrow"); row.append(field("Plan name", name), field("Subjects (separate with commas)", subjects), field("Exam date", exam), field("Study hours per day", hours));
      go.addEventListener("click", () => busy(go, "Planning...", async () => {
        out.replaceChildren(); say(msg, "");
        const list = subjects.value.split(",").map((s) => s.trim()).filter(Boolean);
        if (!list.length) { say(msg, "Add at least one subject.", true); return; }
        if (!exam.value) { say(msg, "Pick your exam date.", true); return; }
        const r = await call("/api/study-plan", "POST", { name: name.value, subjects: list, exam_date: exam.value, hours: Number(hours.value) });
        if (!r.ok) { say(msg, r.data.error || "Could not make the plan.", true); return; }
        say(msg, r.data.created + " study tasks were added to your Tasks." + (r.data.tips_error ? " " + r.data.tips_error : ""));
        if (r.data.tips) out.appendChild(K.resultBox(r.data.tips, "study-tips"));
        loadPlans();
      }));
      c.append(row, go, msg, out);
      const plans = card("Your plans"), box = el("div");
      plans.appendChild(box);
      async function loadPlans() {
        const r = await call("/api/tasks"); box.replaceChildren();
        const tagged = (r.ok ? r.data.tasks : []).filter((t) => t.tag);
        if (!tagged.length) { box.appendChild(empty("No plans yet.")); return; }
        const byPlan = {}; tagged.forEach((t) => { (byPlan[t.tag] = byPlan[t.tag] || []).push(t); });
        Object.entries(byPlan).forEach(([tag, items]) => {
          const d = items.filter((t) => t.done).length, head = el("div", "plan-head");
          head.appendChild(el("b", "", tag)); head.appendChild(el("span", "muted small", d + " of " + items.length + " done"));
          head.appendChild(button("Delete plan", "ghost small", async () => { if (confirm("Delete the plan \"" + tag + "\" and all its tasks?")) { await call("/api/tasks?tag=" + encodeURIComponent(tag), "DELETE"); loadPlans(); } }));
          const bar = el("div", "bar"); const fill = el("span"); window.AiraProgress(fill, Math.round((d / items.length) * 100)); bar.appendChild(fill);
          const ul = el("ul", "tasks");
          items.slice().sort((a, b) => a.due.localeCompare(b.due)).forEach((t) => {
            const li = el("li", "task" + (t.done ? " done" : "")), cb = input("checkbox"); cb.checked = t.done; cb.setAttribute("aria-label", "Mark done");
            cb.addEventListener("change", async () => { await call("/api/tasks/" + t.id, "PATCH", { done: cb.checked }); loadPlans(); });
            const m = el("div", "task-main"); m.appendChild(el("b", "", t.title)); m.appendChild(el("span", "muted small", t.due)); li.append(cb, m); ul.appendChild(li);
          });
          const det = el("details", "faq"); det.appendChild(el("summary", "", "Show the schedule")); det.appendChild(ul);
          box.append(head, bar, det);
        });
      }
      root.append(c, plans);
      loadPlans();
    },
  };

  // ====================== Expenses ======================
  const CATS = ["Food", "Travel", "Study", "Shopping", "Bills", "Fun", "Health", "Other"];
  V.expenses = {
    mount() {},
    show(root) {
      root.replaceChildren();
      pageHead(root, "Expenses", "Write down what you spend and see where your money goes each month.");
      if (!K.user()) return needLogin(root, "Log in to track expenses");
      const add = card("Add an expense");
      const amount = input("number", { min: "0", step: "0.01", placeholder: "Amount" }), cat = select(CATS), day = input("date"), note = input("text", { maxlength: "100", placeholder: "Note (optional)" });
      day.value = todayStr();
      const msg = status(), go = button("Add", "primary");
      const row = el("div", "fieldrow"); row.append(field("Amount", amount), field("Category", cat), field("Date", day), field("Note", note), go);
      add.append(row, msg);
      const sum = card(), monthIn = input("month"); monthIn.value = todayStr().slice(0, 7);
      const total = el("p", "big"), bars = el("div", "cats"), ul = el("ul", "tasks");
      const csv = el("a", "ghost linkbtn", "Download all as CSV"); csv.href = "/api/expenses.csv"; csv.download = "aira-expenses.csv";
      const head = el("div", "fieldrow"); head.append(field("Month", monthIn), csv);
      sum.append(head, total, bars, ul);
      async function load() {
        const r = await call("/api/expenses?month=" + encodeURIComponent(monthIn.value)); ul.replaceChildren(); bars.replaceChildren();
        if (!r.ok) { total.textContent = ""; ul.appendChild(empty(r.data.error || "Could not load.")); return; }
        total.textContent = "Total this month: " + r.data.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const max = Math.max(1, ...Object.values(r.data.by_category));
        Object.entries(r.data.by_category).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => {
          const line = el("div", "catline"); line.appendChild(el("span", "", k));
          const bar = el("div", "bar"), fill = el("span"); window.AiraProgress(fill, Math.round((v / max) * 100)); bar.appendChild(fill); line.appendChild(bar);
          line.appendChild(el("b", "", v.toLocaleString())); bars.appendChild(line);
        });
        if (!r.data.expenses.length) { ul.appendChild(empty("No expenses in this month.")); return; }
        r.data.expenses.forEach((x) => {
          const li = el("li", "task"), m = el("div", "task-main");
          m.appendChild(el("b", "", x.amount.toLocaleString(undefined, { minimumFractionDigits: 2 }) + " - " + x.category));
          m.appendChild(el("span", "muted small", x.day + (x.note ? " - " + x.note : "")));
          li.append(m, button("Delete", "ghost small", async () => { await call("/api/expenses/" + x.id, "DELETE"); load(); })); ul.appendChild(li);
        });
      }
      monthIn.addEventListener("change", load);
      go.addEventListener("click", () => busy(go, "Adding...", async () => {
        const r = await call("/api/expenses", "POST", { amount: Number(amount.value), category: cat.value, day: day.value, note: note.value });
        if (!r.ok) { say(msg, r.data.error || "Could not add.", true); return; }
        amount.value = ""; note.value = ""; say(msg, "Added."); monthIn.value = day.value.slice(0, 7) || monthIn.value; load();
      }));
      root.append(add, sum);
      load();
    },
  };

  // ====================== Memory ======================
  V.memory = {
    mount() {},
    async show(root) {
      root.replaceChildren();
      pageHead(root, "Memory", "A private space for the useful things AIRA can remember across your chats. You stay in control of what gets saved.");
      if (!K.user()) return needLogin(root, "Log in to use Memory");

      const settings = sRes => sRes.ok ? sRes.data.settings : {};
      const sRes = await call("/api/settings");
      const prefs = settings(sRes);
      const hero = el("section", "memory-hero");
      const heroCopy = el("div", "memory-hero-copy");
      heroCopy.append(el("div", "memory-eyebrow", "YOUR PRIVATE MEMORY"), el("h3", "", "AIRA remembers what matters"), el("p", "", "Your preferences and helpful notes, kept private to your account and used only when Memory is enabled."));
      hero.append(heroCopy, el("div", "memory-orb", "✧"));

      const grid = el("div", "memory-grid");
      const manage = el("section", "memory-panel");
      manage.append(el("h3", "", "Add a memory"), el("p", "memory-sub", "Save a preference, goal or useful detail for future conversations."));
      const note = textarea(3, { maxlength: "200", placeholder: "Example: I prefer beginner-friendly explanations with examples." });
      note.classList.add("memory-field");
      const saveStatus = status();
      const save = button("Save memory", "primary");
      const switches = el("div", "memory-switches");
      const useMemory = input("checkbox"); useMemory.checked = prefs.memory_on !== false;
      const useLabel = el("label", "switch"); useLabel.append(useMemory, document.createTextNode(" Use saved memories in AI chats"));
      const autoMemory = input("checkbox"); autoMemory.checked = prefs.memory_auto_capture === true;
      const autoLabel = el("label", "switch"); autoLabel.append(autoMemory, document.createTextNode(" Save explicit “remember this” requests from chat"));
      switches.append(useLabel, autoLabel);
      const autoHint = el("p", "memory-sub", "Optional and off by default. AIRA saves only when you clearly start a message with “Remember that…” or “Save to memory…”. It does not silently scan every chat.");
      const privacy = el("div", "memory-privacy");
      privacy.append(el("span", "", "🔒"), el("span", "", "Your memories are account-private. Never save passwords, OTPs, PINs, API keys or payment details."));
      manage.append(field("What should AIRA remember?", note), save, saveStatus, switches, autoHint, privacy);

      const saved = el("section", "memory-panel");
      const savedHead = el("div");
      savedHead.append(el("h3", "", "Things AIRA remembers"), el("p", "memory-sub", "Review, edit or forget any saved note at any time."));
      const count = el("p", "memory-count", "Loading your memories…");
      const list = el("div", "memory-list");
      saved.append(savedHead, count, list);
      grid.append(manage, saved);
      root.append(hero, grid);

      async function updatePreference(key, value, control, previous) {
        control.disabled = true;
        const r = await call("/api/settings", "PUT", { [key]: value });
        control.disabled = false;
        if (!r.ok) { control.checked = previous; toast(r.data.error || "Could not update Memory settings.", true); return; }
        toast("Memory settings updated.");
      }
      useMemory.addEventListener("change", () => updatePreference("memory_on", useMemory.checked, useMemory, !useMemory.checked));
      autoMemory.addEventListener("change", () => updatePreference("memory_auto_capture", autoMemory.checked, autoMemory, !autoMemory.checked));

      async function load() {
        const r = await call("/api/memories");
        list.replaceChildren();
        if (!r.ok) {
          count.textContent = "Could not load memories.";
          list.append(el("div", "memory-empty", "Please refresh and try again."));
          return;
        }
        const memories = Array.isArray(r.data.memories) ? r.data.memories : [];
        count.textContent = memories.length + " of " + (r.data.max || 30) + " memories saved";
        if (!memories.length) {
          const emptyState = el("div", "memory-empty");
          emptyState.append(el("strong", "", "Nothing here yet"), el("span", "", "Add a note above, or enable explicit memory capture to save a clear “Remember that…” request from chat."));
          list.append(emptyState);
          return;
        }
        memories.forEach(memory => {
          const item = el("article", "memory-item");
          const copy = el("div", "memory-item-copy");
          copy.append(el("p", "", memory.text));
          const actions = el("div", "memory-item-actions");
          const edit = button("Edit", "ghost small");
          const forget = button("Forget", "ghost small");
          actions.append(edit, forget);
          item.append(copy, actions);
          edit.addEventListener("click", () => {
            if (item.querySelector("textarea")) return;
            const editor = textarea(3, { maxlength: "200" });
            editor.value = memory.text;
            editor.classList.add("memory-editor");
            const editorStatus = status();
            const editorActions = el("div", "memory-actions");
            const saveEdit = button("Save changes", "primary small");
            const cancel = button("Cancel", "ghost small");
            editorActions.append(saveEdit, cancel);
            copy.append(editor, editorActions, editorStatus);
            edit.disabled = true;
            cancel.addEventListener("click", () => { editor.remove(); editorActions.remove(); editorStatus.remove(); edit.disabled = false; });
            saveEdit.addEventListener("click", () => busy(saveEdit, "Saving…", async () => {
              const updated = await call("/api/memories/" + encodeURIComponent(memory.id), "PUT", { text: editor.value });
              if (!updated.ok) { say(editorStatus, updated.data.error || "Could not update memory.", true); return; }
              toast("Memory updated.");
              load();
            }));
          });
          forget.addEventListener("click", () => {
            if (!window.confirm("Forget this memory? This cannot be undone.")) return;
            busy(forget, "Forgetting…", async () => {
              const deleted = await call("/api/memories/" + encodeURIComponent(memory.id), "DELETE");
              if (!deleted.ok) { toast(deleted.data.error || "Could not delete memory.", true); return; }
              toast("Memory forgotten.");
              load();
            });
          });
          list.append(item);
        });
      }

      save.addEventListener("click", () => busy(save, "Saving…", async () => {
        const r = await call("/api/memories", "POST", { text: note.value });
        if (!r.ok) { say(saveStatus, r.data.error || "Could not save memory.", true); return; }
        note.value = "";
        say(saveStatus, "Saved to your private Memory.");
        load();
      }));
      load();
    },
  };

  // ====================== Toolbox (all run in your browser) ======================
  V.toolbox = {
    mount() {},
    show(root) {
      root.replaceChildren();
      pageHead(root, "Toolbox", "Small tools for everyday study and work. Everything here runs in your browser.");
      // word counter
      const t1 = card("Word and character counter"), ta = textarea(4, { placeholder: "Paste or type text..." }), r1 = el("p", "big");
      const count = () => { const w = (ta.value.trim().match(/\S+/g) || []).length; r1.textContent = w + " words - " + ta.value.length + " characters - about " + Math.max(w ? 1 : 0, Math.round(w / 200)) + " min to read"; };
      ta.addEventListener("input", count); count(); t1.append(ta, r1);
      // case converter
      const t2 = card("Change text case"), tb = textarea(3, { placeholder: "Text to change..." }), row2 = el("div", "row left");
      const title = (s) => s.toLowerCase().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase());
      [["UPPERCASE", (s) => s.toUpperCase()], ["lowercase", (s) => s.toLowerCase()], ["Title Case", title], ["Sentence case", (s) => s.toLowerCase().replace(/(^\s*|[.!?]\s+)(\S)/g, (m, a, b) => a + b.toUpperCase())]].forEach(([l, f]) => row2.appendChild(button(l, "ghost small", () => { tb.value = f(tb.value); })));
      row2.appendChild(button("Copy", "ghost small", () => K.copy(tb.value))); t2.append(tb, row2);
      // CGPA
      const t3 = card("CGPA to percentage", "Uses the common formula: percentage = CGPA x 9.5 (for a 10-point scale). Your university may use a different one, so check."), cg = input("number", { min: "0", max: "10", step: "0.01", placeholder: "Your CGPA, for example 8.4" }), r3 = el("p", "big");
      cg.addEventListener("input", () => { const v = Number(cg.value); r3.textContent = cg.value !== "" && v >= 0 && v <= 10 ? (v * 9.5).toFixed(2) + " %" : ""; }); t3.append(cg, r3);
      // password
      const t4 = card("Password generator"), len = input("number", { min: "8", max: "64", value: "16" }), out4 = input("text", { readonly: "readonly" }), sym = input("checkbox"); sym.checked = true;
      const gen = () => { const n = Math.min(64, Math.max(8, Number(len.value) || 16)), set = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789" + (sym.checked ? "!@#$%&*?" : ""); const a = new Uint32Array(n); crypto.getRandomValues(a); out4.value = Array.from(a, (x) => set[x % set.length]).join(""); };
      const row4 = el("div", "fieldrow"); const sl = el("label", "switch"); sl.append(sym, document.createTextNode(" Symbols"));
      row4.append(field("Length (8-64)", len), sl, button("Generate", "primary", gen), button("Copy", "ghost", () => K.copy(out4.value))); t4.append(row4, out4); gen();
      // JSON
      const t5 = card("JSON checker and formatter"), js = textarea(5, { placeholder: '{"name": "Aira"}' }), m5 = status(), row5 = el("div", "row left");
      row5.append(button("Format", "primary", () => { try { js.value = JSON.stringify(JSON.parse(js.value), null, 2); say(m5, "Valid JSON."); } catch (e) { say(m5, "Not valid JSON: " + e.message, true); } }), button("Minify", "ghost", () => { try { js.value = JSON.stringify(JSON.parse(js.value)); say(m5, "Valid JSON."); } catch (e) { say(m5, "Not valid JSON: " + e.message, true); } }), button("Copy", "ghost", () => K.copy(js.value)));
      t5.append(js, row5, m5);
      // pomodoro
      const t6 = card("Focus timer (Pomodoro)", "Work for 25 minutes, then rest for 5."), clock = el("p", "clock", "25:00"), m6 = status(), row6 = el("div", "row left");
      let left = 25 * 60, work = true, timer = null;
      const show = () => { clock.textContent = String(Math.floor(left / 60)).padStart(2, "0") + ":" + String(left % 60).padStart(2, "0"); };
      const stopT = () => { clearInterval(timer); timer = null; };
      const startT = button("Start", "primary", () => {
        if (timer) { stopT(); startT.textContent = "Start"; return; }
        startT.textContent = "Pause";
        timer = setInterval(() => { left -= 1; show(); if (left <= 0) { work = !work; left = (work ? 25 : 5) * 60; toast(work ? "Break over. Time to focus." : "Great work! Take a 5 minute break."); say(m6, work ? "Focus time" : "Break time"); show(); } }, 1000);
        say(m6, work ? "Focus time" : "Break time");
      });
      row6.append(startT, button("Reset", "ghost", () => { stopT(); work = true; left = 25 * 60; startT.textContent = "Start"; say(m6, ""); show(); })); t6.append(clock, row6, m6);
      const grid = el("div", "grid2"); grid.append(t1, t2); const grid2 = el("div", "grid2"); grid2.append(t3, t4);
      root.append(grid, grid2, t5, t6);
    },
  };

  // ====================== Settings ======================
  // ====================== Settings ======================
  V.settings = {
    mount() {},
    async show(root) {
      root.replaceChildren();
      pageHead(root, "Settings", "Manage your profile, AIRA preferences, privacy and account security.");
      if (!K.user()) return needLogin(root, "Log in to manage your Settings");

      const [settingsResult, profileResult] = await Promise.all([
        call("/api/settings"), call("/api/me")
      ]);
      const s = settingsResult.ok ? settingsResult.data.settings : {
        name: "", default_mode: "aira", memory_on: true, feedback_learning: false
      };
      const profile = profileResult.ok ? profileResult.data : {};
      const modes = (K.app().state.modes || []).map((m) => [m.id, m.label]);

      if (!document.getElementById("aira-settings-refresh-style")) {
        const style = el("style");
        style.id = "aira-settings-refresh-style";
        style.textContent = ".settings-shell{max-width:980px;margin:0 auto}.settings-nav{display:flex;gap:7px;overflow-x:auto;padding:5px 1px 12px;margin-bottom:10px}.settings-nav button{white-space:nowrap;border:1px solid var(--line);background:var(--panel);color:var(--text);border-radius:999px;padding:8px 13px;font:inherit;font-size:13px}.settings-section{scroll-margin-top:18px;margin:0 0 18px}.settings-section-head{margin:0 0 10px}.settings-section-head h3{margin:0 0 3px;font-size:18px}.settings-section-head p{margin:0;color:var(--muted);font-size:13px}.settings-profile{display:flex;align-items:center;gap:14px;margin-bottom:15px}.settings-avatar{width:58px;height:58px;flex:none;border-radius:50%;object-fit:cover;border:1px solid var(--line);background:linear-gradient(135deg,#6d28d9,#c026d3);display:grid;place-items:center;color:#fff;font-weight:700;font-size:22px}.settings-profile-copy{min-width:0}.settings-profile-copy b{display:block;font-size:16px;overflow-wrap:anywhere}.settings-profile-copy small{display:block;color:var(--muted);overflow-wrap:anywhere}.settings-email{width:100%;max-width:520px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--muted)}.settings-card{border:1px solid var(--line);border-radius:16px;background:var(--panel);padding:17px;margin-bottom:12px}.settings-card h4{margin:0 0 4px;font-size:15px}.settings-card>p{margin:0 0 12px}.settings-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.settings-danger{border-color:rgba(255,113,139,.45)}.settings-check-list{display:grid;gap:8px}@media(max-width:600px){.settings-card{padding:14px}.settings-profile{align-items:flex-start}}\n        .aira-settings{color:#e7e5e4}\n        .aira-settings :is(h2,h3,h4,b,strong,label){color:#f4f4f5}\n        .aira-settings :is(p,small,.muted,.settings-profile-copy small){color:#a1a1aa}\n        .aira-settings .settings-card{background:#111114;border-color:#29292f;box-shadow:none}\n        .aira-settings .settings-nav button{background:#17171c;border-color:#303038;color:#d4d4d8}\n        .aira-settings .settings-nav button:hover,.aira-settings .settings-nav button:focus-visible{background:#222228;border-color:#8b5cf6;color:#fff}\n        .aira-settings .settings-avatar{background:#29243a;border-color:#454052;color:#e9ddff}\n        .aira-settings .settings-email{background:#0d0d10;border-color:#303038;color:#d4d4d8}\n        .aira-settings :is(input:not([type=checkbox]),select,textarea){background:#0d0d10;border-color:#303038;color:#f4f4f5;accent-color:#8b5cf6}\n        .aira-settings :is(input,select,textarea):focus-visible{outline:2px solid #8b5cf6;outline-offset:2px}\n        .aira-settings .settings-danger{border-color:#65343d}\n        .aira-settings .settings-actions a{color:#c4b5fd}\n        @media(prefers-reduced-motion:reduce){.aira-settings *{scroll-behavior:auto!important}}";
        document.head.appendChild(style);
      }

      const shell = el("div", "settings-shell aira-settings");
      const nav = el("nav", "settings-nav");
      nav.setAttribute("aria-label", "Settings sections");
      const section = (id, title, description) => {
        const wrap = el("section", "settings-section"); wrap.id = id;
        const head = el("div", "settings-section-head");
        head.append(el("h3", "", title), el("p", "", description));
        wrap.appendChild(head); return wrap;
      };
      const cardBox = (title, description, extraClass) => {
        const box = el("div", "settings-card" + (extraClass ? " " + extraClass : ""));
        box.append(el("h4", "", title));
        if (description) box.append(el("p", "muted small", description));
        return box;
      };
      [
        ["profile", "Profile"], ["personalization", "Personalization"],
        ["data-controls", "Data controls"], ["security", "Security"], ["about", "About & privacy"]
      ].forEach(([id, label]) => {
        nav.appendChild(button(label, "ghost small", () => {
          const target = document.getElementById("aira-settings-" + id);
          if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
        }));
      });

      const profileSection = section("aira-settings-profile", "Profile", "Your AIRA account identity and display name.");
      const profileCard = cardBox("Account profile", "Your sign-in email is used to identify your account.");
      const profileRow = el("div", "settings-profile");
      const avatar = el("div", "settings-avatar", Array.from((profile.name || profile.email || K.user() || "A").trim())[0]?.toUpperCase() || "A");
      if (profile.picture && /^https:\/\//i.test(profile.picture)) {
        const img = el("img", "settings-avatar");
        img.src = profile.picture; img.alt = "Profile photo"; img.referrerPolicy = "no-referrer";
        img.onerror = () => img.replaceWith(avatar);
        profileRow.appendChild(img);
      } else profileRow.appendChild(avatar);
      const identity = el("div", "settings-profile-copy");
      identity.append(el("b", "", profile.name || s.name || (K.user() || "").split("@")[0] || "AIRA user"),
        el("small", "", profile.email || K.user() || ""));
      profileRow.appendChild(identity);
      const name = input("text", { maxlength: "40", placeholder: "Your display name" });
      name.value = s.name || profile.name || "";
      const email = el("div", "settings-email", profile.email || K.user() || "Email unavailable");
      email.setAttribute("aria-label", "Account email");
      const profileStatus = status();
      profileCard.append(profileRow, field("Display name", name), field("Sign-in email", email),
        el("p", "muted small", "Your sign-in email cannot be changed from this screen."), profileStatus);
      const saveName = button("Save profile","primary");
      saveName.onclick = () => busy(saveName,"Saving...",async () => {
        const r = await call("/api/settings","PUT",{name:name.value});
        if (!r.ok) return say(profileStatus,r.data.error || "Could not save your name.",true);
        K.app().updateDisplayName?.(profile.email,r.data.settings.name);
        const saved = r.data.settings.name || profile.email || "AIRA user";
        identity.querySelector("b").textContent = saved;
        if (!avatar.querySelector("img")) avatar.textContent = Array.from(saved)[0].toUpperCase();
        say(profileStatus,"Profile saved.");
      });
      profileCard.append(saveName);
      profileSection.appendChild(profileCard);

      const personalSection = section("aira-settings-personalization", "Personalization", "Choose how AIRA remembers context and formats its replies.");
      const preferences = cardBox("Response preferences", "These preferences apply to new AI requests where supported.");
      const mode = select(modes.length ? modes : [["aira", "General"]], s.default_mode || "aira");
      const length = select([["concise", "Concise"], ["balanced", "Balanced"], ["detailed", "Detailed"]], s.answer_length || "balanced");
      const explanation = select([["simple", "Simple / beginner-friendly"], ["balanced", "Adaptive"], ["advanced", "Technical / advanced"]], s.explanation_style || "simple");
      const format = select([["automatic", "Automatic"], ["bullets", "Bullet points"], ["paragraphs", "Paragraphs"], ["steps", "Numbered steps"]], s.response_format || "automatic");
      const memory = input("checkbox"); memory.checked = s.memory_on !== false;
      const memoryLabel = el("label", "switch"); memoryLabel.append(memory, document.createTextNode(" Allow AIRA Memory to be used in chats"));
      const learning = input("checkbox"); learning.checked = s.feedback_learning === true;
      const learningLabel = el("label", "switch"); learningLabel.append(learning, document.createTextNode(" Allow anonymous answer-rating totals to help adapt replies"));
      const learningNote = el("p", "muted small", "Optional and off by default. AIRA uses thumbs-up/down totals by chat mode after at least 3 ratings. Message text, chat IDs and message positions are not stored with these ratings. Ratings are kept for up to 90 days.");
      const prefStatus = status(), save = button("Save preferences", "primary");
      save.addEventListener("click", () => busy(save, "Saving...", async () => {
        const result = await call("/api/settings", "PUT", {
          name: name.value, default_mode: mode.value, memory_on: memory.checked,
          feedback_learning: learning.checked, answer_length: length.value,
          explanation_style: explanation.value, response_format: format.value
        });
        if (!result.ok) { say(prefStatus, result.data.error || "Could not save preferences.", true); return; }
        K.app().updateDisplayName?.(profile.email,result.data.settings.name);
        K.app().setMode(mode.value);
        say(prefStatus, "Your preferences have been saved.");
        say(profileStatus, "Your profile name has been updated.");
        const title = profileSection.querySelector(".settings-profile-copy b");
        if (title) title.textContent = name.value.trim() || "AIRA user";
      }));
      preferences.append(field("Default mode for new chats", mode),
        field("Answer length", length), field("Explanation style", explanation),
        field("Response format", format), memoryLabel, learningLabel, learningNote, save, prefStatus);
      personalSection.appendChild(preferences);

      const dataSection = section("aira-settings-data-controls", "Data controls", "Review, export or clear information using the controls AIRA currently supports.");
      const exportCard = cardBox("Export your data", "Download the account data currently available through AIRA's export endpoint.");
      const exportLink = el("a", "ghost linkbtn", "Download my data (JSON)");
      exportLink.href = "/api/export"; exportLink.download = "aira-my-data.json";
      const exportActions = el("div", "settings-actions"); exportActions.appendChild(exportLink); exportCard.appendChild(exportActions);
      const localCard = cardBox("Current browser chat", "Start a new chat to clear the current conversation from the active chat view. Other saved chats are not deleted by this action.");
      localCard.appendChild(button("Start a new chat", "ghost", () => { K.app().newChat(); toast("New chat started."); }));
      const accountCard = cardBox("Account deletion", "Deleting your account removes its saved account data. Feedback text may be retained without your account identifiers.", "settings-danger");
      accountCard.appendChild(button("Open account and deletion options", "danger", () => document.querySelector("#accountBtn").click()));
      dataSection.append(exportCard, localCard, accountCard);

      const securitySection = section("aira-settings-security", "Security", "Review account protection and manage active sessions.");
      const securityCard = cardBox("Security center", "The status below is read from AIRA's server.");
      const posture = await call("/api/security/status");
      const checks = el("div", "settings-check-list");
      const addCheck = (label, detail, active) => {
        const item = el("div", "security-check");
        const dot = el("span", active ? "security-dot is-on" : "security-dot");
        dot.setAttribute("aria-hidden", "true");
        const copy = el("div", "security-check-copy");
        copy.append(el("b", "", label), el("p", "muted small", detail));
        item.append(dot, copy); checks.appendChild(item);
      };
      if (!posture.ok) {
        addCheck("Security status unavailable", posture.data.error || "Could not load your account security status.", false);
      } else {
        const p = posture.data;
        addCheck("Secure account sessions",
          "HttpOnly: " + (p.session_cookie.httponly ? "Yes" : "No") +
          " · Secure: " + (p.session_cookie.secure ? "Yes" : "No") +
          " · SameSite: " + p.session_cookie.same_site,
          !!(p.session_cookie.httponly && p.session_cookie.secure));
        addCheck("Failed-login protection",
          p.failed_login_lockout.enabled ? "Temporary pause after " + p.failed_login_lockout.threshold + " failed attempts within 15 minutes." : "Not enabled.",
          !!p.failed_login_lockout.enabled);
        addCheck("Cross-site request checks", p.cross_site_write_checks ? "Cross-site browser writes are rejected." : "Not enabled.", !!p.cross_site_write_checks);
        addCheck("Security response headers", p.security_headers ? "Content Security Policy and browser security headers are active." : "Not enabled.", !!p.security_headers);
        addCheck("Request size limit", p.request_size_limit_bytes ? "Maximum request size: " + Math.round(p.request_size_limit_bytes / 1024 / 1024) + " MB." : "No request size limit reported.", !!p.request_size_limit_bytes);
        addCheck("Cloudflare Turnstile", p.turnstile_enabled ? "Bot verification is enabled on authentication endpoints." : "Not enabled. It requires both Turnstile keys in deployment settings.", !!p.turnstile_enabled);
        addCheck("Active sessions", "Your account currently has " + p.session_count + " active session(s).", true);
      }
      const sessionStatus = status();
      const revoke = button("Sign out all devices", "danger", async () => {
        if (!confirm("Sign out AIRA on every device, including this one? You will need to log in again.")) return;
        revoke.disabled = true; revoke.textContent = "Signing out...";
        const result = await call("/api/logout-all", "POST", {});
        if (!result.ok) {
          revoke.disabled = false; revoke.textContent = "Sign out all devices";
          say(sessionStatus, result.data.error || "Could not sign out all devices. Try again.", true); return;
        }
        say(sessionStatus, "All sessions revoked. Redirecting to sign in...");
        window.location.replace("/login?notice=signed-out-all");
      });
      securityCard.append(checks, revoke, sessionStatus,
        el("p", "muted small", "AIRA never displays session tokens or private security keys in Settings."));
      securitySection.appendChild(securityCard);

      const aboutSection = section("aira-settings-about", "About & privacy", "Understand how AIRA handles your information.");
      const aboutCard = cardBox("Privacy and data practices", "Read what is stored, what is sent to external services, and which controls are available.");
      const privacyLink = el("a", "ghost linkbtn", "Read AIRA Privacy Policy"); privacyLink.href = "/privacy";
      const aboutActions = el("div", "settings-actions"); aboutActions.appendChild(privacyLink); aboutCard.appendChild(aboutActions);
      aboutSection.appendChild(aboutCard);

      shell.append(nav, profileSection, personalSection, dataSection, securitySection, aboutSection);
      root.appendChild(shell);
    },
  };

  // ====================== Pro / Subscription ======================
  V.pro = {
    mount() {},
    async show(root) {
      root.replaceChildren();
      pageHead(root, "Pro / Subscription", "Aira is free to use. A paid plan is not on sale yet.");
      let cfg = {};
      try { cfg = await (await fetch("/api/config")).json(); } catch (e) { /* show without numbers */ }
      const free = card("Your plan: Free");
      const ul = el("ul", "caps");
      [["Messages per day, guests", cfg.perDay], ["Messages per day, logged in", cfg.userPerDay], ["Projects per account", cfg.maxProjects]].forEach(([l, v]) => {
        const li = el("li", "on"); li.appendChild(el("span", "dot")); li.appendChild(el("span", "", l)); li.appendChild(el("em", "", v === undefined ? "-" : String(v))); ul.appendChild(li);
      });
      free.appendChild(ul);
      const note = card("About Pro", "Higher daily limits are planned for a future paid plan. No payment system is connected, so nothing can be bought or charged on this website right now. If you want Pro when it launches, leave your contact below and the owner can reach out.");
      const contact = input("text", { maxlength: "100", placeholder: "Your email or phone number" }), why = textarea(2, { maxlength: "300", placeholder: "What would you use Pro for? (optional)" }), msg = status(), go = button("Tell me when Pro is ready", "primary");
      go.addEventListener("click", () => busy(go, "Sending...", async () => {
        const r = await call("/api/pro-interest", "POST", { contact: contact.value, note: why.value });
        say(msg, r.ok ? "Thank you! The owner has your request." : (r.data.error || "Could not send."), !r.ok); if (r.ok) { contact.value = ""; why.value = ""; }
      }));
      note.append(field("Contact", contact), field("Note", why), go, msg);
      root.append(free, note);
    },
  };
})();
