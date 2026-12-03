(() => {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  const STORE = "aira_chat_v2";
  const PREFS = "aira_prefs_v1";
  const KEEP = 40;

  const chat = $("#chat"), welcome = $("#welcome"), form = $("#form"), input = $("#input");
  const sendBtn = $("#send"), stopBtn = $("#stop"), leftEl = $("#left");
  const modeSel = $("#mode"), searchOn = $("#searchOn"), searchWrap = $("#searchWrap");
  const attachBtn = $("#attachBtn"), fileInput = $("#fileInput"), thumbWrap = $("#thumbWrap"), thumb = $("#thumb");

  let messages = [];
  let chatTitle = "";
  let chatId = newId();
  let chatProject = null;     // id of the project this chat belongs to (logged-in only)
  let busy = false, controller = null, pinned = true;
  let user = null;            // email when logged in
  let attached = null;        // data URL of the photo waiting to be sent
  let features = { search: false, image: false };
  let perDay = 40, userPerDay = 80;

  function newId() {
    const a = new Uint8Array(8);
    crypto.getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  // ---------- small helpers ----------
  async function api(path, method, body) {
    try {
      const res = await fetch(path, {
        method: method || "GET",
        headers: body ? { "Content-Type": "application/json" } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data };
    } catch (e) {
      return { ok: false, status: 0, data: { error: "Could not reach the server. Check your internet." } };
    }
  }
  function readPrefs() { try { return JSON.parse(localStorage.getItem(PREFS) || "{}") || {}; } catch (e) { return {}; } }
  function writePrefs(p) { try { localStorage.setItem(PREFS, JSON.stringify(p)); } catch (e) { /* ignore */ } }

  // ---------- saved appearance ----------
  const themeButton = $("#themeToggle");
  function applyTheme(theme) {
    const light = theme === "light";
    document.body.dataset.theme = light ? "light" : "dark";
    themeButton.textContent = light ? "☾" : "☼";
    themeButton.setAttribute("aria-label", light ? "Switch to dark theme" : "Switch to light theme");
  }
  let savedTheme = "dark";
  try { savedTheme = localStorage.getItem("aira_theme_v1") === "light" ? "light" : "dark"; } catch (e) { /* storage may be blocked */ }
  applyTheme(savedTheme);
  themeButton.addEventListener("click", () => {
    const next = document.body.dataset.theme === "light" ? "dark" : "light";
    applyTheme(next);
    try { localStorage.setItem("aira_theme_v1", next); } catch (e) { /* storage may be blocked */ }
  });

  // ---------- local copy of the current chat ----------
  function loadLocal() {
    try {
      const d = JSON.parse(localStorage.getItem(STORE) || "null");
      if (d && Array.isArray(d.messages)) {
        const ok = d.messages.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string");
        return { id: /^[a-f0-9]{8,32}$/.test(d.id || "") ? d.id : newId(), title: typeof d.title === "string" ? d.title.slice(0, 60) : "", mode: d.mode, messages: ok, project: /^[a-f0-9]{16}$/.test(d.project || "") ? d.project : null };
      }
    } catch (e) { /* storage may be blocked */ }
    return null;
  }
  function saveLocal() {
    try { localStorage.setItem(STORE, JSON.stringify({ id: chatId, title: chatTitle, mode: modeSel.value, project: chatProject, messages: messages.slice(-KEEP) })); } catch (e) { /* ignore */ }
  }

  // ---------- safe Markdown rendering ----------
  const escapeHtml = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  function inline(raw) {
    let html = escapeHtml(raw);
    html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    html = html.replace(/(^|[\s(])(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g,
      '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
    html = html.replace(/\x60([^\x60\n]+)\x60/g, "<code>$1</code>");
    html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
    html = html.replace(/(^|[^\w])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>");
    return html;
  }

  function highlightCode(code, lang) {
    const safe = escapeHtml(code);
    const language = (lang || "").toLowerCase();
    if (["html", "htm", "xml"].includes(language)) {
      return safe
        .replace(/(&lt;!--.*?--&gt;)/gs, '<span class="tok-comment">$1</span>')
        .replace(/(&lt;\/?[\w:-]+)([\s\S]*?)(&gt;)/g, '<span class="tok-tag">$1</span>$2<span class="tok-tag">$3</span>')
        .replace(/("[^"]*"|'[^']*')/g, '<span class="tok-string">$1</span>');
    }
    const words = language === "python"
      ? "False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield"
      : "break case catch class const continue default do else export extends false finally for function if import in let new null return static super switch this throw true try typeof var void while async await public private protected int float double char bool string struct include define using namespace";
    const keywords = new Set(words.split(/\s+/));
    const token = /(\/\/[^\n]*|#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\x60(?:\\.|[^\x60\\])*\x60)|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$]*\b/g;
    const source = String(code || "");
    let output = "", last = 0;
    for (const part of source.matchAll(token)) {
      output += escapeHtml(source.slice(last, part.index));
      const match = part[0], comment = part[1], string = part[2], encoded = escapeHtml(match);
      if (comment) output += '<span class="tok-comment">' + encoded + '</span>';
      else if (string) output += '<span class="tok-string">' + encoded + '</span>';
      else if (/^\d/.test(match)) output += '<span class="tok-number">' + encoded + '</span>';
      else if (keywords.has(match)) output += '<span class="tok-keyword">' + encoded + '</span>';
      else output += encoded;
      last = part.index + match.length;
    }
    return output + escapeHtml(source.slice(last));
  }

  function format(text) {
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    let html = "", paragraph = [], i = 0;
    const flush = () => {
      if (paragraph.length) {
        html += "<p>" + paragraph.map(inline).join("<br>") + "</p>";
        paragraph = [];
      }
    };
    const cells = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((v) => v.trim());
    const tableRule = (line) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
    while (i < lines.length) {
      const line = lines[i];
      if (/^\s*$/.test(line)) { flush(); i++; continue; }
      if (/^\x60{3}/.test(line.trim())) {
        flush();
        const lang = line.trim().slice(3).trim().split(/\s+/)[0].toLowerCase();
        const code = [];
        i++;
        while (i < lines.length && !/^\x60{3}/.test(lines[i].trim())) code.push(lines[i++]);
        if (i < lines.length) i++;
        const body = code.join("\n");
        const isHtml = ["html", "htm"].includes(lang) || /^\s*<!doctype html|^\s*<html/i.test(body);
        html += '<div class="codeblock"><div class="cbtn"><span>' + escapeHtml(lang || "code") + '</span><button class="copy" type="button">Copy</button>' +
          (isHtml ? '<button class="prev" type="button">Preview</button><button class="dl" type="button">Download</button>' : "") +
          "</div><pre><code>" + highlightCode(body, lang) + "</code></pre></div>";
        continue;
      }
      const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+)$/);
      if (heading) { flush(); const level = heading[1].length; html += "<h" + level + ">" + inline(heading[2].replace(/\s+#+\s*$/, "")) + "</h" + level + ">"; i++; continue; }
      if (/^\s*(---+|___+|\*\*\*+)\s*$/.test(line)) { flush(); html += "<hr>"; i++; continue; }
      if (i + 1 < lines.length && line.includes("|") && tableRule(lines[i + 1])) {
        flush();
        const headers = cells(line), rows = [];
        i += 2;
        while (i < lines.length && lines[i].includes("|") && lines[i].trim()) rows.push(cells(lines[i++]));
        html += "<div class=\"md-table-wrap\"><table><thead><tr>" +
          headers.map((c) => "<th>" + inline(c) + "</th>").join("") +
          "</tr></thead><tbody>" +
          rows.map((r) => "<tr>" + headers.map((_, j) => "<td>" + inline(r[j] || "") + "</td>").join("") + "</tr>").join("") +
          "</tbody></table></div>";
        continue;
      }
      if (/^\s*>/.test(line)) {
        flush(); const quote = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ""));
        html += "<blockquote>" + quote.map(inline).join("<br>") + "</blockquote>"; continue;
      }
      if (/^\s*[-*+]\s+/.test(line)) {
        flush(); const items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*+]\s+/, ""));
        html += "<ul>" + items.map((v) => "<li>" + inline(v) + "</li>").join("") + "</ul>"; continue;
      }
      if (/^\s*\d+[.)]\s+/.test(line)) {
        flush(); const items = [];
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ""));
        html += "<ol>" + items.map((v) => "<li>" + inline(v) + "</li>").join("") + "</ol>"; continue;
      }
      paragraph.push(line); i++;
    }
    flush();
    return html;
  }

  // ---------- drawing ----------
  function scrollDown(force) { if (force || pinned) chat.scrollTop = chat.scrollHeight; }
  chat.addEventListener("scroll", () => { pinned = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80; });

  function addMessage(role, text, extra, pic) {
    welcome.hidden = true;
    const row = document.createElement("div");
    row.className = "msg " + (role === "user" ? "user" : "bot") + (extra ? " " + extra : "");
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    if (role === "user") {
      if (pic) { const img = document.createElement("img"); img.className = "pic"; img.alt = "Your photo"; img.src = pic; bubble.appendChild(img); }
      bubble.appendChild(document.createTextNode(text));
    } else { bubble.innerHTML = format(text); }
    row.appendChild(bubble);
    if (role !== "user") {
      const copy = document.createElement("button");
      copy.type = "button"; copy.className = "copyall"; copy.textContent = "Copy answer";
      copy.addEventListener("click", async () => {
        const clone = bubble.cloneNode(true);
        clone.querySelectorAll(".cbtn").forEach((n) => n.remove());
        try { await navigator.clipboard.writeText(clone.textContent.trim()); copy.textContent = "Copied"; } catch (e) { copy.textContent = "Could not copy"; }
        setTimeout(() => { copy.textContent = "Copy answer"; }, 1500);
      });
      row.appendChild(copy);
    }
    chat.appendChild(row);
    scrollDown(true);
    return bubble;
  }

  async function rateAnswer(index, rating, button) {
    if (!messages[index] || messages[index].role !== "assistant") return;
    button.disabled = true;
    const r = await api("/api/message-feedback", "POST", {
      rating, chat_id: chatId, message_index: index, message_preview: messages[index].content.slice(0, 240)
    });
    button.disabled = false;
    if (!r.ok) { button.title = r.data.error || "Could not send feedback"; return; }
    button.parentElement.querySelectorAll("[data-rating]").forEach((b) => b.classList.toggle("active", Number(b.dataset.rating) === rating));
    button.title = "Thanks for the feedback";
  }

  async function regenerateAt(index) {
    if (busy || !messages[index] || messages[index].role !== "assistant") return;
    let userIndex = index - 1;
    while (userIndex >= 0 && messages[userIndex].role !== "user") userIndex--;
    if (userIndex < 0) return;
    const prompt = messages[userIndex].content || "";
    if (prompt.startsWith("(photo)")) {
      alert("Photo answers cannot be regenerated after the original photo has left the composer. Please attach the photo again.");
      return;
    }
    if (!confirm("Regenerate this answer? Later messages in this chat will be removed.")) return;
    messages = messages.slice(0, userIndex);
    saveLocal();
    showAll();
    await ask(prompt);
  }

  function attachAnswerActions(bubble, index) {
    if (!bubble || !bubble.parentElement || bubble.parentElement.querySelector(".message-actions")) return;
    const row = bubble.parentElement, actions = document.createElement("div");
    actions.className = "message-actions";
    const regen = document.createElement("button");
    regen.type = "button"; regen.className = "msg-action"; regen.textContent = "Regenerate";
    regen.disabled = !messages[index - 1] || messages[index - 1].role !== "user" || messages[index - 1].content.startsWith("(photo)");
    regen.addEventListener("click", () => regenerateAt(index));
    const up = document.createElement("button");
    up.type = "button"; up.className = "msg-action"; up.dataset.rating = "1"; up.textContent = "👍";
    up.setAttribute("aria-label", "Helpful answer");
    up.addEventListener("click", () => rateAnswer(index, 1, up));
    const down = document.createElement("button");
    down.type = "button"; down.className = "msg-action"; down.dataset.rating = "-1"; down.textContent = "👎";
    down.setAttribute("aria-label", "Not helpful");
    down.addEventListener("click", () => rateAnswer(index, -1, down));
    actions.append(regen, up, down);
    row.appendChild(actions);
  }

  function showAll() {
    chat.querySelectorAll(".msg").forEach((el) => el.remove());
    welcome.hidden = messages.length > 0;
    messages.forEach((m, index) => {
      const bubble = addMessage(m.role, m.content);
      if (m.role === "assistant") attachAnswerActions(bubble, index);
    });
    if (messages.length) scrollDown(true); else chat.scrollTop = 0;
    markCurrent();
  }

  // copy / preview / download buttons inside code blocks
  const previewDialog = $("#previewDialog"), pvHolder = $("#pvHolder");
  chat.addEventListener("click", async (event) => {
    const button = event.target.closest(".cbtn button");
    if (!button) return;
    const code = button.closest(".codeblock").querySelector("code").textContent;
    if (button.classList.contains("copy")) {
      const done = () => { button.textContent = "Copied"; setTimeout(() => { button.textContent = "Copy"; }, 1500); };
      if (navigator.clipboard) navigator.clipboard.writeText(code).then(done, () => {}); else done();
    } else if (button.classList.contains("dl")) {
      const url = URL.createObjectURL(new Blob([code], { type: "text/html" }));
      const a = document.createElement("a");
      a.href = url; a.download = "aira-website.html";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } else if (button.classList.contains("prev")) {
      button.disabled = true;
      const r = await api("/api/preview", "POST", { html: code });
      button.disabled = false;
      if (!r.ok) { alert(r.data.error || "Could not make a preview."); return; }
      pvHolder.replaceChildren();
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox", "allow-scripts allow-modals");
      frame.title = "Website preview";
      frame.src = r.data.url;
      pvHolder.appendChild(frame);
      if (typeof previewDialog.showModal === "function") previewDialog.showModal(); else previewDialog.setAttribute("open", "");
    }
  });
  $("#pvClose").addEventListener("click", () => previewDialog.close());
  previewDialog.addEventListener("close", () => pvHolder.replaceChildren());

  function setBusy(flag) { busy = flag; sendBtn.hidden = flag; stopBtn.hidden = !flag; }
  function autosize() { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 160) + "px"; }
  input.addEventListener("input", autosize);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  });

  function notify() { document.dispatchEvent(new Event("aira:update")); }
  function leftText(n) { leftEl.textContent = n + " messages left today."; notify(); }

  // ---------- modes, search toggle ----------
  function updatePlaceholder() {
    input.placeholder = modeSel.value === "builder" ? "Describe the website you want..." : "Message Aira...";
  }
  modeSel.addEventListener("change", () => {
    const p = readPrefs(); p.mode = modeSel.value; writePrefs(p);
    updatePlaceholder(); saveLocal();
  });
  searchOn.addEventListener("change", () => { const p = readPrefs(); p.search = searchOn.checked; writePrefs(p); });

  // ---------- photo attach ----------
  attachBtn.addEventListener("click", () => fileInput.click());
  function clearPhoto() { attached = null; thumbWrap.hidden = true; thumb.removeAttribute("src"); fileInput.value = ""; }
  $("#thumbX").addEventListener("click", clearPhoto);
  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 20 * 1024 * 1024) { alert("Please choose a photo under 20 MB."); clearPhoto(); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const g = canvas.getContext("2d");
        g.fillStyle = "#fff"; g.fillRect(0, 0, canvas.width, canvas.height);
        g.drawImage(img, 0, 0, canvas.width, canvas.height);
        let q = 0.82, url = canvas.toDataURL("image/jpeg", q);
        while (url.length > 1900000 && q > 0.3) { q -= 0.12; url = canvas.toDataURL("image/jpeg", q); }
        attached = url; thumb.src = url; thumbWrap.hidden = false;
      };
      img.onerror = () => { alert("That picture could not be opened."); clearPhoto(); };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  // ---------- sending ----------
  async function ask(text) {
    if (busy) return;
    text = text.trim();
    const photo = attached;
    if (!text && !photo) return;
    const shown = (photo ? "(photo) " : "") + (text || "Describe this photo.");
    messages.push({ role: "user", content: shown });
    if (!chatTitle) chatTitle = makeChatTitle(shown);
    const sendList = messages.slice(-12).map((m) => ({ role: m.role, content: m.content }));
    sendList[sendList.length - 1].content = text;   // the server gets the real text; the photo goes separately
    addMessage("user", text || "Describe this photo.", null, photo);
    input.value = ""; autosize(); clearPhoto(); pinned = true;

    const answerIndex = messages.length;
    const bubble = addMessage("assistant", "");
    bubble.innerHTML = '<span class="dots"><span></span><span></span><span></span></span>';
    setBusy(true);
    controller = new AbortController();
    let answer = "";
    try {
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ messages: sendList, mode: modeSel.value, search: searchOn.checked && features.search, image: photo || undefined, project_id: chatProject || undefined }),
      });
      const left = res.headers.get("X-Messages-Left");
      if (left !== null) leftText(left);
      if (!res.ok) {
        let reason = "Something went wrong. Please try again.";
        try { reason = (await res.json()).error || reason; } catch (e) { /* not JSON */ }
        if (res.status === 404 && chatProject) { chatProject = null; saveLocal(); notify(); reason = "That project is no longer available, so this chat is now outside any project. Please send your message again."; }
        bubble.parentElement.classList.add("error");
        bubble.textContent = reason;
        messages.pop();
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8");
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        bubble.innerHTML = format(answer);
        scrollDown(false);
      }
      answer += decoder.decode();
      bubble.innerHTML = format(answer);
      if (answer.startsWith("⚠")) { bubble.parentElement.classList.add("error"); messages.pop(); }
      else {
        messages.push({ role: "assistant", content: answer });
        attachAnswerActions(bubble, answerIndex);
      }
    } catch (error) {
      if (error.name === "AbortError") {
        if (answer) {
          bubble.innerHTML = format(answer);
          messages.push({ role: "assistant", content: answer });
          attachAnswerActions(bubble, answerIndex);
        }
        else { bubble.parentElement.remove(); messages.pop(); }
      } else {
        bubble.parentElement.classList.add("error");
        bubble.textContent = "Could not reach Aira. Check your internet and try again.";
        messages.pop();
      }
    } finally {
      setBusy(false); controller = null; saveLocal(); saveRemote(); input.focus(); notify();
    }
  }
  form.addEventListener("submit", (e) => { e.preventDefault(); ask(input.value); });
  stopBtn.addEventListener("click", () => { if (controller) controller.abort(); });
  $("#chips").addEventListener("click", (e) => { const c = e.target.closest(".chip"); if (c) ask(c.textContent); });

  function newChat() {
    if (busy && controller) controller.abort();
    chatId = newId(); chatTitle = ""; chatProject = null; messages = []; clearPhoto(); saveLocal(); showAll(); closeDrawer(); input.focus(); notify();
  }
  $("#newChat").addEventListener("click", newChat);
  $("#drawerNew").addEventListener("click", newChat);

  // ---------- saved chats (logged-in only) ----------
  const drawer = $("#drawer"), scrim = $("#scrim"), chatList = $("#chatList"), drawerGuest = $("#drawerGuest");
  let savedChats = [];
  let chatFilter = null;      // search results shown in the drawer (null = show all saved chats)
  function openDrawer() { drawer.hidden = false; scrim.hidden = false; }
  function closeDrawer() { drawer.hidden = true; scrim.hidden = true; }
  $("#menuBtn").addEventListener("click", openDrawer);
  $("#drawerClose").addEventListener("click", closeDrawer);
  scrim.addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });

  function markCurrent() {
    chatList.querySelectorAll(".open").forEach((b) => b.classList.toggle("current", b.dataset.id === chatId));
  }
  function drawList() {
    chatList.replaceChildren();
    drawerGuest.hidden = !!user;
    $("#chatSearch").hidden = !user;
    (chatFilter || savedChats).forEach((c) => {
      const li = document.createElement("li");
      const open = document.createElement("button");
      open.className = "open"; open.type = "button"; open.dataset.id = c.id; open.textContent = c.title;
      open.addEventListener("click", () => openSaved(c.id));
      const rename = document.createElement("button");
      rename.className = "rename"; rename.type = "button"; rename.textContent = "✎"; rename.setAttribute("aria-label", "Rename chat");
      rename.addEventListener("click", () => renameSaved(c.id, c.title));
      const del = document.createElement("button");
      del.className = "del"; del.type = "button"; del.textContent = "×"; del.setAttribute("aria-label", "Delete chat");
      del.addEventListener("click", () => removeSaved(c.id));
      li.append(open, rename, del); chatList.appendChild(li);
    });
    markCurrent();
    notify();
  }
  let searchTimer = null;
  $("#chatSearch").addEventListener("input", (e) => {
    clearTimeout(searchTimer);
    const q = e.target.value.trim();
    if (q.length < 2) { chatFilter = null; drawList(); return; }
    searchTimer = setTimeout(async () => {
      const r = await api("/api/chat-search?q=" + encodeURIComponent(q));
      if (e.target.value.trim() !== q) return;          // the person kept typing
      chatFilter = r.ok ? r.data.chats : [];
      drawList();
      if (!chatFilter.length) { const li = document.createElement("li"); li.className = "muted small"; li.textContent = "No chats match."; chatList.appendChild(li); }
    }, 250);
  });
  async function loadList() {
    if (!user) { savedChats = []; drawList(); return; }
    const r = await api("/api/chats");
    savedChats = r.ok ? r.data.chats : [];
    drawList();
  }
  function makeChatTitle(text) {
    const clean = String(text || "").replace(/^\(photo\)\s*/i, "").replace(/\s+/g, " ").trim();
    if (!clean) return "New chat";
    const words = clean.split(" ");
    let title = words.slice(0, 7).join(" ");
    if (words.length > 7) title += "…";
    return title.slice(0, 60);
  }

  async function saveRemote() {
    if (!user || !messages.length) return;
    if (!chatTitle) chatTitle = makeChatTitle((messages.find((m) => m.role === "user") || {}).content);
    const r = await api("/api/chats/" + chatId, "PUT", { title: chatTitle || "New chat", mode: modeSel.value, messages, project_id: chatProject });
    if (r.ok) loadList();
  }
  async function openSaved(id) {
    if (busy && controller) controller.abort();
    const r = await api("/api/chats/" + id);
    if (!r.ok) { alert(r.data.error || "Could not open that chat."); return; }
    chatId = id; chatTitle = r.data.title || ""; messages = r.data.messages; chatProject = r.data.project_id || null;
    if ([...modeSel.options].some((o) => o.value === r.data.mode)) modeSel.value = r.data.mode;
    updatePlaceholder(); saveLocal(); showAll(); closeDrawer(); notify();
  }
  async function renameSaved(id, currentTitle) {
    const title = prompt("Enter a new title for this chat:", currentTitle || "");
    if (title === null) return;
    const clean = title.trim().slice(0, 60);
    if (!clean) { alert("Please enter a chat title."); return; }
    const r = await api("/api/chats/" + id, "PATCH", { title: clean });
    if (!r.ok) { alert(r.data.error || "Could not rename this chat."); return; }
    if (id === chatId) { chatTitle = clean; saveLocal(); }
    await loadList();
  }

  async function removeSaved(id) {
    if (!confirm("Delete this chat?")) return;
    await api("/api/chats/" + id, "DELETE");
    if (id === chatId) newChat();
    loadList();
  }

  // ---------- login / account ----------
  const authDialog = $("#authDialog"), authStatus = $("#authStatus"), accountDialog = $("#accountDialog");
  let signupMode = false;
  function setAuthMode(signup) {
    signupMode = signup;
    $("#authTitle").textContent = signup ? "Create account" : "Log in";
    $("#authGo").textContent = signup ? "Sign up" : "Log in";
    $("#authSwitch").textContent = signup ? "I have an account" : "Create account";
    $("#authPass").autocomplete = signup ? "new-password" : "current-password";
    authStatus.textContent = ""; authStatus.classList.remove("bad");
    if (typeof applyLoginOptions === "function") applyLoginOptions();
  }
  let loginOptions = { google: false, password: true };
  function showAuthError(text) { $("#authError").textContent = text || ""; }
  function applyLoginOptions() {
    $("#googleBlock").hidden = !loginOptions.google;
    $("#orLine").hidden = !(loginOptions.google && loginOptions.password);
    $("#passBlock").hidden = !loginOptions.password;
    $("#authSwitch").hidden = !loginOptions.password; $("#authGo").hidden = !loginOptions.password;
    $("#authTitle").textContent = loginOptions.password ? (signupMode ? "Create account" : "Log in") : "Log in";
  }
  $("#googleBtn").addEventListener("click", () => { try { sessionStorage.setItem("aira_keep_chat", "1"); } catch (e) { /* ignore */ } });
  const AUTH_MESSAGES = {
    not_configured: "Google sign-in is not set up on this site yet.", denied: "Google sign-in was cancelled.",
    state: "The sign-in took too long or was opened in another browser. Please try again.",
    google: "Google could not complete the sign-in. Please try again.",
    token: "Google sent a sign-in token that could not be trusted, so you were not logged in.",
    unverified: "Your Google email address is not verified, so you cannot log in with it.",
    conflict: "This email already belongs to a different Google account on Aira.",
    busy: "Too many sign-in tries. Please wait a few minutes.",
  };
  function openDialog(d) { if (typeof d.showModal === "function") d.showModal(); else d.setAttribute("open", ""); }
  let me = {};   // what the server says about the logged-in person (name, picture, google, admin ...)
  function setUser(email, info) {
    user = email; me = email ? (info || {}) : {};
    if (!email) chatProject = null;
    $("#accountBtn").textContent = email ? "Account" : "Log in";
    notify();
    if (leftEl.textContent) leftText(email ? userPerDay : perDay);
  }
  $("#accountBtn").addEventListener("click", () => {
    if (user) {
      $("#accountName").textContent = me.name || user.split("@")[0];
      $("#accountEmail").textContent = user;
      const pic = $("#accountPic");
      if (me.picture && /^https:\/\//.test(me.picture)) { pic.src = me.picture; pic.hidden = false; } else { pic.removeAttribute("src"); pic.hidden = true; }
      $("#adminLink").hidden = !me.admin;
      const usesPassword = me.hasPassword !== false;
      $("#delLabel").textContent = usesPassword ? "To delete your account and all saved chats, type your password:" : "To delete your account and all saved data, type your email address:";
      $("#delPass").type = usesPassword ? "password" : "email"; $("#delPass").autocomplete = usesPassword ? "current-password" : "off";
      $("#accountStatus").textContent = ""; $("#delPass").value = ""; openDialog(accountDialog);
    } else { setAuthMode(false); showAuthError(""); openDialog(authDialog); }
  });
  $("#authSwitch").addEventListener("click", () => setAuthMode(!signupMode));
  $("#authCancel").addEventListener("click", () => authDialog.close());
  $("#accountClose").addEventListener("click", () => accountDialog.close());
  $("#authForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const go = $("#authGo"); go.disabled = true;
    authStatus.classList.remove("bad"); authStatus.textContent = "Please wait...";
    const r = await api(signupMode ? "/api/signup" : "/api/login", "POST", { email: $("#authEmail").value, password: $("#authPass").value });
    go.disabled = false;
    if (!r.ok) { authStatus.textContent = r.data.error || "Something went wrong."; authStatus.classList.add("bad"); return; }
    $("#authPass").value = "";
    authDialog.close();
    const who = await api("/api/me");
    setUser(r.data.email, who.ok ? who.data : null);
    await saveRemote();       // keep the chat you were just having
    loadList();
  });
  $("#logoutBtn").addEventListener("click", async () => {
    await api("/api/logout", "POST", {});
    accountDialog.close(); setUser(null); savedChats = []; drawList(); newChat();
  });
  $("#deleteBtn").addEventListener("click", async () => {
    const st = $("#accountStatus"); st.classList.remove("bad");
    const byEmail = me.hasPassword === false;
    if (!$("#delPass").value) { st.textContent = byEmail ? "Type your email address first." : "Type your password first."; st.classList.add("bad"); return; }
    if (!confirm("Delete your account and all saved chats? This cannot be undone.")) return;
    const r = await api("/api/delete-account", "POST", byEmail ? { confirm: $("#delPass").value } : { password: $("#delPass").value });
    if (!r.ok) { st.textContent = r.data.error || "Could not delete."; st.classList.add("bad"); return; }
    accountDialog.close(); setUser(null); savedChats = []; drawList(); newChat();
  });

  // ---------- feedback ----------
  const dialog = $("#feedbackDialog"), fbStatus = $("#fbStatus"), fbSend = $("#fbSend");
  let rating = 0;
  const starButtons = Array.from(document.querySelectorAll("#stars button"));
  function paintStars() {
    starButtons.forEach((b) => { const on = Number(b.dataset.v) <= rating; b.classList.toggle("on", on); b.textContent = on ? "★" : "☆"; });
  }
  starButtons.forEach((b) => b.addEventListener("click", () => { rating = rating === Number(b.dataset.v) ? 0 : Number(b.dataset.v); paintStars(); }));
  function say(text, bad) { fbStatus.textContent = text; fbStatus.classList.toggle("bad", !!bad); }
  function prepareFeedback() {
    say("");
    $("#fbWho").hidden = !user; $("#fbWaBlock").hidden = !user; $("#fbGuest").hidden = !!user;
    if (user) $("#fbWho").textContent = "You are sending this as " + (me.name || user.split("@")[0]) + " (" + user + "). The owner will see your name and email.";
  }
  $("#openFeedback").addEventListener("click", () => { prepareFeedback(); openDialog(dialog); });
  $("#fbCancel").addEventListener("click", () => dialog.close());
  $("#feedbackForm").addEventListener("submit", async (e) => {
    e.preventDefault(); fbSend.disabled = true; say("Sending...");
    // No name, email or id is sent: the server knows who you are from your login.
    const body = { type: $("#fbType").value, rating, text: $("#fbText").value };
    if (user) { const wa = $("#fbWhatsapp").value.trim(); if (wa) { body.whatsapp = wa; body.consent = $("#fbConsent").checked; } }
    else body.contact = $("#fbContact").value;
    const r = await api("/api/feedback", "POST", body);
    fbSend.disabled = false;
    if (r.ok) {
      say("Thank you! Your feedback was sent.");
      $("#fbText").value = ""; $("#fbWhatsapp").value = ""; $("#fbConsent").checked = false; rating = 0; paintStars();
      setTimeout(() => { if (dialog.open) dialog.close(); }, 1400);
    } else say(r.data.error || "Could not send. Please try again.", true);
  });

  // ---------- start ----------
  async function start() {
    const prefs = readPrefs();
    const local = loadLocal();
    const [cfgRes, meRes] = await Promise.all([api("/api/config"), api("/api/me")]);
    if (cfgRes.ok) {
      const cfg = cfgRes.data;
      perDay = cfg.perDay || perDay; userPerDay = cfg.userPerDay || userPerDay;
      features = cfg.features || features;
      (cfg.modes || []).forEach((m) => { const o = document.createElement("option"); o.value = m.id; o.textContent = m.label; modeSel.appendChild(o); });
      loginOptions = { google: !!cfg.googleEnabled, password: cfg.passwordLogin !== false };
      applyLoginOptions();
      if (cfg.name) document.title = cfg.name + " - your free AI assistant";
      if (cfg.instagram && /^https:\/\//.test(cfg.instagram)) { const l = $("#instaLink"); l.href = cfg.instagram; l.hidden = false; }
    }
    if (!modeSel.options.length) { const o = document.createElement("option"); o.value = "aira"; o.textContent = "Aira (general)"; modeSel.appendChild(o); }
    const wanted = (local && local.mode) || prefs.mode;
    if ([...modeSel.options].some((o) => o.value === wanted)) modeSel.value = wanted;
    document.querySelectorAll(".feature[data-feature]").forEach((el) => { el.hidden = !features[el.dataset.feature]; });
    searchWrap.hidden = !features.search; searchOn.checked = !!prefs.search && features.search;
    attachBtn.hidden = !features.image;
    if (local) { chatId = local.id; chatTitle = local.title || ""; messages = local.messages; chatProject = local.project; }
    setUser(meRes.ok ? meRes.data.email : null, meRes.ok ? meRes.data : null);
    updatePlaceholder(); showAll(); paintStars();
    if (user) loadList(); else drawList();
    input.focus();
    // Coming back from Google: show a friendly message if it failed, keep the chat if it worked.
    try {
      const url = new URL(location.href), problem = url.searchParams.get("auth_error");
      if (problem) {
        url.searchParams.delete("auth_error"); history.replaceState(null, "", url.pathname + (url.search || "") + url.hash);
        showAuthError(AUTH_MESSAGES[problem] || "Sign-in did not work. Please try again."); openDialog(authDialog);
      } else if (user && sessionStorage.getItem("aira_keep_chat") === "1") {
        sessionStorage.removeItem("aira_keep_chat"); await saveRemote(); loadList();
      }
    } catch (e) { /* storage may be blocked */ }
  }
  if (location.protocol === "file:") $("#nofile").style.display = "block";
  // A small, read-only doorway for the dashboard (dashboard.js). It does not change how chat works.
  window.AiraApp = {
    get state() {
      return {
        user, savedChats, features, perDay, userPerDay, hasMessages: messages.length > 0,
        modes: [...modeSel.options].map((o) => ({ id: o.value, label: o.textContent })),
        mode: modeSel.value, project: chatProject,
      };
    },
    // Put the current chat in a project (or null to take it out). If it is already saved online it is moved there too.
    async setProject(id) {
      chatProject = id || null; saveLocal();
      if (user && savedChats.some((c) => c.id === chatId)) {
        const r = await api("/api/chats/" + chatId, "PATCH", { project_id: chatProject });
        if (!r.ok) { alert(r.data.error || "Could not move this chat."); const g = await api("/api/chats/" + chatId); chatProject = g.ok ? g.data.project_id || null : null; saveLocal(); }
        loadList();
      }
      notify();
    },
    setMode(mode) {
      if (mode && [...modeSel.options].some((o) => o.value === mode)) { modeSel.value = mode; updatePlaceholder(); }
    },
    prefillInput(text) { input.value = text; autosize(); input.focus(); },
    hasSavedMode() { return !!readPrefs().mode; },
    startChat(mode, projectId) {
      if (mode && [...modeSel.options].some((o) => o.value === mode)) {
        modeSel.value = mode; const p = readPrefs(); p.mode = mode; writePrefs(p); updatePlaceholder();
      }
      newChat();
      if (projectId) { chatProject = projectId; saveLocal(); notify(); }
    },
    openSaved, newChat,
    showChat() { scrollDown(true); input.focus(); },
  };
  start().then(notify);
})();
