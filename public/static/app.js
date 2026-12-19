(() => {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  const STORE = "aira_chat_v2";
  const PREFS = "aira_prefs_v1";
  const THEME_KEY = "aira_theme_v1";
  const KEEP = 40;

  const chat = $("#chat"), welcome = $("#welcome"), form = $("#form"), input = $("#input");
  const sendBtn = $("#send"), stopBtn = $("#stop"), leftEl = $("#left");
  const modeSel = $("#mode"), searchOn = $("#searchOn"), searchWrap = $("#searchWrap");
  const attachBtn = $("#attachBtn"), fileInput = $("#fileInput"), thumbWrap = $("#thumbWrap"), thumb = $("#thumb");
  const themeToggle = $("#themeToggle"), voiceInput = $("#voiceInput"), exportChat = $("#exportChat");
  const scrollBottomBtn = $("#scrollBottom"), charCount = $("#charCount");

  let messages = [];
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

  function showToast(msg, bad) {
    if (window.AiraKit && typeof window.AiraKit.toast === "function") {
      window.AiraKit.toast(msg, bad);
    } else if (bad) {
      alert(msg);
    }
  }

  // ---------- theme toggle ----------
  function applyTheme(theme) {
    const t = theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = t;
    if (themeToggle) {
      themeToggle.textContent = t === "light" ? "☾" : "☼";
      themeToggle.setAttribute("aria-label", t === "light" ? "Switch to dark theme" : "Switch to light theme");
      themeToggle.title = t === "light" ? "Dark theme" : "Light theme";
    }
    try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* ignore */ }
  }
  {
    let savedTheme = "dark";
    try { savedTheme = localStorage.getItem(THEME_KEY) || "dark"; } catch (e) { /* ignore */ }
    applyTheme(savedTheme);
  }
  if (themeToggle) {
    themeToggle.addEventListener("click", () => {
      applyTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
    });
  }

  // ---------- input auto-resize ----------
  if (input) {
    input.addEventListener("input", () => {
      input.style.height = "auto";
      input.style.height = Math.min(input.scrollHeight, 160) + "px";
    });
  }

  // ---------- sidebar mobile handling ----------
  const shell = $("#shell"), sideBtn = $("#sideBtn"), sideScrim = $("#sideScrim");
  if (sideBtn) {
    sideBtn.addEventListener("click", () => {
      shell.classList.toggle("side-open");
      if (sideScrim) sideScrim.hidden = !shell.classList.contains("side-open");
    });
  }
  if (sideScrim) {
    sideScrim.addEventListener("click", () => {
      shell.classList.remove("side-open");
      sideScrim.hidden = true;
    });
  }
  const collapseBtn = $("#collapseBtn");
  if (collapseBtn) {
    collapseBtn.addEventListener("click", () => {
      shell.classList.toggle("collapsed");
      try {
        const prefs = readPrefs();
        prefs.collapsed = shell.classList.contains("collapsed");
        writePrefs(prefs);
      } catch (e) {}
    });
  }
  {
    const prefs = readPrefs();
    if (shell && prefs.collapsed) shell.classList.add("collapsed");
  }

  // ---------- chat history menu ----------
  const menuBtn = $("#menuBtn");
  if (menuBtn) {
    menuBtn.addEventListener("click", () => {
      $("#drawer").hidden = false;
      $("#scrim").hidden = false;
    });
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

  // ---------- local copy of the current chat ----------
  function loadLocal() {
    try {
      const d = JSON.parse(localStorage.getItem(STORE) || "null");
      if (d && Array.isArray(d.messages)) {
        const ok = d.messages.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string");
        return { id: /^[a-f0-9]{8,32}$/.test(d.id || "") ? d.id : newId(), mode: d.mode, messages: ok, project: /^[a-f0-9]{16}$/.test(d.project || "") ? d.project : null };
      }
    } catch (e) { /* storage may be blocked */ }
    return null;
  }
  function saveLocal() {
    try { localStorage.setItem(STORE, JSON.stringify({ id: chatId, mode: modeSel.value, project: chatProject, messages: messages.slice(-KEEP) })); } catch (e) { /* ignore */ }
  }

  // ---------- safe markdown formatting ----------
  const escapeHtml = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  function inline(raw) {
    const tokens = [];
    const stash = (html) => {
      const id = "\u0000T" + tokens.length + "\u0000";
      tokens.push(html);
      return id;
    };
    let text = raw.replace(/\u0000/g, "");
    text = text.replace(/`([^`\n]+)`/g, (_m, code) => stash("<code>" + escapeHtml(code) + "</code>"));
    text = text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, url) =>
      stash('<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(label) + "</a>"));

    let html = escapeHtml(text);
    html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/(^|[^\w*])\*([^*\n]+)\*(?=[^\w*]|$)/g, "$1<em>$2</em>");
    html = html.replace(/(^|[\s(])(https?:\/\/[^\s<]+)/g, (_m, lead, rawUrl) => {
      let url = rawUrl, tail = "";
      while (url.length > 8) {
        const ent = url.match(/(&quot;|&#39;|&gt;|&lt;)$/);
        if (ent) { tail = ent[1] + tail; url = url.slice(0, -ent[1].length); continue; }
        const ch = url.slice(-1);
        if (/[.,;:!?)]/.test(ch)) { tail = ch + tail; url = url.slice(0, -1); continue; }
        break;
      }
      return lead + '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + "</a>" + tail;
    });
    return html.replace(/\u0000T(\d+)\u0000/g, (_m, i) => tokens[Number(i)] || "");
  }

  function splitTableRow(line) {
    const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    return trimmed.split("|").map((cell) => cell.trim());
  }

  function renderProse(raw) {
    const lines = raw.replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }
      if (/^\s*(?:---+|\*\*\*+|===+)\s*$/.test(line)) { out.push("<hr>"); i++; continue; }

      const heading = line.match(/^(#{1,4})\s+(.+)$/);
      if (heading) {
        const lvl = heading[1].length;
        out.push("<h" + lvl + ">" + inline(heading[2].trim()) + "</h" + lvl + ">");
        i++; continue;
      }

      if (/^>\s?/.test(line)) {
        const bq = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) { bq.push(inline(lines[i].replace(/^>\s?/, ""))); i++; }
        out.push("<blockquote>" + bq.join("<br>") + "</blockquote>");
        continue;
      }

      if (line.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:]*-+[\s:|-]*\|[\s:|-]*$/.test(lines[i + 1])) {
        const headers = splitTableRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
          rows.push(splitTableRow(lines[i]));
          i++;
        }
        let tbl = '<div class="table-wrap"><table><thead><tr>' + headers.map((h) => "<th>" + inline(h) + "</th>").join("") + "</tr></thead>";
        if (rows.length) {
          tbl += "<tbody>" + rows.map((r) => "<tr>" + headers.map((_, idx) => "<td>" + inline(r[idx] || "") + "</td>").join("") + "</tr>").join("") + "</tbody>";
        }
        out.push(tbl + "</table></div>");
        continue;
      }

      if (/^\s*[-*]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          items.push("<li>" + inline(lines[i].replace(/^\s*[-*]\s+/, "")) + "</li>");
          i++;
        }
        out.push("<ul>" + items.join("") + "</ul>");
        continue;
      }

      if (/^\s*\d+[.)]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
          items.push("<li>" + inline(lines[i].replace(/^\s*\d+[.)]\s+/, "")) + "</li>");
          i++;
        }
        out.push("<ol>" + items.join("") + "</ol>");
        continue;
      }

      const para = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|>\s?|[-*]\s|\d+[.)]\s|\s*(?:---+|\*\*\*+|===+)\s*$)/.test(lines[i])) {
        if (lines[i].includes("|") && i + 1 < lines.length && /^\s*\|?[\s:]*-+[\s:|-]*\|[\s:|-]*$/.test(lines[i + 1])) break;
        para.push(inline(lines[i]));
        i++;
      }
      if (para.length) out.push("<p>" + para.join("<br>") + "</p>");
    }
    return out.join("");
  }

  function format(text) {
    const parts = text.split("```");
    let html = "";
    parts.forEach((part, index) => {
      if (index % 2 === 0) {
        if (part) html += renderProse(part);
        return;
      }
      const m = part.match(/^([a-zA-Z0-9+#_-]*)\n/);
      const lang = m ? m[1].toLowerCase() : "";
      const body = (m ? part.slice(m[0].length) : part).replace(/\n$/, "");
      const isHtml = lang === "html" || lang === "htm" || /^\s*<!doctype html|^\s*<html/i.test(body);
      html += '<div class="codeblock"><div class="cbtn">' +
        (lang ? '<span class="clang">' + escapeHtml(lang) + "</span>" : "") +
        '<button class="copy" type="button">Copy</button>' +
        (isHtml ? '<button class="prev" type="button">Preview</button><button class="dl" type="button">Download</button>' : "") +
        "</div><pre><code>" + escapeHtml(body) + "</code></pre></div>";
    });
    return html;
  }

  // ---------- drawing & message actions ----------
  function updateScrollBtn() {
    if (!scrollBottomBtn) return;
    const dist = chat.scrollHeight - chat.scrollTop - chat.clientHeight;
    scrollBottomBtn.hidden = dist < 140;
  }
  function scrollDown(force) {
    if (force || pinned) chat.scrollTop = chat.scrollHeight;
    updateScrollBtn();
  }
  chat.addEventListener("scroll", () => {
    pinned = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80;
    updateScrollBtn();
  });
  if (scrollBottomBtn) {
    scrollBottomBtn.addEventListener("click", () => { pinned = true; scrollDown(true); });
  }

  function updateExportBtn() {
    if (exportChat) exportChat.hidden = messages.length === 0;
  }

  function createAssistantActions(row, bubble, msgIndex, rawText) {
    const old = row.querySelector(".msg-actions");
    if (old) old.remove();
    const bar = document.createElement("div");
    bar.className = "msg-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button"; copyBtn.className = "copyall"; copyBtn.textContent = "Copy";
    copyBtn.addEventListener("click", async () => {
      const clone = bubble.cloneNode(true);
      clone.querySelectorAll(".cbtn").forEach((n) => n.remove());
      try { await navigator.clipboard.writeText(clone.textContent.trim()); copyBtn.textContent = "Copied"; } catch (e) { copyBtn.textContent = "Failed"; }
      setTimeout(() => { copyBtn.textContent = "Copy"; }, 1500);
    });
    bar.appendChild(copyBtn);

    const vote = (rating, btn, otherBtn) => {
      btn.addEventListener("click", async () => {
        if (btn.classList.contains("on")) return;
        btn.classList.add("on"); otherBtn.classList.remove("on");
        const r = await api("/api/message-feedback", "POST", {
          chat_id: chatId,
          message_index: msgIndex,
          rating,
          message_preview: (rawText || bubble.textContent || "").slice(0, 240),
        });
        if (!r.ok) { btn.classList.remove("on"); showToast(r.data.error || "Could not send rating.", true); }
      });
    };
    const up = document.createElement("button");
    up.type = "button"; up.className = "msg-act"; up.title = "Helpful"; up.setAttribute("aria-label", "Thumbs up"); up.textContent = "👍";
    const down = document.createElement("button");
    down.type = "button"; down.className = "msg-act"; down.title = "Not helpful"; down.setAttribute("aria-label", "Thumbs down"); down.textContent = "👎";
    vote(1, up, down); vote(-1, down, up);
    bar.append(up, down);

    if (msgIndex === messages.length - 1 && msgIndex >= 1 && messages[msgIndex - 1].role === "user") {
      const retry = document.createElement("button");
      retry.type = "button"; retry.className = "msg-act"; retry.title = "Regenerate answer"; retry.textContent = "↻ Retry";
      retry.addEventListener("click", () => {
        if (busy) return;
        const prevUser = messages[msgIndex - 1].content.replace(/^\(photo\)\s*/, "");
        messages.splice(msgIndex - 1, 2);
        showAll();
        ask(prevUser);
      });
      bar.appendChild(retry);
    }

    row.appendChild(bar);
  }

  function addMessage(role, text, extra, pic, msgIndex) {
    welcome.hidden = true;
    const row = document.createElement("div");
    row.className = "msg " + (role === "user" ? "user" : "bot") + (extra ? " " + extra : "");
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    if (role === "user") {
      if (pic) { const img = document.createElement("img"); img.className = "pic"; img.alt = "Your photo"; img.src = pic; bubble.appendChild(img); }
      bubble.appendChild(document.createTextNode(text));
    } else {
      bubble.innerHTML = format(text);
    }
    row.appendChild(bubble);

    if (role === "user" && typeof msgIndex === "number" && !pic && !text.startsWith("(photo)")) {
      const editBtn = document.createElement("button");
      editBtn.type = "button"; editBtn.className = "msg-act user-edit"; editBtn.title = "Edit & resend"; editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => {
        if (busy) return;
        input.value = text;
        messages.splice(msgIndex);
        saveLocal(); showAll(); autosize(); input.focus();
      });
      row.appendChild(editBtn);
    } else if (role !== "user" && !extra && text) {
      createAssistantActions(row, bubble, typeof msgIndex === "number" ? msgIndex : messages.length - 1, text);
    }

    chat.appendChild(row);
    scrollDown(true);
    return bubble;
  }

  function showAll() {
    chat.querySelectorAll(".msg").forEach((el) => el.remove());
    welcome.hidden = messages.length > 0;
    messages.forEach((m, idx) => addMessage(m.role, m.content, null, null, idx));
    if (messages.length) scrollDown(true); else chat.scrollTop = 0;
    markCurrent();
    updateExportBtn();
    updateScrollBtn();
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
      if (!r.ok) { showToast(r.data.error || "Could not make a preview.", true); return; }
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
  function updateCharCount() {
    if (!charCount) return;
    const len = input.value.length;
    charCount.hidden = len < 1200;
    if (!charCount.hidden) {
      charCount.textContent = len + " / 2000";
      charCount.classList.toggle("warn", len >= 1850);
    }
  }
  function autosize() {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 160) + "px";
    updateCharCount();
  }
  input.addEventListener("input", autosize);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  });

  function notify() { document.dispatchEvent(new Event("aira:update")); }
  function leftText(n) { leftEl.textContent = n + " messages left today."; notify(); }

  // ---------- composer voice input ----------
  if (voiceInput) {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) {
      voiceInput.disabled = true;
      voiceInput.title = "Voice input works in Chrome or Edge";
    } else {
      let rec = null, listening = false;
      voiceInput.addEventListener("click", () => {
        if (listening && rec) { rec.stop(); return; }
        rec = new Rec();
        rec.lang = navigator.language || "en-IN";
        rec.interimResults = false;
        rec.continuous = false;
        rec.onstart = () => {
          listening = true;
          voiceInput.classList.add("recording");
          voiceInput.setAttribute("aria-label", "Stop voice input");
        };
        rec.onresult = (e) => {
          const transcript = e.results && e.results[0] && e.results[0][0] ? e.results[0][0].transcript : "";
          if (transcript) {
            input.value = (input.value ? input.value.trimEnd() + " " : "") + transcript.trim();
            autosize();
            input.focus();
          }
        };
        rec.onerror = (e) => {
          showToast(e.error === "not-allowed" ? "Microphone permission denied." : "Voice input could not capture audio.", true);
        };
        rec.onend = () => {
          listening = false;
          voiceInput.classList.remove("recording");
          voiceInput.setAttribute("aria-label", "Use voice input");
        };
        try { rec.start(); } catch (e) { showToast("Microphone is busy.", true); }
      });
    }
  }

  // ---------- modes, search toggle ----------
  function updatePlaceholder() {
    input.placeholder = modeSel.value === "builder" ? "Describe the website you want..." : "Message Aira...";
  }
  modeSel.addEventListener("change", () => {
    const p = readPrefs(); p.mode = modeSel.value; writePrefs(p);
    updatePlaceholder(); saveLocal();
  });
  searchOn.addEventListener("change", () => { const p = readPrefs(); p.search = searchOn.checked; writePrefs(p); });

  // ---------- export chat as markdown ----------
  if (exportChat) {
    exportChat.addEventListener("click", () => {
      if (!messages.length) return;
      const first = messages.find((m) => m.role === "user");
      const title = (first ? first.content : "Aira conversation").slice(0, 60);
      const md = "# " + title + "\n\n" + messages.map((m) => (m.role === "user" ? "**You:**\n" : "**Aira:**\n") + m.content).join("\n\n---\n\n");
      const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "aira-chat-" + new Date().toISOString().slice(0, 10) + ".md";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    });
  }

  // ---------- photo attach ----------
  attachBtn.addEventListener("click", () => fileInput.click());
  function clearPhoto() { attached = null; thumbWrap.hidden = true; thumb.removeAttribute("src"); fileInput.value = ""; }
  const thumbX = $("#delThumb");
  if (thumbX) thumbX.addEventListener("click", clearPhoto);
  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 20 * 1024 * 1024) { showToast("Please choose a photo under 20 MB.", true); clearPhoto(); return; }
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
      img.onerror = () => { showToast("That picture could not be opened.", true); clearPhoto(); };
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
    const runChatId = chatId;
    const shown = (photo ? "(photo) " : "") + (text || "Describe this photo.");
    const userIdx = messages.length;
    messages.push({ role: "user", content: shown });
    const sendList = messages.slice(-12).map((m) => ({ role: m.role, content: m.content }));
    sendList[sendList.length - 1].content = text;   // the server gets the real text; the photo goes separately
    addMessage("user", text || "Describe this photo.", null, photo, userIdx);
    input.value = ""; autosize(); clearPhoto(); pinned = true;
    updateExportBtn();

    const bubble = addMessage("assistant", "");
    const row = bubble.parentElement;
    bubble.innerHTML = '<span class="dots"><span></span><span></span><span></span></span>';
    setBusy(true);
    controller = new AbortController();
    let answer = "";
    try {
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ messages: sendList, mode: modeSel.value, search: searchOn.checked && features.search, image: photo || undefined, project_id: chatProject || undefined }),
      });
      if (chatId !== runChatId) return;
      const left = res.headers.get("X-Messages-Left");
      if (left !== null) leftText(left);
      if (!res.ok) {
        let reason = "Something went wrong. Please try again.";
        try { reason = (await res.json()).error || reason; } catch (e) { /* not JSON */ }
        if (res.status === 404 && chatProject) { chatProject = null; saveLocal(); notify(); reason = "That project is no longer available, so this chat is now outside any project. Please send your message again."; }
        row.classList.add("error");
        bubble.textContent = reason;
        messages.pop();
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8");
      for (;;) {
        const { value, done } = await reader.read();
        if (done || chatId !== runChatId) break;
        answer += decoder.decode(value, { stream: true });
        bubble.innerHTML = format(answer);
        scrollDown(false);
      }
      if (chatId !== runChatId) return;
      answer += decoder.decode();
      bubble.innerHTML = format(answer);
      if (answer.startsWith("⚠")) {
        row.classList.add("error");
        messages.pop();
      } else {
        const botIdx = messages.length;
        messages.push({ role: "assistant", content: answer });
        createAssistantActions(row, bubble, botIdx, answer);
        if (botIdx >= 2) {
          const prevBot = chat.querySelectorAll(".msg.bot");
          if (prevBot.length >= 2) {
            const oldRetry = prevBot[prevBot.length - 2].querySelector(".msg-act[title='Regenerate answer']");
            if (oldRetry) oldRetry.remove();
          }
        }
      }
    } catch (error) {
      if (chatId !== runChatId) return;
      if (error.name === "AbortError") {
        if (answer) {
          answer += " (stopped)";
          bubble.innerHTML = format(answer);
          const botIdx = messages.length;
          messages.push({ role: "assistant", content: answer });
          createAssistantActions(row, bubble, botIdx, answer);
        } else {
          row.remove();
          messages.pop();
        }
      } else {
        row.classList.add("error");
        bubble.textContent = "Could not reach Aira. Check your internet and try again.";
        messages.pop();
      }
    } finally {
      setBusy(false); controller = null;
      if (chatId === runChatId) {
        saveLocal();
        saveRemote();
        updateExportBtn();
      }
      input.focus();
      notify();
    }
  }
  form.addEventListener("submit", (e) => { e.preventDefault(); ask(input.value); });
  stopBtn.addEventListener("click", () => { if (controller) controller.abort(); });
  $("#chips").addEventListener("click", (e) => {
    const c = e.target.closest(".chip");
    if (c) ask(c.dataset.prompt || c.textContent);
  });

  function newChat() {
    if (busy && controller) controller.abort();
    chatId = newId(); chatProject = null; messages = []; clearPhoto();
    if (me && me.defaultMode && [...modeSel.options].some((o) => o.value === me.defaultMode)) {
      modeSel.value = me.defaultMode;
      updatePlaceholder();
    }
    saveLocal(); showAll(); closeDrawer(); input.focus(); notify();
  }
  $("#newChat").addEventListener("click", newChat);
  $("#drawerNew").addEventListener("click", newChat);

  // ---------- saved chats (logged-in only) ----------
  const drawer = $("#drawer"), scrim = $("#scrim"), chatList = $("#chatList"), drawerGuest = $("#drawerGuest");
  let savedChats = [];
  let chatFilter = null;      // search results shown in the drawer (null = show all saved chats)
  function openDrawer() { drawer.hidden = false; scrim.hidden = false; }
  function closeDrawer() { drawer.hidden = true; scrim.hidden = true; }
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
      const del = document.createElement("button");
      del.className = "del"; del.type = "button"; del.textContent = "×"; del.setAttribute("aria-label", "Delete chat");
      del.addEventListener("click", () => removeSaved(c.id));
      li.append(open, del); chatList.appendChild(li);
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
  async function saveRemote() {
    if (!user || !messages.length) return;
    const first = messages.find((m) => m.role === "user");
    const title = (first ? first.content : "New chat").slice(0, 40);
    const r = await api("/api/chats/" + chatId, "PUT", { title, mode: modeSel.value, messages, project_id: chatProject });
    if (r.ok) loadList();
    else if (r.status !== 401) showToast(r.data.error || "Could not save this chat online.", true);
  }
  async function openSaved(id) {
    if (busy && controller) controller.abort();
    const r = await api("/api/chats/" + id);
    if (!r.ok) { showToast(r.data.error || "Could not open that chat.", true); return; }
    chatId = id; messages = r.data.messages; chatProject = r.data.project_id || null;
    if ([...modeSel.options].some((o) => o.value === r.data.mode)) modeSel.value = r.data.mode;
    updatePlaceholder(); saveLocal(); showAll(); closeDrawer(); notify();
  }
  async function removeSaved(id) {
    if (!confirm("Delete this chat?")) return;
    await api("/api/chats/" + id, "DELETE");
    if (id === chatId) newChat();
    loadList();
  }

  // ---------- login / account ----------
  const authDialog = $("#authDialog"), authStatus = $("#authError"), accountDialog = $("#accountDialog");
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
    if (leftEl.textContent) {
      api("/api/usage").then((r) => { if (r.ok) leftText(r.data.left); });
    }
  }
  $("#accountBtn").addEventListener("click", () => {
    if (user) {
      $("#accountName").textContent = me.name || user.split("@")[0];
      $("#accountEmail").textContent = user;
      const pic = $("#accountPic");
      if (me.picture && /^https:\/\//.test(me.picture)) { pic.src = me.picture; pic.hidden = false; } else { pic.removeAttribute("src"); pic.hidden = true; }
      const adminLink = $("#adminLink");
      if (adminLink) adminLink.hidden = !me.admin;
      const usesPassword = me.hasPassword !== false;
      const delLabel = $("#delLabel");
      if (delLabel) delLabel.textContent = usesPassword ? "To delete your account and all saved chats, type your password:" : "To delete your account and all saved data, type your email address:";
      const delPass = $("#delPass");
      if (delPass) { delPass.type = usesPassword ? "password" : "email"; delPass.autocomplete = usesPassword ? "current-password" : "off"; }
      const accountStatus = $("#accountStatus");
      if (accountStatus) accountStatus.textContent = "";
      if (delPass) delPass.value = "";
      openDialog(accountDialog);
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
  const deleteBtn = $("#deleteBtn");
  if (deleteBtn) {
    deleteBtn.addEventListener("click", async () => {
      const st = $("#accountStatus"); st.classList.remove("bad");
      const byEmail = me.hasPassword === false;
      const delPass = $("#delPass");
      if (!delPass || !delPass.value) { st.textContent = byEmail ? "Type your email address first." : "Type your password first."; st.classList.add("bad"); return; }
      if (!confirm("Delete your account and all saved chats? This cannot be undone.")) return;
      const r = await api("/api/delete-account", "POST", byEmail ? { confirm: delPass.value } : { password: delPass.value });
      if (!r.ok) { st.textContent = r.data.error || "Could not delete."; st.classList.add("bad"); return; }
      accountDialog.close(); setUser(null); savedChats = []; drawList(); newChat();
    });
  }

  // ---------- feedback ----------
  const dialog = $("#feedbackDialog"), fbSend = $("#fbSend");
  const fbStatus = $("#fbStatus");
  let rating = 0;
  const starButtons = Array.from(document.querySelectorAll("#stars button"));
  function paintStars() {
    starButtons.forEach((b) => { const on = Number(b.dataset.v) <= rating; b.classList.toggle("on", on); b.textContent = on ? "★" : "☆"; });
  }
  starButtons.forEach((b) => b.addEventListener("click", () => { rating = rating === Number(b.dataset.v) ? 0 : Number(b.dataset.v); paintStars(); }));
  function say(text, bad) { if (fbStatus) { fbStatus.textContent = text; fbStatus.classList.toggle("bad", !!bad); } }
  function prepareFeedback() {
    say("");
    const fbWho = $("#fbWho");
    if (fbWho) { fbWho.hidden = !user; if (user) fbWho.textContent = "You are sending this as " + (me.name || user.split("@")[0]) + " (" + user + "). The owner will see your name and email."; }
    const fbWaBlock = $("#fbWaBlock");
    if (fbWaBlock) fbWaBlock.hidden = !user;
    const fbGuest = $("#fbGuest");
    if (fbGuest) fbGuest.hidden = !!user;
  }
  $("#openFeedback").addEventListener("click", () => { prepareFeedback(); openDialog(dialog); });
  $("#fbCancel").addEventListener("click", () => dialog.close());
  $("#feedbackForm").addEventListener("submit", async (e) => {
    e.preventDefault(); if (fbSend) fbSend.disabled = true; say("Sending...");
    const body = { type: $("#fbType").value, rating, text: $("#fbText").value };
    if (user) { const waEl = $("#fbWhatsapp"); if (waEl) { const wa = waEl.value.trim(); if (wa) { body.whatsapp = wa; const fbConsent = $("#fbConsent"); if (fbConsent) body.consent = fbConsent.checked; } } }
    else { const fbContact = $("#fbContact"); if (fbContact) body.contact = fbContact.value; }
    const r = await api("/api/feedback", "POST", body);
    if (fbSend) fbSend.disabled = false;
    if (r.ok) {
      say("Thank you! Your feedback was sent.");
      $("#fbText").value = "";
      const waEl2 = $("#fbWhatsapp"); if (waEl2) waEl2.value = "";
      const fbConsent2 = $("#fbConsent"); if (fbConsent2) fbConsent2.checked = false;
      rating = 0; paintStars();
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
      if (cfg.instagram && /^https:\/\//.test(cfg.instagram)) { const l = $("#instaLink"); if (l) { l.href = cfg.instagram; l.hidden = false; } }
    }
    if (!modeSel.options.length) { const o = document.createElement("option"); o.value = "aira"; o.textContent = "Aira (general)"; modeSel.appendChild(o); }
    const serverMode = meRes.ok && meRes.data.defaultMode ? meRes.data.defaultMode : null;
    const wanted = (local && local.messages.length ? local.mode : null) || prefs.mode || serverMode;
    if (wanted && [...modeSel.options].some((o) => o.value === wanted)) modeSel.value = wanted;
    document.querySelectorAll(".feature[data-feature]").forEach((el) => { el.hidden = !features[el.dataset.feature]; });
    searchWrap.hidden = !features.search; searchOn.checked = !!prefs.search && features.search;
    attachBtn.hidden = !features.image;
    if (local) { chatId = local.id; messages = local.messages; chatProject = local.project; }
    setUser(meRes.ok ? meRes.data.email : null, meRes.ok ? meRes.data : null);
    updatePlaceholder(); showAll(); paintStars();
    if (user) loadList(); else drawList();
    input.focus();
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
  window.AiraApp = {
    get state() {
      return {
        user, name: me.name || "", savedChats, features, perDay, userPerDay, hasMessages: messages.length > 0,
        modes: [...modeSel.options].map((o) => ({ id: o.value, label: o.textContent })),
        mode: modeSel.value, project: chatProject,
      };
    },
    async setProject(id) {
      chatProject = id || null; saveLocal();
      if (user && savedChats.some((c) => c.id === chatId)) {
        const r = await api("/api/chats/" + chatId, "PATCH", { project_id: chatProject });
        if (!r.ok) { showToast(r.data.error || "Could not move this chat.", true); const g = await api("/api/chats/" + chatId); chatProject = g.ok ? g.data.project_id || null : null; saveLocal(); }
        loadList();
      }
      notify();
    },
    setMode(mode, persist) {
      if (mode && [...modeSel.options].some((o) => o.value === mode)) {
        modeSel.value = mode;
        if (persist) { const p = readPrefs(); p.mode = mode; writePrefs(p); if (me) me.defaultMode = mode; }
        updatePlaceholder();
      }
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
