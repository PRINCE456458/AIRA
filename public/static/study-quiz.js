// All work-in-progress stays in this view. Never queue requests after sign-out.
(() => {
  "use strict";
  const K = window.AiraKit;
  const { el, button, field, select, textarea, call, say, download } = K;
  const actions = (...nodes) => {
    const row = el("div", "personal-actions");
    row.append(...nodes);
    return row;
  };
  function accuracy(right, attempts) {
    return attempts ? Math.round(100 * right / attempts) + "% accuracy" : "No attempts yet";
  }
  function breakdown(topics, today) {
    const groups = new Map();
    for (const t of topics) {
      if (!groups.has(t.subject)) groups.set(t.subject, {count:0, done:0, weak:0, due:0, correct:0, attempts:0});
      const s = groups.get(t.subject);
      s.count++;
      s.done += Number(t.done);
      s.weak += Number(t.weak);
      s.due += Number(t.due <= today);
      s.correct += t.correct;
      s.attempts += t.attempts;
    }
    const box = el("details", "study-breakdown");
    box.append(el("summary", "", "Subject progress · " + groups.size));
    for (const [subject, s] of groups) {
      const line = el("div", "study-stat");
      const bar = el("progress");
      bar.max = s.count;
      bar.value = s.done;
      bar.setAttribute("aria-label", subject + " completion");
      line.append(el("b", "", subject), bar, el("small", "",
        s.done + "/" + s.count + " complete · " + s.due + " due · " +
        s.weak + " weak · " + accuracy(s.correct, s.attempts)));
      box.append(line);
    }
    return box;
  }

  function paper(items) {
    if (!confirm("Download these questions and the answer key as an unencrypted file on this device?")) return;
    const doc = document.implementation.createHTMLDocument("AIRA · Practice paper");
    const meta = el("meta");
    meta.httpEquiv = "Content-Security-Policy";
    meta.content = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
    const view = el("meta");
    view.name = "viewport";
    view.content = "width=device-width, initial-scale=1";
    doc.head.append(meta, view, el("style", "", [
      "body{font:17px/1.55 system-ui;max-width:44rem;margin:auto;padding:5%;overflow-wrap:anywhere;color:#29231b}",
      "article{break-inside:avoid;border-top:1px solid #ccc;padding:1rem 0}p{white-space:pre-wrap}",
      "summary{cursor:pointer;font-weight:bold}main p{padding-bottom:3rem;border-bottom:1px dashed #bbb}",
      "@page{margin:16mm}@media print{body{padding:0;font-size:12pt}details{break-before:page}}"
    ].join("")));
    const questions = el("main"), key = el("details");
    key.append(el("summary", "", "Answer key / Jawab dekho"));
    items.forEach((item, i) => {
      const heading = (i + 1) + ". " + item.subject + " · " + item.topic;
      const q = el("article"), a = el("article");
      q.append(el("b", "", heading), el("p", "", item.question));
      a.append(el("b", "", heading), el("p", "", item.answer));
      if (item.hint) a.append(el("p", "", item.hint));
      questions.append(q);
      key.append(a);
    });
    doc.body.append(el("h1", "", "AIRA · Practice paper"), el("p", "",
      items.length + " questions. Answer on paper. Open the answer key at the end to include it when printing. This copy stays offline."), questions, key);
    download("AIRA-practice.html", '<!doctype html><meta charset="utf-8">' + doc.documentElement.outerHTML, "text/html;charset=utf-8");
  }

  function session(host, items, onClose) {
    const drafts = items.map(() => "");
    const flags = new Set();
    let index = 0, sending = false, saved = false;
    const heading = el("h3", "", "Practice quiz");
    const progress = el("progress");
    progress.max = items.length;
    progress.setAttribute("aria-label", "Answers filled");
    const state = el("small"), nav = el("div", "study-steps"), body = el("div");
    const message = K.status();
    const save = button("Check & save", "primary", submit);
    const local = button("Check on device", "ghost", () => {
      if (sending || saved || !complete()) return;
      const clean = s => s.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu, " ");
      results(items.map((t, i) => ({id:t.id, matched:clean(drafts[i]) === clean(t.answer)})), false);
    });
    const cancel = button("Exit quiz", "ghost", () => {
      if (!sending && (!drafts.some(v => v.trim()) || confirm("Leave this quiz? Answers in this tab will be lost."))) onClose();
    });
    const steps = items.map((_, i) => button(String(i + 1), "ghost", () => show(i)));
    nav.append(...steps);
    host.replaceChildren(heading, progress, state, nav, body, message,
      actions(save, local, cancel), el("small", "muted",
        "Check & save updates your review dates. Check on device works offline and never saves scores. Both compare short answers with your key, ignoring case and extra spaces. Answers disappear when you leave this view."));
    function refresh() {
      const count = drafts.filter(v => v.trim()).length;
      progress.value = count;
      state.textContent = count + "/" + items.length + " answered · " + flags.size + " flagged";
      steps.forEach((step, i) => {
        const flag = flags.has(i), done = Boolean(drafts[i].trim());
        step.textContent = String(i+1) + (flag ? " ⚑" : done ? " ✓" : "");
        step.setAttribute("aria-label", "Question " + (i+1) + (done ? ", answered" : ", blank") + (flag ? ", flagged" : ""));
        step.setAttribute("aria-current", i === index ? "step" : "false");
      });
    }
    function show(i) {
      if (sending || saved) return;
      index = i;
      const t = items[i];
      const response = textarea(2, {maxlength:1000, autocomplete:"off", spellcheck:"false"});
      response.value = drafts[i];
      response.oninput = () => {
        drafts[i] = response.value;
        if (message.dataset.missing === String(i) && response.value.trim()) {
          delete message.dataset.missing;
          say(message, "");
        }
        refresh();
      };
      const back = button("Back", "ghost", () => show(i-1));
      back.disabled = i === 0;
      const flag = button(flags.has(i) ? "Unflag" : "Flag", "ghost", () => {
        if (flags.has(i)) flags.delete(i); else flags.add(i);
        flag.textContent = flags.has(i) ? "Unflag" : "Flag";
        refresh();
      });
      const next = button("Next", "ghost", () => show(i+1));
      next.disabled = i === items.length - 1;
      body.replaceChildren(el("small", "", (i+1) + " of " + items.length + " · " + t.subject + " · " + t.topic),
        field(t.question, response), actions(back, flag, next));
      refresh();
      response.focus();
    }
    function complete() {
      const missing = drafts.findIndex(s => !s.trim());
      if (missing === -1) return true;
      show(missing);
      message.dataset.missing = String(missing);
      say(message, "Answer question " + (missing+1) + " before checking.", true);
      return false;
    }
    async function submit() {
      if (sending || saved || !complete()) return;
      delete message.dataset.missing;
      if (!navigator.onLine) return say(message, "Offline. Keep this tab open to save later or check on device now.", true);
      sending = true;
      host.inert = true;
      save.textContent = "Checking…";
      try {
        const answers = items.map(({id, revision}, i) => ({id, revision, response:drafts[i]}));
        const r = await call("/api/study/quiz", "POST", {answers});
        if (!host.isConnected) return;
        if (!r.ok || !Array.isArray(r.data?.results) || r.data.results.length !== items.length) {
          if (r.status === 409) save.disabled = true;
          say(message, (r.data?.error || "Save unconfirmed. Check your progress.") +
            " Your answers are still here. You can check on device.", true);
          return;
        }
        saved = true;
        results(r.data.results, true);
      } finally {
        host.inert = false;
        sending = false;
        save.textContent = "Check & save";
      }
    }
    function results(grades, online) {
      const missed = [], marked = [];
      const count = grades.filter(g => g.matched).length;
      const title = el("h3", "", count + "/" + items.length + " correct");
      title.tabIndex = -1;
      host.replaceChildren(title, el("p", "", online ? "Saved · Review dates updated" :
        "Device practice only · No scores saved. Local case matching may differ for some languages."));
      const list = el("div");
      grades.forEach((g, i) => {
        const t = items[i];
        const next = {...t, revision:g.revision || t.revision};
        if (!g.matched) missed.push(next);
        if (flags.has(i)) marked.push(next);
        const row = el("details");
        row.open = !g.matched;
        row.append(el("summary", "", (g.matched ? "Correct" : "Revise") + " · " + t.subject + " · " + t.topic + (flags.has(i) ? " ⚑" : "")),
          el("p", "", t.question), el("p", "", "Your answer · " + drafts[i]), el("p", "", "Answer key · " + t.answer));
        if (t.hint || t.notes) row.append(el("p", "", [t.hint, t.notes].filter(Boolean).join("\n")));
        if (online) row.append(el("small", "", "Next review · " + g.due));
        list.append(row);
      });
      const menu = actions();
      if (missed.length) menu.append(button("Retry missed (" + missed.length + ")", "primary", () => session(host, missed, onClose)));
      if (marked.length) menu.append(button("Review flagged (" + marked.length + ")", "ghost", () => session(host, marked, onClose)));
      menu.append(button("Back to syllabus", "ghost", onClose));
      host.append(menu, list);
      host.inert = false;
      title.focus();
    }
    show(0);
  }
  function setup(board, start) {
    const topics = board.topics, today = board.today;
    const panel = el("section", "study-setup");
    const subjects = [...new Set(topics.map(t => t.subject))];
    const subject = select([["","All subjects"], ...subjects.map(x => [x, x])]);
    const mode = select([["mix","Mixed review"],["due","Due now"],["weak","Weak topics"],["new","Never tried"]]);
    const limit = select(["5","10","15","20","30"]);
    const info = el("small");
    info.setAttribute("role", "status");
    const launch = button("Start quiz", "primary", () => start(pick()));
    const print = button("Download practice paper", "ghost", () => paper(pick()));
    const grid = el("div", "personal-grid");
    grid.append(field("Quiz subject", subject), field("Practice mode", mode), field("Max questions", limit));
    function eligible() {
      return topics.filter(t => (!subject.value || t.subject === subject.value) &&
        (mode.value === "mix" || (mode.value === "due" && t.due <= today) ||
        (mode.value === "weak" && t.weak) || (mode.value === "new" && !t.attempts)));
    }
    function pick() {
      const list = eligible();
      // Shuffle tied priorities so large decks don't repeatedly show the same prefix.
      for (let i = list.length-1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i+1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      const rank = x => x.weak ? 0 : x.due <= today ? 1 : 2;
      return list.sort((a,b) => rank(a) - rank(b) || a.due.localeCompare(b.due)).slice(0, Number(limit.value));
    }
    function update() {
      const n = eligible().length;
      launch.disabled = print.disabled = !n;
      info.textContent = n ? Math.min(n, Number(limit.value)) + " of " + n + " selected · Weak topics first, then due dates" :
        "No matching topics. Try mixed review.";
    }
    for (const f of [subject, mode, limit]) f.onchange = update;
    update();
    panel.append(breakdown(topics, today), el("h3", "", "Practice quiz"), grid, info, actions(launch, print));
    return panel;
  }
  window.AiraStudyQuiz = {setup, session};
})();
