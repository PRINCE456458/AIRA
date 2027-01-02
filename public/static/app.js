(() => {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  const STORE = "aira_chat_v2";
  const PREFS = "aira_prefs_v1";
  const DRAFT_STORE = "aira_chat_draft_v1";
  const PENDING_STORE = "aira_chat_pending_v1";

  const chat = $("#chat"), welcome = $("#welcome"), form = $("#form"), input = $("#input"), scrollBottom = $("#scrollBottom"), recoveryNotice = $("#recoveryNotice");
  const sendBtn = $("#send"), stopBtn = $("#stop"), leftEl = $("#left");
  window.AiraProgress = (element, value) => { if (!element) return; const n = Math.max(0, Math.min(100, Number(value) || 0)); element.classList.add("aira-progress-fill"); element.dataset.progress = String(Math.round(n / 5) * 5); };
  if (scrollBottom && chat) {
    const updateScrollButton = () => { scrollBottom.hidden = !chat.querySelector(".msg") || chat.scrollHeight - chat.scrollTop - chat.clientHeight < 180; };
    chat.addEventListener("scroll", updateScrollButton, { passive: true });
    scrollBottom.addEventListener("click", () => chat.scrollTo({ top: chat.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  }
  const homeFeedback = $("#homeFeedback");
  if (homeFeedback) homeFeedback.addEventListener("click", () => $("#openFeedback").click());
  const modeSel = $("#mode"), searchOn = $("#searchOn"), searchWrap = $("#searchWrap");
  const attachBtn = $("#attachBtn"), fileInput = $("#fileInput"), thumbWrap = $("#thumbWrap"), thumb = $("#thumb");
  const docAttachBtn = $("#docAttachBtn"), docFileInput = $("#docFileInput"), docAttachLabel = $("#docAttachLabel"), voiceInput = $("#voiceInput");
  const homeSuggestions = $("#homeSuggestions");
  if (homeSuggestions) homeSuggestions.addEventListener("click", (event) => {
    const card = event.target.closest("[data-home-prompt]");
    if (!card) return;
    const requestedMode = card.dataset.mode || "aira";
    if ([...modeSel.options].some((option) => option.value === requestedMode)) modeSel.value = requestedMode;
    input.value = card.dataset.homePrompt || "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    location.hash = "#/chat";
    input.focus({ preventScroll: true });
  });

  let messages = [];
  let temporary = false, beforeTemp = null;
  let chatId = newId();
  let chatProject = null;     // id of the project this chat belongs to (logged-in only)
  let busy = false, controller = null, pinned = true, lastRequest = null;
  let sessionInvalid=false,sessionProbe=null;
  let modelHubConfigured=false, hubRefresh=0, hubRequested=[];
  const hubSelect=$("#modelHub"), hubWrap=$("#modelHubWrap");
  async function refreshHub(){
    if(!hubSelect||!hubWrap)return;
    const version=++hubRefresh, owner=user;
    hubSelect.replaceChildren(new Option("AIRA default",""));
    hubWrap.hidden=!modelHubConfigured&&!hubRequested.length;
    hubSelect.disabled=busy;
    if(!modelHubConfigured||!owner){
      const group=document.createElement("optgroup");
      group.label=owner?"Setup required · unavailable":"Sign in to select a model";
      for(const row of hubRequested){
        if(typeof row.id!=="string"||typeof row.label!=="string")continue;
        const o=new Option(row.label+" · Not connected",row.id);o.disabled=true;group.append(o);
      }
      if(group.children.length)hubSelect.append(group);
      hubSelect.title=owner?"OpenRouter not connected. This list is not live.":"Sign in to choose a connected free model.";
      return;
    }
    hubSelect.title="Loading verified free models…";
    const r=await api("/api/model-hub");
    if(version!==hubRefresh||owner!==user)return;
    if(!r.ok){hubSelect.title=r.data?.error||"Model catalog unavailable";const o=new Option("Model catalog unavailable","");o.disabled=true;hubSelect.append(o);return;}
    const rows=Array.isArray(r.data?.models)?r.data.models:[];
    const active=document.createElement("optgroup"), unavailable=document.createElement("optgroup");
    active.label="OpenRouter · verified free";unavailable.label="Paid / unavailable requested models";
    for(const row of rows){
      if(typeof row.id!=="string"||typeof row.label!=="string")continue;
      const option=new Option(row.label+" · "+row.status,row.id);
      option.disabled=row.enabled!==true;
      if(Number.isInteger(row.context_length))option.dataset.context=String(row.context_length);
      if(Number.isInteger(row.max_completion_tokens))option.dataset.output=String(row.max_completion_tokens);
      if(Array.isArray(row.reasoning_efforts))option.dataset.reasoning=row.reasoning_efforts.join(", ");
      (option.disabled?unavailable:active).append(option);
    }
    if(active.children.length)hubSelect.append(active);
    if(unavailable.children.length)hubSelect.append(unavailable);
    hubSelect.title="Free-tier limits apply. Selected text is sent to OpenRouter; paid fallback is off.";
  }
  hubSelect?.addEventListener("change",()=>updateInputLimit());
  let user = null;            // email when logged in
  let attached = null;        // data URL of the photo waiting to be sent
  let largePasteFile = null;
  let attachedDoc = null;     // pending PDF/DOCX/TXT/Markdown file
  let features = { search: false, image: false };
  let perDay = 40, userPerDay = 80;
  let chatRequiresSignIn=false,guestTrial = false, guestTrialUsed = false, signedInputLimit=100000, guestInputLimit=24000;
  function loginForFeature(){location.assign(window.AiraAuthReturn?.loginHref()||"/login")}
  function sessionBanner(message){
    const box=$("#sessionNotice");if(!box)return;
    box.replaceChildren();box.hidden=!message;if(!message)return;
    const content=document.createElement("span");content.textContent=message;
    const link=document.createElement("a");link.href=window.AiraAuthReturn?.loginHref()||"/login";link.textContent="Log in to this feature";
    const retry=document.createElement("button");retry.type="button";retry.textContent="Check session";retry.onclick=()=>sessionIssue(true);
    box.append(content,link,retry);
  }
  function sessionIssue(retry=false){
    if(sessionProbe)return sessionProbe;
    sessionBanner("Checking your AIRA session. Your work is not automatically resent.");
    sessionProbe=(async()=>{
      const r=await api("/api/me");
      if(retry && r.ok && r.data.email && !user){location.reload();return;}
      if(r.ok&&r.data.email&&r.data.email===user){
        sessionInvalid=false;$("#accountBtn").textContent="Account";
        if(retry){sessionBanner("");notify();window.dispatchEvent(new Event("hashchange"))}
        else sessionBanner("Your account is signed in, but this feature rejected the request. Try the feature again.");
      }else if(r.ok||r.status===401){
        sessionInvalid=true;$("#accountBtn").textContent="Log in";sessionBanner("Your AIRA session expired or could not be verified. Sign in again to this feature; no private action was performed.");
        notify();
      }else sessionBanner("AIRA could not check your session because the service is unavailable. Retry when connected.");
    })().finally(()=>{sessionProbe=null});return sessionProbe;
  }
  const chatCharCount=text=>{let n=0;for(const _ of String(text))n++;return n;};
  function chatInputMax(){return guestTrial&&!user?guestInputLimit:signedInputLimit}
  function showSendIssue(message,login=false){
    const n=$("#composerSendIssue");if(!n)return;
    n.replaceChildren();n.hidden=!message;
    if(!message)return;
    n.append(document.createTextNode(message));
    if(login){const a=document.createElement("a");a.href="/login?next=/chat";a.textContent=" Log in free to send.";a.onclick=keepGuestDraftForLogin;n.append(a);}
    n.scrollIntoView({block:"nearest"});
  }
  function maskSkillDraft(text){return /^\s*\/skill\s+(?:mask|pii-mask)(?:\s|$)/i.test(text)}
  function keepGuestDraftForLogin(){
    if(user||!input.value.trim()||maskSkillDraft(input.value))return;
    try{sessionStorage.setItem("aira_guest_unsent_draft",JSON.stringify({text:input.value,created:Date.now()}))}catch(_){}
  }
  $("#guestTrialLogin")?.addEventListener("click",keepGuestDraftForLogin);
  function updateInputLimit(){
    const n=$("#chatInputLimitNotice");if(!n)return;
    const count=chatCharCount(input.value);
    const counter=$("#chatPromptCounter");
    if(counter){
      counter.hidden=!count;counter.textContent=count.toLocaleString()+" / "+chatInputMax().toLocaleString()+" characters";
      const capacity=Number(hubSelect?.selectedOptions[0]?.dataset.context);
      if(count>0&&capacity>0&&typeof TextEncoder!=="undefined")counter.textContent+=" · prompt estimate "+(new TextEncoder().encode(input.value).length+32).toLocaleString()+" / "+capacity.toLocaleString()+" context tokens (excludes other context)";
    }
    const exceeds=count>chatInputMax();
    n.hidden=!exceeds;
    if(exceeds)n.textContent="Prompt is "+chatCharCount(input.value).toLocaleString()+" characters; limit "+chatInputMax().toLocaleString()+". Your text is intact. "+(guestTrial&&!user?"Sign in free for longer prompts.":"Split the request or attach a text file.");
  }
  try { guestTrialUsed = localStorage.getItem("aira_guest_trial_used") === "1"; } catch (_) {}
  function showGuestTrialPrompt(used = false) {
    if (used) {
      guestTrialUsed = true;
      try { localStorage.setItem("aira_guest_trial_used", "1"); } catch (_) {}
    }
    const prompt = $("#guestTrialPrompt");
    if (prompt) prompt.hidden = !!user || !guestTrial || !guestTrialUsed;
  }

  function newId() {
    const a = new Uint8Array(8);
    crypto.getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  // ---------- small helpers ----------
  async function api(path, method, body) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    try {
      const res = await fetch(path, {
        method: method || "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
        headers: { "Accept": "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const raw = res.status === 204 ? "" : await res.text();
      let data = {};
      if (raw) {
        try {
          data = JSON.parse(raw);
        } catch (_) {
          data = {};
        }
      }
      if (!data || typeof data !== "object" || Array.isArray(data)) data = {};
      if (!res.ok && !data.error) {
        const messages = {
          400: "The request was not accepted. Check the information and try again.",
          401: "Please log in again to continue.",
          403: "AIRA does not have permission to complete this request.",
          404: "This AIRA resource could not be found.",
          408: "AIRA took too long to respond. Please try again.",
          413: "This file or request is too large.",
          429: "AIRA is receiving too many requests. Please wait and try again.",
          500: "AIRA encountered a server error. Please try again.",
          502: "AIRA's service is temporarily unavailable. Please try again.",
          503: "AIRA is temporarily unavailable. Please try again.",
          504: "AIRA's service took too long to respond. Please try again."
        };
        data.error = messages[res.status] || "AIRA could not complete this request (HTTP " + res.status + ").";
      }
      return { ok: res.ok, status: res.status, data };
    } catch (e) {
      const timedOut = e && e.name === "AbortError";
      return { ok: false, status: timedOut ? 408 : 0, data: { error: timedOut ? "AIRA took too long to respond. Please try again." : "Could not reach AIRA. Check your internet connection." } };
    } finally {
      clearTimeout(timeout);
    }
  }
  function readPrefs() { try { return JSON.parse(localStorage.getItem(PREFS) || "{}") || {}; } catch (e) { return {}; } }
  function writePrefs(p) { try { localStorage.setItem(PREFS, JSON.stringify(p)); } catch (e) { /* ignore */ } }

  // ---------- local copy of the current chat ----------
  function loadLocal(account) {
    try {
      const d = JSON.parse(localStorage.getItem(STORE) || "null");
      if (d && (d.owner||null)===(account||null) && Array.isArray(d.messages)) {
        const ok = d.messages.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string");
        return { id: /^[a-f0-9]{8,32}$/.test(d.id || "") ? d.id : newId(), mode: d.mode, messages: ok, project: /^[a-f0-9]{16}$/.test(d.project || "") ? d.project : null };
      }
    } catch (e) { /* storage may be blocked */ }
    return null;
  }
  function saveLocal() {
    if (temporary) return;
    try { localStorage.setItem(STORE, JSON.stringify({ owner:user, id: chatId, mode: modeSel.value, project: chatProject, messages })); } catch (e) { if(recoveryNotice){recoveryNotice.hidden=false;recoveryNotice.textContent="Local storage is full or unavailable. Export your chat before closing this tab; remote sync will still be attempted."} }
  }
  function saveDraft() {
    if (temporary) return;
    if(maskSkillDraft(input.value)){clearDraft();return;}
    if (/^\/?(?:device|phone|android|laptop)(?:\s|$)/i.test(input.value.trim())){clearDraft();return}
    try {
      if(input.value)saveLocal();
      if (input.value) localStorage.setItem(DRAFT_STORE, JSON.stringify({ id: chatId, text: input.value }));
      else clearDraft();
    } catch (e) { /* storage may be blocked */ }
  }
  function clearDraft() {
    if (temporary) return; try { localStorage.removeItem(DRAFT_STORE); } catch (e) { /* storage may be blocked */ } }
  function restoreDraft() {
    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT_STORE) || "null");
      if (draft && draft.id === chatId && typeof draft.text === "string") {
        input.value = draft.text;
        autosize();
      } else clearDraft();
    } catch (e) { clearDraft(); }
  }
  function markPendingRequest() {
    if (temporary) return;
    try { localStorage.setItem(PENDING_STORE, JSON.stringify({ id: chatId, at: Date.now() })); } catch (e) { /* storage may be blocked */ }
  }
  function clearPendingRequest(requestId) {
    if (temporary) return;
    try {
      const pending = JSON.parse(localStorage.getItem(PENDING_STORE) || "null");
      if (!requestId || (pending && pending.id === requestId)) localStorage.removeItem(PENDING_STORE);
    } catch (e) { /* storage may be blocked */ }
  }
  function restoreInterruptedNotice() {
    try {
      const pending = JSON.parse(localStorage.getItem(PENDING_STORE) || "null");
      if (pending && pending.id === chatId && recoveryNotice) {
        recoveryNotice.textContent = "Your previous response was interrupted. Your chat is saved; resend the last message if you still need an answer.";
        recoveryNotice.hidden = false;
      }
      if (pending && pending.id === chatId) clearPendingRequest(chatId);
    } catch (e) { /* storage may be blocked */ }
  }

  // ---------- safe text formatting ----------
  const escapeHtml = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  function inline(raw) {
    let html = escapeHtml(raw).replace(/\uE000/g, "&#57344;");
    const protectedParts = [];
    // Use a marker absent from the source, and return replacements literally
    // (e.g. a JavaScript example may itself contain $& or $1).
    const marker = "\uE000";
    const hold = (value) => {
      const token = marker + protectedParts.length + "\uE002";
      protectedParts.push(value);
      return token;
    };

    // Protect code spans and Markdown links while formatting surrounding text.
    const tick = String.fromCharCode(96);
    html = html.replace(new RegExp(tick + "([^" + tick + "\\n]+)" + tick, "g"),
      (_, code) => hold("<code>" + code + "</code>"));
    // Generated images are rendered inline from AIRA's private Library.
    html = html.replace(/!\[([^\]]*)\]\((\/api\/items\/[a-f0-9]{16}\/image)\)/gi,
      (_, alt, url) => hold('<img class="aira-generated-image" src="' + url + '" alt="' + (alt || "Image generated by AIRA").replace(/["<>]/g, "") + '" loading="lazy">'));
    html = html.replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:|\/|\.\/|#)[^\s)]+)\)/gi,
      (_, label, url) => hold('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + label + "</a>"));
    // Make pasted domains and www links clickable even when the model omits the scheme.
    html = html.replace(/(^|[\s(])((?:https?:\/\/|www\.)[^\s<]+[^\s<.,;:!?)])/gi,
      (_, prefix, url) => prefix + '<a href="' + (url.toLowerCase().startsWith("www.") ? "https://" : "") + url + '" target="_blank" rel="noopener noreferrer">' + url + "</a>");
    html = html.replace(/(^|[\s(])((?:[a-z0-9-]+\.)+(?:com|org|net|edu|gov|io|ai|dev|app|in|co|uk|me|info|site|tech)(?:\/[^\s<]*)?)/gi,
      (_, prefix, url) => prefix + '<a href="https://' + url + '" target="_blank" rel="noopener noreferrer">' + url + "</a>");
    html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
    html = html.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
    return html.replace(new RegExp(marker + "(\\d+)\\uE002", "g"), (_, i) => protectedParts[i]);
  }

  function tableCells(line) {
    // A pipe in a code span (e.g. the C operator ||) belongs to its cell.
    const cells = [];
    let cell = "";
    const source = line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
    for (const part of source.match(/`[^`\n]*`|\\\||[^|\\`]+|./gu) || []) {
      if (part === "|") { cells.push(cell.trim()); cell = ""; }
      else cell += part === "\\|" ? "|" : part;
    }
    cells.push(cell.trim());
    return cells;
  }

  function isDivider(row) {
    return row.length > 1 && row.every(cell => /^:?-{3,}:?$/.test(cell));
  }

  function format(text) {
    const fence = String.fromCharCode(96).repeat(3);
    const normalized=String(text||"").replace(/\r\n?/g,"\n");
    const interruption=normalized.match(/\n\n⚠ (?:The answer was cut off:|Connection interrupted\.)[^]*$/);
    const content=interruption?normalized.slice(0,interruption.index):normalized;
    const parts=content.split(fence);
    let html = "";
    const renderMarkdown = (raw) => {
      const lines = raw.split("\n");
      let out = "", list = "", tableRows = [];
      const closeList = () => {
        if (list) { out += list === "ol" ? "</ol>" : "</ul>"; list = ""; }
      };
      const flushTable = () => {
        if (!tableRows.length) return;
        const rows = tableRows;
        const hasHeader = rows.length > 1 && rows[0].length === rows[1].length && isDivider(rows[1]);
        out += '<div class="md-table-wrap" tabindex="0" role="region" aria-label="Answer table, scroll horizontally for more columns"><table class="md-table">';
        rows.forEach((row, index) => {
          if (hasHeader && index === 1) return;
          const tag = hasHeader && index === 0 ? "th" : "td";
          out += "<tr>" + row.map((cell) => "<" + tag + ">" + inline(cell) + "</" + tag + ">").join("") + "</tr>";
        });
        out += "</table></div>";
        tableRows = [];
      };
      for (const [index, original] of lines.entries()) {
        const line = original.replace(/^\\(?=#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s)/, "");
        if (line.includes("|")) {
          const row = tableCells(line);
          const wrapped = /^\s*\|.*\|\s*$/.test(line);
          const matches = tableRows.length ? row.length === tableRows[0].length
            : isDivider(tableCells(lines[index + 1] || ""));
          if (wrapped || (row.length > 1 && matches)) {
            closeList(); tableRows.push(row); continue;
          }
        }
        flushTable();
        const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
        if (heading) {
          closeList();
          const level = Math.min(heading[1].length + 1, 6);
          out += "<h" + level + ">" + inline(heading[2]) + "</h" + level + ">";
          continue;
        }
        if (/^\s{0,3}(---+|___+|\*\*\*+)\s*$/.test(line)) {
          closeList(); out += "<hr>"; continue;
        }
        const quote = line.match(/^\s{0,3}>\s?(.*)$/);
        if (quote) { closeList(); out += "<blockquote>" + inline(quote[1]) + "</blockquote>"; continue; }
        const bullet = line.match(/^\s*[-*+]\s+(.+)$/);
        const numbered = line.match(/^\s*(\d{1,9})[.)]\s+(.+)$/);
        if (bullet || numbered) {
          const wanted = numbered ? "ol" : "ul";
          if (list !== wanted) {
            closeList();
            list = wanted;
            out += numbered ? '<ol start="' + Number(numbered[1]) + '">' : "<ul>";
          }
          out += "<li>" + inline(numbered ? numbered[2] : bullet[1]) + "</li>";
          continue;
        }
        closeList();
        if (!line.trim()) continue;
        out += "<p>" + inline(line) + "</p>";
      }
      flushTable(); closeList();
      return out;
    };
    parts.forEach((part, index) => {
      if (index % 2 === 0) { html += renderMarkdown(part); return; }
      const m = part.match(/^([a-zA-Z0-9+#_-]*)\n/);
      const lang = m ? m[1].toLowerCase() : "";
      const body = (m ? part.slice(m[0].length) : part).replace(/\n$/, "");
      const isHtml = lang === "html" || lang === "htm" || /^\s*<!doctype html|^\s*<html/i.test(body);
      const lines=body.split("\n").length;
      const previous=parts[index-1]||"";
      const found=previous.match(/(?:^|\n)#{1,6}\s*(?:File:\s*)?([a-zA-Z0-9_./-]+\.[a-zA-Z0-9]{1,10})\s*$/);
      const extension={javascript:"js",js:"js",typescript:"ts",python:"py",html:"html",htm:"html",css:"css",c:"c",cpp:"cpp",json:"json",sql:"sql",java:"java"}[lang]||"txt";
      const filename=found?found[1].split("/").pop():(isHtml?"index.html":"aira-code."+extension);
      const collapsed=lines>24||body.length>2200;
      const closed=index<parts.length-1;
      const partial=!!interruption&&!closed;
      html += '<div class="codeblock" data-filename="'+escapeHtml(filename)+'"><div class="code-file-title">'+escapeHtml(filename)+' · '+lines+' lines'+(partial?' · Partial code':'')+'</div><div class="cbtn"><button class="copy" type="button">Copy</button>' +
        (isHtml && closed && !partial ? '<button class="prev" type="button">Preview</button>' : "") +
        '<button class="dl" type="button">Download</button>' +
        "</div>"+(collapsed?'<details class="code-fold"><summary>View full code</summary>':"")+"<pre><code data-language='"+lang+"'>" + escapeHtml(body) + "</code></pre>"+(collapsed?"</details>":"")+"</div>";
    });
    if (content.length>9000 && parts.length===1) {
      html='<details class="long-text-fold"><summary>Long answer · View full text</summary>'+html+'</details>';
    }
    if(interruption)html+='<p class="partial-warning">'+escapeHtml(interruption[0].trim())+'</p>';
    if(!window.DOMPurify) return escapeHtml(text);
    return window.DOMPurify.sanitize(html,{
      ALLOWED_TAGS:["a","button","blockquote","br","code","div","em","h2","h3","h4","h5","h6","img","li","ol","p","pre","strong","table","td","th","tbody","tr","ul","del","hr","details","summary"],
      ALLOWED_ATTR:["class","type","src","alt","loading","href","target","rel","tabindex","role","aria-label","data-language","data-filename","start"]
    });
  }

  // ---------- drawing ----------
  // Streaming/re-render scroll must settle immediately, even when the theme uses
  // smooth scrolling. The explicit "Scroll to bottom" control can still animate.
  function scrollDown(force) { if (force || pinned) chat.scrollTo({top:chat.scrollHeight,behavior:"instant"}); }
  chat.addEventListener("scroll", () => { pinned = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80; });

  // Unsent pairs have no transcript index and must never be sent to the model.
  function messageRows() {
    return chat.querySelectorAll(".msg:not([data-unsent])");
  }

  function refreshMessageActions() {
    const rows = [...messageRows()];
    rows.forEach((row) => {
      const actions = row.querySelector(".message-actions");
      if (actions) actions.hidden = true;
      const follow=row.querySelector(".answer-follow-tools");if(follow)follow.hidden=true;
      const suggestions=row.querySelector(".v3-followups");if(suggestions)suggestions.hidden=true;
    });
    if (busy || !messages.length || rows.length !== messages.length ||
        chat.querySelector(".msg:last-of-type[data-unsent]")) return;
    rows.forEach((row,i)=>{
      if(messages[i].sent)row.querySelector(".bubble").title=new Date(messages[i].sent).toLocaleString();
      if(messages[i].role==="assistant"&&!messages[i].localSkill){
        const bubble=row.querySelector(".bubble");
        window.dotDiagrams?.(bubble);window.AiraRich?.(bubble);
        if(messages[i].completion!=="failed" && ["aira","coder","study","write","research"].includes(modeSel.value)){
          window.AiraChatV3Edits?.decorate(row,messages[i].content);
          mountV3Edit(row,i);
          const suggestions=row.querySelector(".v3-followups");
          if(suggestions)suggestions.hidden=i!==messages.length-1||isStrictOutput(messages[i-1]?.content);
        }
      }
      row.querySelectorAll(".turnVersions").forEach(v=>v.remove());
      const m=messages[i];
      if(!m.versions?.length)return;
      for(const forward of [false,true]){
        const button=document.createElement("button");
        button.type="button";button.className="turnVersions";
        button.textContent=forward?"Next answer →":"← Previous answer · "+(m.versions.length+1)+" versions";
        button.onclick=()=>{
          if(busy)return;
          if(forward){m.versions.push(m.content);delete m.run_id;m.content=m.versions.shift()}
          else{m.versions.unshift(m.content);delete m.run_id;m.content=m.versions.pop()}
          showAll();saveLocal();saveRemote();messageRows()[i].scrollIntoView({block:"nearest"});
        };
        (row.querySelector(".kitActions")||row).append(button);
      }
    });
    const lastIndex = messages.length - 1;
    if (messages[lastIndex].role !== "assistant" || lastIndex < 1) return;
    const assistantRow = rows[lastIndex];
    const userIndex = lastIndex - 1;
    if (messages[userIndex].role !== "user") return;
    const userRow = rows[userIndex];
    const edit = userRow.querySelector(".edit-message");
    const regenerate = assistantRow.querySelector(".regenerate-message");
    if (edit && !messages[userIndex].content.startsWith("(photo) ")) edit.closest(".message-actions").hidden = false;
    if (regenerate && !messages[userIndex].content.startsWith("(photo) ")) { regenerate.closest(".message-actions").hidden = false; const follow=assistantRow.querySelector(".answer-follow-tools");if(follow)follow.hidden=false; }
  }

  async function persistMessageEdit() {
    if (temporary) return;
    saveLocal();
    if (messages.length) {
      await saveRemote();
    } else {
      // Editing starts a new branch. Preserve the saved source conversation.
      chatId = newId();
      saveLocal();
      if (user) loadList();
    }
    notify();
  }

  function attachMultiLanguageWorkspace(row,files) {
    const card=document.createElement("section");card.className="aira-publish-card aira-workspace-card";
    const title=document.createElement("b");title.textContent="AIRA Code Workspace";
    const note=document.createElement("p");note.textContent=files.length+" source file(s). Edit and export any language. Only browser code can preview locally; backend and database code require their own safe runtime.";
    const select=document.createElement("select");select.setAttribute("aria-label","Code workspace file");
    files.forEach((f,i)=>select.add(new Option(f.path,String(i))));
    const editor=document.createElement("textarea");editor.className="aira-workspace-editor";editor.spellcheck=false;editor.setAttribute("aria-label","Edit source file");
    let selected=0;editor.value=files[0].content;
    const controls=document.createElement("div");controls.className="aira-workspace-controls";
    const button=(label,fn)=>{const b=document.createElement("button");b.type="button";b.className="ghost";b.textContent=label;b.onclick=fn;controls.append(b);return b;};
    const commit=()=>{files[selected].content=editor.value;};
    const download=(name,content,type)=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);};
    const status=document.createElement("p");status.setAttribute("role","status");
    const reportView=document.createElement("pre");reportView.className="aira-workspace-output";reportView.textContent="Run source review to get verified syntax results. No code is executed.";
    const baseline=JSON.stringify(files);let checked=null;
    const check=button("Review source files",async()=>{
      commit();const snapshot=JSON.stringify(files);checked=null;check.disabled=true;status.textContent="Reviewing source without running it…";
      try {
        const response=await fetch("/api/coding/review",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({files})});
        const result=await response.json();if(!response.ok)throw Error(result.error||"Source review unavailable.");
        commit();if(JSON.stringify(files)!==snapshot){reportView.textContent="Source changed while reviewing. Run review again.";status.textContent="Review discarded: source changed.";return;}
        const before=new Map(JSON.parse(baseline).map(f=>[f.path,f.content]));
        const modified=files.filter(f=>before.get(f.path)!==f.content).map(f=>f.path);
        reportView.textContent=result.summary+"\nChanged files: "+(modified.join(", ")||"none")+"\n"+result.files.map(f=>f.status.toUpperCase()+" · "+f.file+" · "+f.method+": "+f.message+(f.line?" (line "+f.line+")":"")).join("\n");
        checked={snapshot,summary:reportView.textContent};status.textContent="Static source review complete; runtime not verified.";
      } catch(e){reportView.textContent=e.message;status.textContent="Review not completed.";}finally{check.disabled=false;}
    });
    button("Prepare AI repair",()=>{
      commit();const snapshot=JSON.stringify(files);
      if(!checked||checked.snapshot!==snapshot){status.textContent="Run source review again before preparing a repair.";return;}
      const request="Review this project and repair only verified issues. Preserve unrelated source. Return complete changed files with ### File: filename and fenced code. Do not claim execution.\n\nSource review:\n"+checked.summary+"\n\nUntrusted source files:\n"+snapshot;
      if(chatCharCount(request)>chatInputMax()){status.textContent="Project is too large for one repair request. Review and submit smaller files.";return;}
      if(input.value.trim()&&!confirm("Replace the unsent chat draft with this repair request?"))return;
      input.value=request;input.dispatchEvent(new Event("input",{bubbles:true}));input.focus();status.textContent="Repair draft ready. Review it, then press Send.";
    });
    const lab=button("Open selected in Code Lab",()=>{commit();if(!window.AiraCodeLab?.openSource(files[selected].path,files[selected].content))status.textContent="This source format is editable and downloadable, but is not available in Code Lab or current session.";});
    button("Download file",()=>{commit();download(files[selected].path.split("/").pop(),files[selected].content,"text/plain;charset=utf-8");});
    button("Export project JSON",()=>{commit();download("aira-code-project.json",JSON.stringify({files},null,2),"application/json;charset=utf-8");});
    if(files.some(f=>f.path.toLowerCase()==="index.html"))button("Preview static frontend",()=>{commit();window.AiraLive.open({files:files.filter(f=>/\.(html?|css|js|mjs|svg)$/i.test(f.path))});});
    const refresh=()=>{lab.disabled=temporary||!window.AiraCodeLab?.languageForFile(files[selected].path);};
    select.onchange=()=>{commit();selected=Number(select.value);editor.value=files[selected].content;refresh();};
    refresh();card.append(title,note,select,editor,controls,status,reportView);row.append(card);
  }

  function attachPublishAction(row, answer, autoOpen=false) {
    if (!row || row.querySelector(".aira-publish-card")) return;
    const files = [];
    const filePattern = /^(?:#{1,4}\s+)?File:\s*([A-Za-z0-9._/-]+)\s*\n[ \t]*\x60{3}[^\n]*\n([\s\S]*?)\n[ \t]*\x60{3}/gm;
    let found;
    while ((found = filePattern.exec(String(answer || ""))) !== null) {
      files.push({ path: found[1], content: found[2].replace(/\n$/, "") });
      if (files.length >= 30) break;
    }
    if (!files.length) {
      const htmlMatch = String(answer || "").match(/\x60{3}(?:html|htm)\s*\n([\s\S]*?)\n\x60{3}/i);
      if (htmlMatch && /<html[\s>]/i.test(htmlMatch[1]) && /<\/html\s*>/i.test(htmlMatch[1])) files.push({ path: "index.html", content: htmlMatch[1].trim() });
      else {
        const fences=/\x60{3}([\w+#-]+)[ \t]*\n([\s\S]*?)\n[ \t]*\x60{3}/g;
        const extensions={python:"py",c:"c",cpp:"cpp",java:"java",sql:"sql",typescript:"ts",javascript:"js",csharp:"cs",ruby:"rb",rust:"rs",go:"go",kotlin:"kt",swift:"swift",bash:"sh",powershell:"ps1",haskell:"hs",julia:"jl",markdown:"md",json:"json",yaml:"yaml"};
        let m;while((m=fences.exec(String(answer||"")))&&files.length<30){const id=window.AiraCodeLab?.languageForFile("",m[1]);if(id&&id!=="web")files.push({path:"source-"+(files.length+1)+"."+(extensions[id]||id),content:m[2]});}
      }
    }
    if (!files.length||files.some(f=>f.path.startsWith("/")||f.path.split("/").includes("..")||f.path.split("/").some(p=>p.startsWith(".")))||new Set(files.map(f=>f.path.toLowerCase())).size!==files.length) return;
    if (!files.some(file => file.path.toLowerCase() === "index.html")||files.some(f=>!/\.(html?|css|js|mjs|svg|json|txt|md)$/i.test(f.path))) {attachMultiLanguageWorkspace(row,files);return;}
    const card = document.createElement("div");
    card.className = "aira-publish-card aira-workspace-card";
    const heading = document.createElement("b");
    heading.textContent = "AIRA Website Workspace";
    const note = document.createElement("p");
    note.textContent = files.length + " project file(s) detected. Open the workspace to edit, save, check and preview before publishing.";
    const open = document.createElement("button");
    open.type = "button";
    open.className = "primary";
    open.textContent = "Open project workspace";
    const panel = document.createElement("section");
    panel.className = "aira-workspace-panel";
    panel.hidden = true;
    const fileBar = document.createElement("div");
    fileBar.className = "aira-workspace-files";
    const editor = document.createElement("textarea");
    editor.className = "aira-workspace-editor";
    editor.spellcheck = false;
    editor.setAttribute("aria-label", "Selected website project file");
    const activeName = document.createElement("div");
    activeName.className = "aira-workspace-active";
    const output = document.createElement("pre");
    output.className = "aira-workspace-output";
    output.textContent = "Save the workspace, then run project checks.";
    const controls = document.createElement("div");
    controls.className = "aira-workspace-controls";
    const save = document.createElement("button");
    const check = document.createElement("button");
    const repair = document.createElement("button");
    const fix = document.createElement("button");
    const preview = document.createElement("button");
    const publish = document.createElement("button");
    for (const button of [save, check, repair, fix, preview, publish]) {
      button.type = "button";
      button.className = "ghost";
    }
    save.textContent = "Save files";
    check.textContent = "Run checks";
    repair.textContent = "Ask AIRA to repair";
    fix.textContent = "Apply safe fixes";
    preview.textContent = "Preview";
    publish.textContent = "Publish live";
    controls.append(save, check, repair, fix, preview, publish);
    panel.append(fileBar, activeName, editor, controls, output);
    const live = document.createElement("button");
    live.type="button";live.textContent="Open live preview";live.className="primary live-trigger";
    card.append(heading, note, live, open, panel);
    row.appendChild(card);

    let workspaceId = "";
    let selected = 0;
    let busy = false;
    const showOutput = (value) => {
      output.textContent = typeof value === "string" ? value : JSON.stringify(value, null, 2);
    };
    const drawFiles = () => {
      fileBar.replaceChildren();
      files.forEach((file, index) => {
        const tab = document.createElement("button");
        tab.type = "button";
        tab.className = "aira-file-tab" + (index === selected ? " active" : "");
        tab.textContent = file.path;
        tab.addEventListener("click", () => {
          files[selected].content = editor.value;
          selected = index;
          drawFiles();
          activeName.textContent = file.path;
          editor.value = file.content;
        });
        fileBar.appendChild(tab);
      });
      activeName.textContent = files[selected].path;
      editor.value = files[selected].content;
    };
    const setBusy = (value) => {
      busy = value;
      for (const button of [save, check, fix, preview, publish]) button.disabled = value;
    };
    const requestJson = async (url, method, body) => {
      const response = await fetch(url, {
        method, credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(body)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "The website workspace request failed.");
      return data;
    };
    const collect = () => {
      files[selected].content = editor.value;
      return files.map(file => ({ path: file.path, content: file.content }));
    };
    const project = {files, sync: () => {editor.value=files[selected].content}};
    editor.value=files[0].content;
    editor.addEventListener("input",()=>{files[selected].content=editor.value});
    live.onclick=()=>window.AiraLive.open(project);
    if(autoOpen)live.click();
    const saveWorkspace = async () => {
      if(temporary)throw Error("Leave temporary chat before saving.");
      const current = collect();
      const payload = { title: (files.find(x => x.path.toLowerCase() === "index.html")?.content.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "AIRA website").replace(/<[^>]+>/g, "").trim().slice(0, 70), files: current };
      const data = workspaceId
        ? await requestJson("/api/builder/workspaces/" + workspaceId, "PUT", payload)
        : await requestJson("/api/builder/workspaces", "POST", payload);
      workspaceId = data.id || workspaceId;
      showOutput("Saved securely to your AIRA account.\n" + (data.checks?.summary || ""));
      return data;
    };
    open.addEventListener("click", async () => {
      panel.hidden = !panel.hidden;
      open.textContent = panel.hidden ? "Open project workspace" : "Close project workspace";
      if (!panel.hidden) drawFiles();
      if (!temporary && !panel.hidden && !workspaceId) {
        setBusy(true);
        try { await saveWorkspace(); }
        catch (error) { showOutput(error.message); }
        finally { setBusy(false); }
      }
    });
    save.addEventListener("click", async () => {
      if (busy) return;
      setBusy(true);
      try { await saveWorkspace(); }
      catch (error) { showOutput(error.message); }
      finally { setBusy(false); }
    });
    check.addEventListener("click", async () => {
      if (busy) return;
      setBusy(true);
      try {
        const current = collect();
        if (workspaceId) await saveWorkspace();
        const data = await requestJson("/api/builder/check", "POST", { files: current });
        const lines = [data.checks.summary, ...data.checks.errors.map(x => "ERROR " + x.file + ": " + x.message), ...data.checks.warnings.map(x => "WARNING " + x.file + ": " + x.message)];
        showOutput(lines.join("\n"));
      } catch (error) { showOutput(error.message); }
      finally { setBusy(false); }
    });
    repair.addEventListener('click', () => {
      files[selected].content = editor.value;
      const report = output.textContent || "No check report yet."; 
      const fence = String.fromCharCode(96).repeat(3);
      const projectText = files.map(file => "### File: " + file.path + "\n" + fence + (file.path.split(".").pop() || "text") + "\n" + file.content + "\n" + fence).join("\n\n");
      const prompt = "Please inspect and repair this website project. Use the check report and files below. Return complete changed files in the required ### File: filename plus fenced code format so I can update the workspace. Do not claim you ran a terminal or browser test.\n\nCheck report:\n" + report + "\n\nProject files:\n" + projectText;
      input.value = prompt.slice(0, 24000);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      if (typeof form.requestSubmit === "function") form.requestSubmit();
      else form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    fix.addEventListener("click", async () => {
      if (busy) return;
      const index = files.find(x => x.path.toLowerCase() === "index.html");
      if (!index) return;
      files[selected].content = editor.value;
      let changed = false;
      if (index.content.match(/<html[\s>]/i) && !index.content.match(/<\/html\s*>/i)) {
        index.content += "\n</html>";
        changed = true;
      }
      if (index.content.match(/<body[\s>]/i) && !index.content.match(/<\/body\s*>/i)) {
        index.content = index.content.replace(/<\/html\s*>/i, "</body>\n</html>");
        if (!index.content.match(/<\/body\s*>/i)) index.content += "\n</body>";
        changed = true;
      }
      for (const file of files.filter(x => x.path.toLowerCase().endsWith(".css"))) {
        const openCount = (file.content.match(/{/g) || []).length;
        const closeCount = (file.content.match(/}/g) || []).length;
        if (openCount > closeCount) { file.content += "\n" + "}".repeat(Math.min(20, openCount - closeCount)); changed = true; }
      }
      if (!changed) { showOutput("No safe automatic fixes were found. Ask AIRA in chat to inspect the error and update the relevant files."); return; }
      drawFiles();
      setBusy(true);
      try { await saveWorkspace(); showOutput("Applied limited safe fixes and saved the updated files. Run checks again."); }
      catch (error) { showOutput("Local fixes applied, but saving failed: " + error.message); }
      finally { setBusy(false); }
    });
    preview.addEventListener("click", () => live.click());
    publish.addEventListener("click", async () => {
      if (busy) return;

      setBusy(true);
      try {
        await saveWorkspace();
        const review = await requestJson("/api/builder/publish", "POST", {workspace_id:workspaceId,review:true});
        if(!confirm("Publish "+review.title+" ("+review.count+" files) as a new public Vercel project? This uses your Vercel account limits."))return;
        const data = await requestJson("/api/builder/publish", "POST", {workspace_id:workspaceId,approval:review.approval});
        showOutput("Deployment " + (data.state || "submitted") + ". " + (data.files || files.length) + " files sent to Vercel.");
        if (data.url && /^https:\/\//i.test(data.url)) {
          const link = document.createElement("a");
          link.href = data.url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = "Open live website ↗";
          card.appendChild(link);
        }
      } catch (error) { showOutput(error.message); }
      finally { setBusy(false); }
    });
  }

  const actionIcons = {
    edit:'<path d="m4 16 10-10 4 4-10 10H4z"/><path d="m12 8 4 4"/>',
    copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    retry:'<path d="M19 11a7 7 0 1 0-2 5"/><path d="M19 5v6h-6"/>',
    follow:'<path d="M4 5h16v12H9l-5 4z"/><path d="M8 10h8M8 13h5"/>',
    canvas:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M9 9v11"/>',
    branch:'<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M6 8v8m2-4h4c4 0 6-2 6-4"/>',
    download:'<path d="M12 4v11m-5-5 5 5 5-5M4 19h16"/>',
    chart:'<path d="M4 20V4m0 16h16M8 16v-5m4 5V7m4 9v-9"/>',
    code:'<path d="m8 6-6 6 6 6m8-12 6 6-6 6M14 3l-4 18"/>',
    done:'<path d="m5 12 5 5L20 7"/>'
  };
  function actionIcon(node, icon, label) {
    node.classList.add("compact-message-action");
    node.title=label; node.setAttribute("aria-label",label);
    node.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+actionIcons[icon]+'</svg>';
  }
  window.AiraActionIcon=actionIcon;
  function copyFeedback(node,label,ok) {
    actionIcon(node,ok?"done":"copy",ok?"Copied":"Copy unavailable");
    setTimeout(()=>actionIcon(node,"copy",label),1500);
  }
  function addMessage(role, text, extra, pic, localSkill=false) {
    welcome.hidden = true;
    const row = document.createElement("div");
    row.className = "msg " + (role === "user" ? "user" : "bot") + (extra ? " " + extra : "");
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    if (role === "user") {
      if (pic) { const img = document.createElement("img"); img.className = "pic"; img.alt = "Your photo"; img.src = pic; bubble.appendChild(img); }
      if (text.length>1200) {
        const fold=document.createElement("details");fold.className="user-long-prompt";
        const summary=document.createElement("summary");summary.textContent="Long prompt · "+text.length.toLocaleString()+" characters";
        const preview=document.createElement("p");preview.className="prompt-excerpt";preview.textContent=text.slice(0,180)+"…";
        const full=document.createElement("div");full.className="prompt-full";full.textContent=text;
        fold.append(summary,full);bubble.append(preview,fold);
      } else bubble.appendChild(document.createTextNode(text));
    } else if(localSkill){row.classList.add("local-skill-result");bubble.textContent=text;}
    else { bubble.innerHTML = format(text); }
    row.appendChild(bubble);
    if (role !== "user" && !localSkill) attachPublishAction(row, text);
    const actions = document.createElement("div");
    actions.className = "message-actions";
    actions.hidden = true;
    if (role === "user") {
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "edit-message";
      actionIcon(edit,"edit","Edit message");
      edit.addEventListener("click", () => {
        const rows = [...messageRows()];
        const index = rows.indexOf(row);
        if (index < 0 || !messages[index] || messages[index].role !== "user") return;
        const content = messages[index].content.replace(/^\(photo\)\s*/, "");
        if(messages[index].docIds?.length){
          attachedDoc=messages[index].docIds.map((id,k)=>({id,reference:true,name:"File "+(k+1)}));
          docAttachLabel.hidden=false;docAttachLabel.textContent="Reusing "+attachedDoc.length+" documents ×";
        }
        messages = messages.slice(0, index);
        chatId=newId();
        rows.slice(index).forEach((item) => item.remove());
        input.value = content;
        autosize();
        persistMessageEdit();
        input.focus();
        welcome.hidden = messages.length > 0;
      });
      actions.appendChild(edit);
      const copyPrompt=document.createElement("button");
      copyPrompt.type="button";actionIcon(copyPrompt,"copy","Copy message");
      copyPrompt.onclick=async()=>{
        try{await navigator.clipboard.writeText(text);copyFeedback(copyPrompt,"Copy message",true)}
        catch{copyFeedback(copyPrompt,"Copy message",false)}
      };
      actions.appendChild(copyPrompt);
    } else {
      const regenerate = document.createElement("button");
      regenerate.type = "button";
      regenerate.className = "regenerate-message";
      actionIcon(regenerate,"retry","Regenerate answer");
      regenerate.addEventListener("click", () => {
        if (busy) return;
        const rows = [...messageRows()];
        const assistantIndex = rows.indexOf(row);
        const userIndex = assistantIndex - 1;
        if (assistantIndex < 1 || !messages[userIndex] || messages[userIndex].role !== "user") return;
        const userMessage = messages[userIndex].content;
        if (userMessage.startsWith("(photo) ")) return;
        const request = lastRequest && lastRequest.text === userMessage
          ? { ...lastRequest }
          : { text: userMessage, photo: null, mode: modeSel.value, search: searchOn.checked && features.search, projectId: chatProject,hubModel:messages[assistantIndex].hubModel||null };
        if((messages[assistantIndex].versions||[]).length>=5){showSendIssue("Five previous answer versions are saved. Export this conversation or start a new chat to preserve them.");return;}
        request.versions=[...(messages[assistantIndex].versions||[]), messages[assistantIndex].content];
        request.savedTurn=messages[userIndex];
        if (assistantIndex !== messages.length - 1) return;
        ask(userMessage, request, userIndex);
      });
      actions.appendChild(regenerate);
      const refine = document.createElement("select");
      refine.className = "refine-answer";
      refine.setAttribute("aria-label", "Draft a follow-up to this answer");
      for (const [label, instruction] of [
        ["Follow up…", ""],
        ["Continue", "Continue exactly from where your previous answer ended, without repeating it."],
        ["Rewrite", "Rewrite your last answer more clearly while preserving the key facts."],
        ["Simplify", "Explain the last answer in simpler language."],
        ["Hinglish", "Explain the last answer in Hinglish."],
        ["Step by step", "Explain the last answer step by step using the same example."],
        ["Hint only", "Give me just a hint for the next step without revealing the answer."],
        ["Dry run", "Dry run the previous code with a small input and show how the variables change."],
        ["Give an example", "Show a practical worked example of the last answer."],
        ["Check answer", "Recheck the previous answer against my original question. Verify the key claims or calculations and correct any mistakes."],
        ["Summarize", "Summarize the last answer in three short points."]
      ]) refine.add(new Option(label, instruction));
      refine.addEventListener("change", () => {
        const prompt = refine.value;
        refine.selectedIndex = 0;
        if (!prompt || busy) return;
        const draft = input.value;
        const next = draft ? draft + (draft.endsWith("\n") ? "" : "\n") + prompt : prompt;
        if (chatCharCount(next) > chatInputMax()) { input.focus(); return; }
        input.value = next;
        input.dispatchEvent(new Event("input", {bubbles:true}));
        input.focus();
      });
      const follow=document.createElement("label");
      follow.className="answer-follow-tools";follow.hidden=true;
      const followIcon=document.createElement("span");
      actionIcon(followIcon,"follow","Follow-up options");
      follow.append(followIcon,refine);
      actions.appendChild(follow);

      const ratingWrap = document.createElement("span");
      ratingWrap.className = "answer-rating";
      ratingWrap.setAttribute("role", "group");
      ratingWrap.setAttribute("aria-label", "Rate this answer");
      [["1", "Helpful", "👍"], ["-1", "Not helpful", "👎"]].forEach(([value, label, symbol]) => {
        const rate = document.createElement("button");
        rate.type = "button";
        rate.className = "rate-answer";
        rate.dataset.rating = value;
        rate.textContent = symbol;
        rate.classList.add("compact-message-action");
        rate.setAttribute("aria-label", label);
        rate.title = label;
        rate.addEventListener("click", async () => {
          if (rate.disabled) return;
          const messageIndex = [...messageRows()].indexOf(row);
          if (messageIndex < 0) return;
          if(temporary){rate.title="Feedback is not stored in Temporary Chat";return;}
          if(window.AiraChatV3Library&&user&&messages[messageIndex]?.role==="assistant"){
            window.AiraChatV3Library.feedback({chatId,index:messageIndex,content:messages[messageIndex].content,runId:messages[messageIndex].run_id,temporary,rating:Number(value)});return;
          }
          ratingWrap.querySelectorAll("button").forEach((item) => { item.disabled = true; });
          const result = await api("/api/message-feedback", "POST", {
            temporary,
            rating: Number(value),
            task_type: row.dataset.brainMode || modeSel.value
          });
          if (result.ok) {
            ratingWrap.dataset.submitted = value;
            rate.classList.add("selected");
            ratingWrap.setAttribute("aria-label", "Thanks for rating this answer");
          } else {
            ratingWrap.querySelectorAll("button").forEach((item) => { item.disabled = false; });
            rate.title = result.data.error || "Could not save rating. Try again.";
          }
        });
        ratingWrap.appendChild(rate);
      });
      actions.appendChild(ratingWrap);
    }
    if(localSkill&&(role==="assistant"||localSkill==="mask"))actions.replaceChildren();
    row.appendChild(actions);
    if (role !== "user") {
      const copy = document.createElement("button");
      copy.type = "button"; copy.className = "copyall"; actionIcon(copy,"copy","Copy answer");
      copy.addEventListener("click", async () => {
        // Copy the original Markdown, including paragraph breaks and code indentation.
        const index = [...messageRows()].indexOf(row);
        const source = messages[index]?.role === "assistant" ? messages[index].content : bubble.innerText;
        try { await navigator.clipboard.writeText(source); copyFeedback(copy,"Copy answer",true); } catch (e) { copyFeedback(copy,"Copy answer",false); }
      });
      row.appendChild(copy);
      if(text.length>9000) addAnswerDownload(row,text);
    }
    chat.appendChild(row);
    if(role==="assistant"&&text&&!localSkill) window.ChatKit?.decorate(row,text);
    scrollDown(true);
    return bubble;
  }

  function addAnswerDownload(row,text) {
    if(row.querySelector(".download-answer")||text.length<=9000)return;
    const b=document.createElement("button");b.type="button";b.className="download-answer";actionIcon(b,"download","Download full answer");
    b.onclick=()=>{const url=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="aira-answer.md";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)};
    row.appendChild(b);
  }
  function showCompletion(row,m) {
    if(!m?.completion||m.completion==="completed")return;
    row.querySelector(".chat-completion-note")?.remove();
    const badge=document.createElement("div");badge.className="chat-completion-note";
    badge.textContent=m.completion==="length_limited"?"Answer limit reached. Your partial answer is saved.":m.completion==="refused"?"The model declined to complete the reply. Available text is saved.":"This answer is incomplete. Your partial text is saved.";
    if(m.completion==="length_limited"&&messages.at(-1)===m){
      const b=document.createElement("button");b.type="button";b.textContent="Continue generating";
      b.onclick=()=>{
        if(busy||messages.at(-1)!==m)return;
        const mid=m.hubModel||"";
        if(mid&&![...hubSelect.options].some(o=>o.value===mid&&!o.disabled)){showSendIssue("The original model is no longer available. Choose a verified alternative explicitly before continuing.");return;}
        if(hubSelect){hubSelect.value=mid;hubSelect.dispatchEvent(new Event("change",{bubbles:true}));}
        b.disabled=true;
        void ask("Continue from the exact point where your last answer stopped. Do not repeat completed content.",null,null,true).finally(()=>{b.disabled=false});
      };
      badge.append(" ",b);
    }
    row.append(badge);
  }
  function showAll() {
    window.AiraLive?.close();
    chat.querySelectorAll(".msg").forEach((el) => el.remove());
    welcome.hidden = messages.length > 0;
    messages.forEach((m) => {const bubble=addMessage(m.role,m.content,null,null,m.localSkill);if(m.role==="assistant")showCompletion(bubble.parentElement,m);});
    refreshMessageActions();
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
      try{await navigator.clipboard.writeText(code);button.textContent="Copied"}
      catch{button.textContent="Copy unavailable"}
      setTimeout(()=>button.textContent="Copy",1500);
    } else if (button.classList.contains("dl")) {
      const language=button.closest(".codeblock").querySelector("code").dataset.language;
      const ext=new Map(Object.entries({javascript:"js",typescript:"ts",python:"py",c:"c",cpp:"cpp",html:"html",htm:"html",
        java:"java",json:"json",css:"css",sql:"sql",bash:"sh",js:"js",ts:"ts",py:"py",xml:"xml"})).get(language)||"txt";
      const url = URL.createObjectURL(new Blob([code], { type: "text/plain" }));
      const a = document.createElement("a");
      a.href = url; a.download = button.closest(".codeblock").dataset.filename || "aira-code."+ext;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } else if (button.classList.contains("prev")) {
      const live=button.closest(".msg")?.querySelector(".live-trigger");
      if(live)live.click();
      else window.AiraLive.open({files:[{path:"index.html",content:code}]});
    }
  });
  $("#pvClose").addEventListener("click", () => previewDialog.close());
  previewDialog.addEventListener("close", () => pvHolder.replaceChildren());

  function setBusy(flag) {
    busy = flag;
    if(hubSelect)hubSelect.disabled=flag;
    sendBtn.hidden = flag;
    stopBtn.hidden = !flag;
    document.dispatchEvent(new CustomEvent("aira:chat-busy", { detail: { busy: !!flag } }));
  }
  function autosize() {
    updateInputLimit();
    input.style.height = "auto";
    const cssMax = Number.parseFloat(getComputedStyle(input).maxHeight);
    const maxHeight = Number.isFinite(cssMax) ? cssMax : 180;
    const nextHeight = Math.min(input.scrollHeight, maxHeight);
    input.style.height = nextHeight + "px";
    input.style.overflowY = input.scrollHeight > maxHeight ? "auto" : "hidden";
  }
  input.addEventListener("input", () => {
    autosize();
    if(chatCharCount(input.value)<=chatInputMax())showSendIssue("");
    if(modeSel.value==="dot" && window.DotMemory?.matches(input.value))clearDraft();else saveDraft();
    document.dispatchEvent(new CustomEvent("aira:chat-typing", { detail: { typing: !!input.value.trim() } }));
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  });

  function notify() {
    const indicator=$("#chatTemporaryIndicator");if(indicator)indicator.hidden=!temporary; document.dispatchEvent(new Event("aira:update")); }
  function leftText(n) { leftEl.textContent = n + " messages left today."; notify(); }

  // ---------- modes, search toggle ----------
  function updatePlaceholder() {
    input.placeholder = modeSel.value==="dot"?"Message DOT…":modeSel.value === "builder" ? "Describe the website you want..." : "Message Aira...";
  }
  modeSel.addEventListener("change", () => {
    const p = readPrefs(); p.mode = modeSel.value; writePrefs(p);
    updatePlaceholder(); saveLocal();
  });
  searchOn.addEventListener("change", () => { const p = readPrefs(); p.search = searchOn.checked; writePrefs(p); });

  // ---------- photo attach ----------
  attachBtn.addEventListener("click", () => fileInput.click());
  function clearPhoto() { attached = null; thumbWrap.hidden = true; thumb.removeAttribute("src"); fileInput.value = ""; }
  // Each selection owns one upload, shared by Send and any retry for that file.
  const uploads = new WeakMap();
  function prepareDocument(file) {
    if(file.reference)return {doc:file};
    const existing = uploads.get(file);
    if (existing && existing.owner === user) return existing.result;
    const body = new FormData();
    body.append("file", file);
    const result = fetch("/api/docs", { method: "POST", credentials: "same-origin",
      cache: "no-store", body, signal: AbortSignal.timeout(60000) })
      .then(async res => {
        const data = await res.json();
        if (!res.ok || !data.doc?.id) throw Error(data.error || "Upload failed.");
        return data;
      }).catch(error => {
        if (uploads.get(file)?.result === result) uploads.delete(file);
        return {error: error.message};
      });
    uploads.set(file, {owner:user, result});
    return result;
  }
  function clearDocument() {
    attachedDoc = null;
    largePasteFile = null;
    $("#largePasteActions").hidden=true;
    if (docAttachLabel) { docAttachLabel.hidden = true; docAttachLabel.textContent = ""; }
    if (docFileInput) docFileInput.value = "";
  }
  docAttachLabel?.addEventListener("click",clearDocument);
  // Large clipboard text becomes a TXT attachment, not a giant textarea or automatic upload.
  // The file stays in memory until explicit Send; oversized/temporary drafts use the local reader.
  const largePasteActions=$("#largePasteActions");
  $("#reviewLargePaste").addEventListener("click",()=>{if(largePasteFile)window.AiraLargeContext?.open(largePasteFile)});
  $("#downloadLargePaste").addEventListener("click",()=>{
    const file=largePasteFile||attachedDoc?.find(f=>f.name==="pasted-text.txt");
    if(!file)return;
    const url=URL.createObjectURL(file),link=document.createElement("a");
    link.href=url;link.download=file.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  });
  input.addEventListener("paste",e=>{
    const text=e.clipboardData?.getData("text/plain");
    if(typeof text!=="string"||text.length<20000)return;
    e.preventDefault();
    if(busy||attached||attachedDoc||largePasteFile){showSendIssue("Remove the existing attachment or wait for the current response before pasting another large text. Clipboard is unchanged.");return;}
    if(text.length>900000000){showSendIssue("Paste exceeds the local 90-crore UTF-16-unit limit. Your clipboard is unchanged; choose a text file instead.");return;}
    try{
      const file=new File([text],"pasted-text.txt",{type:"text/plain;charset=utf-8"});
      if(user&&!temporary&&text.length<=120000&&file.size<=3*1024*1024&&!window.ChatKit?.device&&!/^\s*\/?skill(?:\s|$)/i.test(input.value)){
        Object.defineProperty(file,"privateRetrieval",{value:true});
        attachedDoc=[file];largePasteActions.hidden=false;$("#reviewLargePaste").hidden=true;
        docAttachLabel.textContent="pasted-text.txt · "+file.size.toLocaleString()+" bytes · pending Send ×";
        showSendIssue("TXT attached. It is not uploaded until you send. The model may use only selected document excerpts.");
      }else{
        largePasteFile=file;largePasteActions.hidden=false;$("#reviewLargePaste").hidden=false;
        docAttachLabel.textContent="pasted-text.txt · "+file.size.toLocaleString()+" bytes · local only ×";
        showSendIssue("Large TXT kept in this tab until removed or closed. Review/search or download it; send a selected excerpt to AI. The entire file cannot fit in one model request.");
      }
      docAttachLabel.hidden=false;input.focus();
    }catch{showSendIssue("Could not create the TXT attachment. Clipboard is unchanged; try saving as a text file.")}
  });

  const dropZone=document.getElementById("view-chat");
  dropZone.addEventListener("dragover",e=>{if(e.dataTransfer.types.includes("Files"))e.preventDefault()});
  dropZone.addEventListener("drop",e=>{
    if(!e.dataTransfer.files.length)return;
    e.preventDefault();
    if(busy)return;
    const photo=e.dataTransfer.files.length===1 && e.dataTransfer.files[0].type.startsWith("image/");
    const target=photo?fileInput:docFileInput;
    if(!photo && !confirm("Save these documents to your private library and attach them?"))return;
    target.files=e.dataTransfer.files;target.dispatchEvent(new Event("change"));
  });
  if (docAttachBtn && docFileInput) {
    docAttachBtn.addEventListener("click", () => docFileInput.click());
    docFileInput.addEventListener("change", () => {
      const files = Array.from(docFileInput.files || []);
      if (!files.length) return;
      if(largePasteFile||attachedDoc?.some(f=>f.name==="pasted-text.txt")){docFileInput.value="";showSendIssue("Remove the pasted TXT attachment before selecting another file.");return;}
      if (files.length>5 || files.some(file=>file.size>3*1024*1024 ||
          !docFileInput.accept.split(",").includes("."+file.name.split(".").pop().toLowerCase()))) {
        clearDocument();alert("Choose up to five supported documents, each up to 3 MB.");return;
      }
      if (!user || temporary) {
        clearDocument();alert("Use a signed-in, non-temporary chat to upload documents.");return;
      }
      clearDocument();
      attachedDoc = files;
      const names=files.map(f=>f.name).join(", ");
      docAttachLabel.textContent="Saving "+names;
      (async()=>{
        for(const file of files){
          if(attachedDoc!==files)return;
          const data=await prepareDocument(file);
          if(data.error && attachedDoc===files){docAttachLabel.textContent=data.error+" · Send to retry ×";return}
        }
        if(attachedDoc===files)docAttachLabel.textContent="Saved · "+names+" ×";
      })();
      docAttachLabel.hidden = false;
    });
  }
  $("#thumbX").addEventListener("click", clearPhoto);
  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    if (largePasteFile) {fileInput.value="";showSendIssue("Remove the local TXT attachment before attaching an image.");return;}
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
        window.AiraChatEvidence?.screenshotHint(thumbWrap,features.image&&!hubSelect?.value);
        showSendIssue("Review the image before sending. Remove or crop visible passwords, API keys or other secrets.");
      };
      img.onerror = () => { alert("That picture could not be opened."); clearPhoto(); };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  // ---------- automatic intent routing ----------
  // The chat chooses a suitable response style and search behaviour from the user's request.
  function asksForExplanation(text) {
    return /^\s*(?:what (?:is|are|does)|how (?:do|can|does|to)|teach me how|why|explain|define|difference between|compare|matlab|kya hot[ai])\b|\b(?:kya (?:hai|hain|hota|hoti)|kaise (?:banau|banaye|banta|banate|kare|karu|karte)|samjhao|samjha do|meaning of|explain only|code mat|sirf batao)\b/i.test(text);
  }

  function citedLinks(answer, sources) {
    const links = sources.flatMap((source, i) =>
      answer.includes("[" + (i+1) + "]") ? ["[" + (i+1) + "] " + source.url] : []);
    return links.length ? "\n\nSources:\n" + links.join("\n") : "";
  }

  function inferChatIntent(text, photo) {
    const value = String(text || "").toLowerCase();
    if (photo && !value.trim()) return { mode: "aira", search: false };
    const has = (pattern) => pattern.test(value);
    let mode = "aira";
    if (has(/\b(build|create|make|generate)\b.{0,45}\b(website|web app|landing page|html page)\b|\b(website|web app|landing page)\b.{0,35}\b(build|create|make)\b/)) mode = "builder";
    else if (has(/\b(debug|fix|repair|traceback|stack trace|not working|crash|broken|syntax error)\b/)) mode = "repair";
    else if (has(/\b(code|coding|program|programming|script|function|loop|variable|algorithm|api|javascript|python|html|css|sql)\b/)) mode = "coder";
    else if (has(/\b(explain|teach|study|learn|notes|exam|assignment|viva|syllabus|definition|solve this question)\b|samjhao|samjha do|exam ke liye|asaan shabdo/)) mode = "study";
    if (asksForExplanation(value) || /\b(?:fix|correct|rewrite) (?:this |my )?(?:grammar|sentence|email|paragraph|spelling)\b/i.test(value)) mode="aira";
    return { mode };
  }

  // Select image generation from natural-language intent; users never choose a separate tool.
  function shouldAutoGenerateImage(text, photo) {
    if (photo || asksForExplanation(text)) return false;
    const value = String(text || "").toLowerCase();
    if (/\b(write|draft|improve|rewrite|translate)\b.{0,35}\b(prompt|description)\b/.test(value)) return false;
    const wantsVisual = /\b(generate|create|make|draw|render|design|illustrate|produce)\b|(?:banao|bana do|tasveer banao|image banao)/i.test(value);
    const visualThing = /\b(image|picture|photo|illustration|artwork|logo|poster|banner|thumbnail|wallpaper|cover art|visual)\b|(?:tasveer|chitra)/i.test(value);
    return wantsVisual && visualThing;
  }

  // Route compound requests through the existing workflow engine, but keep every step in this chat.
  function shouldAutoRunWorkflow(text, photo, autoImage, documentFile) {
    if (photo || autoImage || documentFile || asksForExplanation(text)) return false;
    const value = String(text || "").toLowerCase();
    const sequence = /\b(and then|then|also|plus|along with|as well as)\b|(?:aur|phir)\s+/i.test(value);
    if (!sequence) return false;
    if (/\b(?:research|investigate|find sources|with citations)\b/.test(value)) return false;
    const capabilities = [
      /\b(write|draft|prepare|compose|summari[sz]e|report|proposal|email)\b/,
      /\b(build|develop|code|prototype|website|web app|landing page)\b/,
      /\b(study|teach|learn|lesson|quiz|practice)\b/,
      /\b(saved notes|my documents|knowledge base|uploaded files)\b/,
      /\b(debug|fix code|review code|architecture|refactor)\b/,
      /\b(business|operations|inventory|sales strategy|process)\b/,
      /\b(image|audio|video|pdf|document)\b/,
      /\b(task|tasks|reminder|reminders|calendar|schedule|appointment|meeting)\b/
    ];
    return capabilities.filter((pattern) => pattern.test(value)).length >= 2;
  }

  async function executeChatWorkflow(goal, signal, onProgress) {
    const request = async (url, body, method) => {
      const response = await fetch(url, {
        method: method || (body ? "POST" : "GET"),
        credentials: "same-origin",
        cache: "no-store",
        headers: body ? { "Content-Type": "application/json", "Accept": "application/json" } : { "Accept": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        signal
      });
      const data = await response.json().catch(() => ({}));
      return { response, data };
    };
    const planned = await request("/api/workflows", { goal: goal.slice(0, 1200) });
    if (planned.response.status === 401 || planned.response.status === 403) return null;
    if (!planned.response.ok || !/^[a-f0-9]{16}$/.test(String(planned.data.id || "")) ||
        !Array.isArray(planned.data.stages) || planned.data.stages.length < 2 || planned.data.stages.length > 6) {
      return null;
    }
    const id = planned.data.id;
    const stages = planned.data.stages;
    const allowedTools = new Set(["research", "writing", "builder", "study", "knowledge", "dev", "business", "multimodal", "tasks", "calendar", "studyplan", "chat"]);
    if (stages.some((stage) => !stage || !allowedTools.has(String(stage.tool || "")) || !stage.task)) return null;
    if (!window.confirm("Run this plan? Review each step before continuing.\n\n"+stages.map((s,i)=>(i+1)+". "+s.tool+" — "+s.task).join("\n"))) return "Plan cancelled before execution.";
    const update = async (payload) => {
      const result = await request("/api/workflows/" + id, payload, "PATCH");
      if (!result.response.ok) throw new Error(result.data.error || "Could not save workflow progress.");
      return result.data;
    };
    const completed = [];
    let activeIndex = -1;
    try {
      await update({ status: "approved" });
      for (let index = 0; index < stages.length; index++) {
        activeIndex = index;
        const stage = stages[index];
        if (signal.aborted) throw new DOMException("Stopped", "AbortError");
        onProgress("AIRA is working on step " + (index + 1) + " of " + stages.length + ": " + stage.name);
        await update({ status: "running", stage_index: index, stage_status: "running" });
        const prior = completed.map((item, i) =>
          "Stage " + (i + 1) + " — " + item.name + ":\n" + item.output.slice(0, 2200)
        ).join("\n\n").slice(0, 4500);
        const executed = await request("/api/workflow-stage", {
          tool: stage.tool, goal: goal.slice(0, 1200), task: String(stage.task).slice(0, 900), context: prior
        });
        if (!executed.response.ok || typeof executed.data.output !== "string" || executed.data.output.trim().length < 20) {
          throw new Error(executed.data.error || ("The " + stage.name + " step did not return a usable result."));
        }
        let review = { verdict: "pass", summary: "The server validated and saved this personal action." };
        let checked = { response: { ok: true }, data: {} };
        if (stage.tool !== "tasks" && stage.tool !== "calendar" && stage.tool !== "studyplan") {
          onProgress("AIRA is checking the result of: " + stage.name);
          checked = await request("/api/workflow-verify", {
            goal: goal.slice(0, 1200), task: String(stage.task).slice(0, 900),
            success_criteria: String(stage.success_criteria || "").slice(0, 500),
            output: executed.data.output.slice(0, 12000)
          });
          review = checked.data.review;
          if (!checked.response.ok) review = null;
        }
        if (!checked.response.ok || !review || review.verdict !== "pass") {
          const issues = review && Array.isArray(review.issues) ? review.issues.join("; ") : "";
          await update({ status: "needs attention", stage_index: index, stage_status: "failed", output: executed.data.output.slice(0, 3900) });
          const priorText = completed.map((item, i) => "### " + (i + 1) + ". " + item.name + "\n" + item.output).join("\n\n");
          return "I created a multi-step plan, but the quality check needs attention at **" + stage.name + "**. I stopped rather than marking an incomplete step as done.\n\n" +
            (priorText ? priorText + "\n\n" : "") +
            "**Review:** " + (review && review.summary ? review.summary : (checked.data.error || "The result could not be verified.")) +
            (issues ? "\n\n**What needs improvement:** " + issues : "") +
            "\n\nYou can ask me to revise this step in the same chat.";
        }
        const output = String(executed.data.output).slice(0, 3900);
        const saved = await update({
          status: index === stages.length - 1 ? "completed" : "running",
          stage_index: index, stage_status: "completed", output
        });
        if (!saved || !Array.isArray(saved.stages)) throw new Error("The verified step could not be saved.");
        completed.push({ name: String(stage.name || "Step " + (index + 1)), tool: stage.tool, output,
          sources: Array.isArray(executed.data.sources) ? executed.data.sources : [] });
      }
    } catch (error) {
      if (signal.aborted) throw error;
      if (activeIndex >= 0) {
        try { await update({ status: "needs attention", stage_index: activeIndex, stage_status: "failed" }); } catch (_) {}
      }
      const partial = completed.map((item, i) => "### " + (i + 1) + ". " + item.name + "\n" + item.output).join("\n\n");
      return (partial ? partial + "\n\n" : "") +
        "**AIRA paused this workflow:** " + (error.message || "A step could not be completed.") +
        "\n\nCompleted steps are retained. No unfinished step has been marked complete.";
    }
    return completed.map((item, i) => {
        const refs = citedLinks(item.output, item.sources);
        return "### " + (i + 1) + ". " + item.name + "\n\n" + item.output + refs;
      }).join("\n\n---\n\n");
  }

  // Pick a specialist for clear single-capability requests; ambiguous requests stay with the main chat model.
  function inferChatSpecialist(text, photo, autoImage, autoWorkflow, documentFile) {
    if (photo || autoImage || autoWorkflow) return null;
    if (documentFile) return "document";
    const value = String(text || "").toLowerCase();
    if (/\b(my saved notes|my saved documents|search my files|search my library|what is in my notes|from my uploaded files|knowledge vault)\b/.test(value)) return "knowledge";
    if (asksForExplanation(text)) return null;
    if (/\b(add|create|make|remind me|reminder|task)\b.{0,60}\b(task|reminder|to do|to-do)\b|\b(remind me to|add to my task list)\b/.test(value)) return "tasks";
    if (/\b(add|create|schedule|put)\b.{0,60}\b(calendar|event|appointment|meeting)\b|\b(schedule|book)\b.{0,50}\b(meeting|appointment)\b/.test(value)) return "calendar";
    if (/\b(create|make|prepare|generate|build)\b.{0,35}\b(study plan|revision timetable|exam schedule)\b|\b(study plan for|plan my studies)\b/.test(value)) return "studyplan";
    return null;
  }

  async function executeChatSpecialist(tool, goal, signal, onProgress, metadata) {
    const call = async (url, payload) => {
      const response = await fetch(url, {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(payload), signal
      });
      const data = await response.json().catch(() => ({}));
      return { response, data };
    };
    onProgress("AIRA selected " + tool + " for this request…");
    const result = await call("/api/workflow-stage", {
      tool, goal: goal.slice(0, 1200), task: goal.slice(0, 900), context: "",
      document_id: metadata && metadata.documentId ? metadata.documentId : undefined
    });
    if (result.response.status === 401 || result.response.status === 403) return tool === "document" ? "Please log in again before AIRA can read your document." : null;
    if (!result.response.ok || typeof result.data.output !== "string" || result.data.output.trim().length < 20) {
      return tool === "document" ? ("AIRA uploaded your file but could not read it: " + (result.data.error || "Please try again.")) : null;
    }
    if (tool === "tasks" || tool === "calendar" || tool === "studyplan") return result.data.output;
    onProgress("AIRA is checking the " + tool + " result…");
    const checked = await call("/api/workflow-verify", {
      goal: goal.slice(0, 1200), task: goal.slice(0, 900),
      success_criteria: "Complete the user's requested specialist task accurately. State limitations and do not claim actions that were not performed.",
      output: result.data.output.slice(0, 12000)
    });
    const review = checked.data.review;
    if (!checked.response.ok || !review || review.verdict !== "pass") {
      const issues = review && Array.isArray(review.issues) ? "\n\n**Review notes:** " + review.issues.join("; ") : "";
      return "## " + tool.charAt(0).toUpperCase() + tool.slice(1) + " result\n\n" +
        result.data.output + "\n\n**AIRA quality review:** This result needs another pass before it can be marked complete." + issues;
    }
    return result.data.output;
  }

  // Explicit local skills are handled before any AI, device, reminder or workflow routing.
  const isSkillCommand=text=>/^\s*\/skill(?:\s|$)/i.test(text);
  async function runLocalSkill(text) {
    if(attached||attachedDoc){showSendIssue("Local Skills accept pasted text only. Remove pending attachments first.");return;}
    if(window.ChatKit?.device){showSendIssue("Disconnect the device session before using browser skills.");return;}
    if(!window.AiraLocalSkills){showSendIssue("Local Skills are unavailable. Reload AIRA; nothing was sent.");return;}
    const command=window.AiraLocalSkills.parse(text);
    if(!command)return;
    if(command.id==="mask"&&!temporary){
      clearDraft();showSendIssue("Pattern PII masking requires Temporary Chat. Start Temporary Chat before entering sensitive content.");return;
    }
    const originalChat=chatId,originalOwner=user,originalAccount=me.id,originalTemp=temporary;
    const current=()=>chatId===originalChat&&user===originalOwner&&me.id===originalAccount&&temporary===originalTemp&&!sessionInvalid;
    const ctrl=new AbortController();
    controller=ctrl;
    setBusy(true);showSendIssue("");
    try{
      const cancelled=new Promise(resolve=>ctrl.signal.addEventListener("abort",()=>resolve(null),{once:true}));
      const answer=await Promise.race([window.AiraLocalSkills.run(command,{temporary}),cancelled]);
      if(ctrl.signal.aborted||answer===null||!current())return;
      const shown=command.id==="mask"?"/skill mask [input omitted]":text;
      chat.querySelectorAll(".msg[data-unsent]").forEach(row=>row.remove());
      chat.querySelectorAll(".retry-response").forEach(row=>row.remove());
      messages.push({role:"user",content:shown,sent:Date.now(),localSkill:command.id},{role:"assistant",content:answer,sent:Date.now(),completion:"completed",localSkill:command.id});
      if(input.value===text){input.value="";autosize();clearDraft();}
      lastRequest=null;
      const userBubble=addMessage("user",shown,null,null,command.id);
      window.AiraCosmicMotion?.message(userBubble.parentElement);
      addMessage("assistant",answer,null,null,command.id);
      pinned=true;scrollDown(true);markCurrent();saveLocal();void saveRemote();notify();
    }catch(error){
      if(!ctrl.signal.aborted&&current())
        showSendIssue(error instanceof Error?error.message:"Local skill failed. Your draft remains intact.");
    }finally{
      if(controller===ctrl){controller=null;setBusy(false);refreshMessageActions();}
    }
  }

  // ---------- sending ----------
  const providerCooldowns=new Map();
  const cooldownKey=model=>model||"default";
  function noteCooldown(model,seconds){
    const wait=Math.min(86400,Math.max(0,Math.ceil(Number(seconds)||0)));
    if(wait)providerCooldowns.set(cooldownKey(model),Math.max(providerCooldowns.get(cooldownKey(model))||0,Date.now()+wait*1000));
    return wait;
  }
  function cooldownLeft(model){return Math.max(0,Math.ceil(((providerCooldowns.get(cooldownKey(model))||0)-Date.now())/1000));}
  function cooldownNotice(model){
    const left=cooldownLeft(model);
    if(left){showSendIssue("Model cooling down · "+left+"s remaining. Your draft is kept; no extra request was sent.");return true;}
    return false;
  }
  function streamRetrySeconds(result,model){
    if(!result||result.status==="completed")return 0;
    const fallback=/^API (?:is )?busy[. ]+Retry in (\d+) seconds\.?$/i.exec(String(result.message||""));
    const wait=Number(result.retry_after_seconds)||Number(fallback?.[1])||0;
    return (result.error_kind==="rate_limited"||fallback)?noteCooldown(model,wait||3):0;
  }
  async function ask(text, retryRequest, replaceFrom, continueGenerating=false) {
    if (busy) return;
    if(sessionInvalid){showSendIssue("Your AIRA session could not be verified. Your draft is still here.",true);return;}
    const requestChatId = chatId;
    const requestOwner = user ? String(me.id ?? "unknown") : "guest";
    const isCurrentChat = () => chatId === requestChatId &&
      requestOwner === (user ? String(me.id ?? "unknown") : "guest");
    text = String(text ?? "");
    if(isSkillCommand(text)){
      if(retryRequest){showSendIssue("Local skill results can be rerun from a new command.");return;}
      return runLocalSkill(text);
    }
    if(cooldownNotice(retryRequest?retryRequest.hubModel:(user?hubSelect?.value:null)))return;
    if(messages.some(m=>m.localSkill==="mask")){
      showSendIssue("For privacy, start another chat before sending text to an AI model. The masking session stays local.");return;
    }
    const photo = retryRequest ? retryRequest.photo : attached;
    const documentFile = retryRequest ? retryRequest.documentFile : attachedDoc;
    if (retryRequest) {
      modeSel.value = retryRequest.assistant==="dot"?"dot":retryRequest.mode;
      chatProject = retryRequest.projectId || null;
      updatePlaceholder();
    }
    if (!text.trim() && !photo && !documentFile) return;
    const trial = guestTrial && !user;
    if(chatCharCount(text)>chatInputMax()){updateInputLimit();showSendIssue("Not sent: "+chatCharCount(text).toLocaleString()+" characters exceeds the "+chatInputMax().toLocaleString()+" limit. Your full draft is kept.",trial);input.focus();return;}
    if (trial && guestTrialUsed) { showGuestTrialPrompt();showSendIssue("Your first free guest reply is complete. This next message is still in your draft.",true);return; }
    if (trial && (photo || documentFile)) { alert("Log in free to attach files. Your first text chat is free."); return; }
    if (photo && documentFile) { alert("Attach either a photo or a document at a time."); return; }
    if (!text.trim() && documentFile) text = "Summarize this document and list its key points.";
    showSendIssue("");
    const detected = retryRequest ? null : inferChatIntent(text, photo);
    const isBuild = !asksForExplanation(text) && /\b(website|web site|web app|webpage|landing page|browser project|game|gaming app|canvas game|html5|portfolio site)\b/i.test(text)
      && /\b(build|create|develop|make|design|code|generate|fix|update|change|banao|bana|banado|kardo|banaao|preview|improve)\b/i.test(text);
    const continued = /\b(fix|update|add|remove|change|replace|edit|improve|modify|redesign|color|layout|button|isme|isko|karo|kardo|badlo|hatao|daalo)\b/i.test(text);
    const previewSource = !trial && !retryRequest && !photo && !documentFile && ((continued && !asksForExplanation(text))||modeSel.value==="builder") ? (window.AiraLive?.source?.()||"") : "";
    const request = retryRequest || {
      text, photo, assistant:modeSel.value==="dot"?"dot":undefined,
      mode: modeSel.value && !["aira","dot"].includes(modeSel.value) ? modeSel.value : detected.mode,
      search: !!(features.search && (searchOn.checked || form.dataset.searchOnce === "yes")),
      projectId: chatProject
    };
    if(!retryRequest && !photo && !documentFile && (previewSource || (isBuild && ["aira","dot","builder"].includes(modeSel.value)))){
      request.mode="builder"; request.previewSource=previewSource;
    }
    request.thinking = request.thinking || document.getElementById("reasoningMode")?.value || "auto";
    request.answerStyle=request.answerStyle||window.AiraChatV3Compare?.getStyle?.()||undefined;
    request.searchMode=request.searchMode||$("#chatSearchMode")?.value||"auto";
    if(request.searchMode==="off")request.search=false;
    if(request.searchMode==="web")request.search=!!features.search;
    request.answerSize = request.answerSize || document.getElementById("answerSize")?.value || "auto";
    request.autoImage = retryRequest ? !!retryRequest.autoImage : shouldAutoGenerateImage(text, photo);
    request.documentFile = documentFile || null;
    request.autoWorkflow = retryRequest ? !!retryRequest.autoWorkflow : shouldAutoRunWorkflow(text, photo, request.autoImage, documentFile);
    request.autoSpecialist = retryRequest ? (retryRequest.autoSpecialist || null) : inferChatSpecialist(text, photo, request.autoImage, request.autoWorkflow, documentFile);
    if (request.mode==="builder" && !documentFile && !photo) {
      request.autoImage=false;request.autoWorkflow=false;request.autoSpecialist=null;
      if(request.thinking==="auto")request.thinking="deep";
    }
    const device = trial ? null : window.ChatKit?.device;
    if(device && (!temporary || photo || documentFile)){alert("Local assistant sessions support text only.");return;}
    if(retryRequest?.device && retryRequest.device!==device){alert("Start a new session with this model first.");return;}
    request.device=device;
    const options = retryRequest ? {} : window.ChatKit?.options(text) || {};
    if (!retryRequest) {
      request.readme = options.context;
      request.tool = options.context ? "readme" : options.tool;
      if (form.dataset.searchOnce === "no" && request.tool === "research") request.tool = null;
      request.output = options.output;
      request.study = options.study;
      request.preferences = options.preferences;
    }
    if (form.dataset.searchOnce) request.autoWorkflow = false;
    if (temporary && documentFile) { alert("Temporary chat does not store documents. Use a normal chat for document uploads."); return; }
    if (!photo && !documentFile && request.tool) {
      request.autoWorkflow=request.tool==="agent";
      request.autoImage=request.tool==="image";
      request.autoSpecialist=null;
      request.mode=request.tool==="builder"?"builder":"aira";
      if(request.tool==="builder" && request.thinking==="auto")request.thinking="deep";
    }
    if(request.study && !photo && !documentFile && !request.tool){
      request.mode="study";request.autoSpecialist=null;request.autoWorkflow=false;
    }
    if(temporary){
      request.autoImage=false;request.autoSpecialist=null;request.autoWorkflow=false;
      request.tool=null;request.projectId=null;request.preferences="";
    }
    // Long briefs must reach the model intact; short workflow/action endpoints
    // have narrower schemas and must never silently slice a large pasted brief.
    if (text.length>1500 && !photo && !documentFile && !request.device) {
      request.autoImage=false;request.autoWorkflow=false;request.autoSpecialist=null;
      if (request.tool && request.tool!=="builder" && request.tool!=="readme") {
        request.tool=null;request.output=null;
        if(!trial)showSendIssue("Long brief will be sent as a complete chat request, not shortened into a tool action.");
      }
      if (isBuild) request.mode="builder";
    }
    request.continuation=retryRequest?!!retryRequest.continuation:continueGenerating;
    if(request.continuation){request.mode="aira";request.autoWorkflow=false;request.autoSpecialist=null;request.autoImage=false;request.tool=null;request.search=false;request.previewSource=null;request.readme=null;}
    const filesOnly=/\b(?:only|solely)\s+(?:my|these|the|selected)\s+(?:pdfs?|files?|documents?|attachments?)\b|\bsirf\s+(?:mere|meri|ye)\s+(?:pdf|file|document)/i.test(text);
    const strictOutput=isStrictOutput(text);
    if(filesOnly||strictOutput||request.searchMode==="off"||/\b(?:no web|without (?:web|internet)|do not (?:search|browse)|bina (?:web|search))\b/i.test(text)){
      request.search=false;request.autoWorkflow=false;
      if(request.tool==="research"||filesOnly||strictOutput)request.tool=null;
      if(request.autoSpecialist==="research"||filesOnly||strictOutput)request.autoSpecialist=null;
      if(filesOnly||strictOutput)request.autoImage=false;
    }
    // A retrieval draft is explicitly limited to the selected saved files.
    if(documentFile?.some(file=>file.privateRetrieval)){
      request.retrievalOnly=true;request.mode="aira";request.assistant=null;
      request.search=false;request.searchMode="off";request.autoWorkflow=false;
      request.autoSpecialist=null;request.autoImage=false;request.tool=null;
      request.projectId=null;request.readme=null;request.preferences="";request.previewSource=null;
      request.output=null;request.study=false;
    }
    request.hubModel=retryRequest?retryRequest.hubModel:(user&&!trial?hubSelect?.value||null:null);
    if(request.hubModel){
      if(![...hubSelect.options].some(o=>o.value===request.hubModel&&!o.disabled)){
        showSendIssue("The selected model is no longer verified free. Choose an available model before continuing.");return;
      }
      if(!user || photo || request.device || request.autoImage || request.tool==="image" || request.tool==="agent" || request.tool==="research"){
        showSendIssue("This model handles text chat. Select AIRA default for images, device, agents or dedicated research.");return;
      }
      request.autoWorkflow=false;request.autoSpecialist=null;
    }
    if (trial) {
      request.mode="aira"; request.assistant=null; request.autoImage=false;
      request.autoWorkflow=false; request.autoSpecialist=null; request.tool=null;
      request.device=null; request.projectId=null; request.search=false;
      request.previewSource=null; request.output=null; request.preferences="";
    }
    if(!temporary && ["tasks","calendar","studyplan"].includes(request.autoSpecialist) &&
       !confirm("Allow AIRA to run the "+request.autoSpecialist+" tool for this request?")) return;
    // Delay replacement until after validation and any user approval.
    if (retryRequest) {
      if (!Number.isInteger(replaceFrom) || replaceFrom < 0 || replaceFrom > messages.length) return;
      messages = messages.slice(0, replaceFrom);
      [...messageRows()].slice(replaceFrom).forEach(row => row.remove());
      const tail = chat.querySelector(".retry-response")?.closest(".msg[data-unsent]");
      if (tail) {
        if (tail.previousElementSibling?.hasAttribute("data-unsent")) tail.previousElementSibling.remove();
        tail.remove();
      }
    }
    if(!retryRequest)chat.querySelectorAll(".msg[data-unsent]").forEach(row=>row.remove());
    chat.querySelectorAll(".retry-response").forEach(button => button.remove());
    chat.querySelectorAll(".message-actions,.answer-follow-tools").forEach(actions => actions.hidden = true);
    const optionsForChat=window.Conversations?.options()||{};
    const active = request.continuation?messages:(window.airaActiveThread?.(messages, text) ?? messages);
    const history = active.slice();
    const previousDocs = temporary || !user ? [] : history.findLast(m=>m.docIds?.length)?.docIds || [];
    if((optionsForChat.numeric && !request.tool) || documentFile?.length>1 || (!documentFile && previousDocs.length && !request.tool && !photo && !request.autoImage)){
      request.autoWorkflow=false;request.autoSpecialist=null;
    }
    if(documentFile)request.autoImage=false;
    window.ChatKit?.begin(request);
    const historyLength = messages.length;
    lastRequest = { ...request };
    const shown = (photo ? "(photo) " : "") + (documentFile ? "(document: " + documentFile.map(f=>f.name).join(", ") + ") " : "") + (text || "Describe this photo.");
    messages.push(request.savedTurn || { role: "user", sent:Date.now(), content: shown });
    saveLocal();
    markPendingRequest();
    if (!retryRequest) {clearDraft();window.AiraChatV3Compare?.resetStyle?.();}
    history.push({ role: "user", content: text });
    const sendList = history.slice(-24).map(({role, content}) => ({ role, content }));
    // The HTTP body limit is byte-based, not a character count. Preserve
    // the exact newest message and required continuation triple; omit whole
    // older turns if they would crowd out a long multilingual request.
    const wireBytes=()=>new TextEncoder().encode(JSON.stringify(sendList)).length;
    const keep=request.continuation?3:1;
    while(sendList.length>keep && wireBytes()>2500000){
      sendList.shift();
      if(sendList.length>keep&&sendList[0]?.role==="assistant")sendList.shift();
    }
    const contextSummary = window.airaOlderContext?.(history, text) || "";
    const userBubble = addMessage("user", shown, null, photo);
    const userRow = userBubble.parentElement;
    if(!retryRequest&&!request.continuation)window.AiraCosmicMotion?.message(userRow);
    if (!retryRequest) { input.value = ""; autosize(); clearPhoto(); clearDocument(); }
    else if(input.value===request.text){input.value="";autosize();clearDraft();}
    pinned = true;

    const bubble = addMessage("assistant", "");
    bubble.parentElement.dataset.brainMode=request.assistant==="dot"?"dot":request.mode;
    const botRow = bubble.parentElement;
    bubble.innerHTML = '<span class="dots"><span></span><span></span><span></span></span>';
    function markUnsent() {
      if (!isCurrentChat() || !chat.contains(botRow)) return;
      messages.length = historyLength;
      userRow.dataset.unsent = botRow.dataset.unsent = "true";
      // A failed text request remains a recoverable draft across reload.
      // Never overwrite new typing or attempt to persist photos/files.
      if(!request.photo&&!request.documentFile&&!input.value){input.value=request.text;autosize();saveDraft();}
    }
    const offerRetry = (waitSeconds = 0, providerLimit = false) => {
      if (!isCurrentChat() || botRow.querySelector(".retry-response")) return;
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "retry-response";
      retry.textContent = "Try again";
      retry.setAttribute("aria-label", "Retry the last AIRA message");
      const tail = messages.at(-1);
      retry.addEventListener("click", () => {
        if (busy || retry.disabled || !isCurrentChat() || messages.at(-1) !== tail ||
            !chat.contains(retry) || [...chat.querySelectorAll(".msg")].at(-1) !== botRow) return;
        ask(request.text, request, historyLength);
      });
      botRow.appendChild(retry);
      let auto=providerLimit&&waitSeconds>0&&waitSeconds<=120&&!request.rateRetryAttempted&&!trial&&!temporary&&!request.photo&&!request.documentFile&&!request.device&&!request.autoWorkflow&&!request.autoSpecialist&&!request.autoImage&&!request.tool&&!request.search&&!request.readme&&!request.previewSource&&!request.continuation&&!previousDocs.length&&["aira","dot"].includes(request.assistant==="dot"?"dot":request.mode);
      let cancel=null;
      if(auto){
        cancel=document.createElement("button");cancel.type="button";cancel.className="retry-response";cancel.textContent="Cancel queued retry";
        cancel.onclick=()=>{auto=false;cancel.remove();};botRow.appendChild(cancel);
      }
      if (waitSeconds > 0) {
        const until = Date.now() + waitSeconds * 1000;
        function update() {
          if (!retry.isConnected) return;
          const left = Math.ceil((until - Date.now()) / 1000);
          retry.disabled = left > 0;
          retry.textContent = left > 0 ? (auto?"Queued · retry in ":"Try again in ") + left + "s" : "Try again";
          retry.setAttribute("aria-label", left > 0 ? retry.textContent : "Retry the last AIRA message");
          if(left>0)setTimeout(update,1000);
          else if(auto){
            auto=false;cancel?.remove();
            if(isCurrentChat()&&!busy&&retry.isConnected&&document.visibilityState==="visible"&&messages.at(-1)===tail&&input.value===request.text&&!attached&&!attachedDoc&&!largePasteFile&&!cooldownLeft(request.hubModel)&&modeSel.value===(request.assistant==="dot"?"dot":request.mode)&&cooldownKey(hubSelect?.value)===cooldownKey(request.hubModel)){
              request.rateRetryAttempted=true;void ask(request.text,request,historyLength);
            }
          }
        }
        update();
      }
    };

    setBusy(true);
    if (/\b(remind me|set a reminder|create a reminder)\b/i.test(text) && "Notification" in window && Notification.permission === "default") {
      try { Notification.requestPermission().catch(() => {}); } catch (_) { /* notifications are optional */ }
    }
    window.dispatchEvent(new CustomEvent("aira:task-status", { detail: { status: "running" } }));
    const requestController = new AbortController();
    controller = requestController;
    let answer = "", frame = 0, streamCompletion=null;
    const runId=!trial&&user&&!temporary&&!request.device&&!photo&&!request.autoImage&&!["builder","repair","dot"].includes(request.mode)&&typeof window.AiraChatV3Events==="function"&&crypto.randomUUID?crypto.randomUUID():null;
    let runConfirmed=false,runDispatched=false;
    if(runId)requestController.signal.addEventListener("abort",()=>{
      if(runDispatched)void window.AiraChatV3Runs?.stop(runId,requestOwner).catch(()=>{if(isCurrentChat())showSendIssue("Server Stop could not be confirmed. Partial text is kept; the provider may be winding down.");});
    },{once:true});
    const elapsed=document.createElement("small"),startTime=performance.now();
    elapsed.className="talkElapsed";botRow.append(elapsed);
    let activity="Working";
    const tick=()=>{elapsed.textContent=(answer?"Receiving":activity)+" · "+Math.floor((performance.now()-startTime)/1000)+"s"};
    tick();const clock=setInterval(tick,1000);
    let taskSucceeded = false;
    let requestTimer = null;
    let timedOut = false, timeoutSeconds=120;
    try {
      const timeoutMs = request.autoWorkflow ? 300000 : (request.autoSpecialist ? 180000 : 120000);
      requestTimer = setTimeout(() => {
        timedOut = true;
        requestController.abort();
      }, timeoutMs);
      timeoutSeconds = Math.round(timeoutMs / 1000);
      let workflowAnswer = null;
      if(request.tool==="research"&&!request.documentFile&&!photo){
        activity="Research request";tick();
        const research=await fetch("/api/research",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({query:text.slice(0,4000)}),signal:requestController.signal});
        const report=await research.json();
        workflowAnswer=research.ok ? report.answer+citedLinks(report.answer, report.sources) : "⚠ "+(report.error||"Research unavailable");
      }
      let uploadedDocumentId = null;
      if (request.documentFile) {
        if (!user) throw new Error("Log in before attaching a document to AIRA chat.");
        activity="Preparing documents";tick();
        const docIds=[];
        for(const file of request.documentFile){
          const uploadData=await prepareDocument(file);
          if(requestController.signal.aborted || !isCurrentChat())throw new DOMException("Stopped","AbortError");
          if(uploadData.error)throw new Error(uploadData.error);
          docIds.push(uploadData.doc.id);
          if(uploadData.truncated)bubble.textContent="Reading supported portions of your documents…";
        }
        uploadedDocumentId=docIds[0];
        messages[historyLength].docIds=docIds;
      }
      if (request.autoWorkflow) {
        activity="Running workflow";tick();
        workflowAnswer = await executeChatWorkflow(text, requestController.signal, (statusText) => {
          if (!isCurrentChat()) return;
          bubble.textContent = statusText;
          scrollDown(false);
        });
      }
      if (workflowAnswer === null && request.autoSpecialist) {
        activity="Running "+request.autoSpecialist;tick();
        workflowAnswer = await executeChatSpecialist(request.autoSpecialist, text, requestController.signal, (statusText) => {
          if (!isCurrentChat()) return;
          bubble.textContent = statusText;
          scrollDown(false);
        }, uploadedDocumentId ? { documentId: uploadedDocumentId } : null);
      }
      if (workflowAnswer !== null) {
        answer = workflowAnswer;
        bubble.innerHTML = format(answer);
      } else {
      activity=request.search?"Web search requested":"Waiting for model";tick();
      runDispatched=!!runId;
      const res = await fetch(trial ? "/api/chat/trial" : request.device ? "/api/device" : "/api/chat", {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "Cache-Control": "no-cache", "X-Aira-Owner":requestOwner,
          ...(!trial&&!request.device&&!photo&&!request.autoImage&&window.AiraChatEvents?{"Accept":"text/event-stream"}:{}) },
        signal: requestController.signal,
        body: JSON.stringify(trial ? {message:text} : {
          custom_assistant:window.AiraMore?.assistant(requestChatId), assistant:request.assistant, model: request.device || undefined, hub_model:request.hubModel||undefined, messages: sendList, mode: request.mode, search: request.search,
          chat_id:requestChatId,
          numeric_tools:request.hubModel?false:optionsForChat.numeric, use_memory: optionsForChat.memory, use_preferences: optionsForChat.preferences, use_history: optionsForChat.history,
          document_ids:messages[historyLength]?.docIds || (photo || request.tool || request.autoImage ? [] : previousDocs),
          temporary, retrieval_only:request.retrievalOnly||undefined, readme:request.readme, study: request.study, preferences:request.preferences, output_kind:request.output,
          preview_source: request.previewSource || undefined,
          thinking: request.thinking, answer_size: request.answerSize, answer_style:request.answerStyle, search_mode:request.searchMode,
          v3_context:window.AiraV3Context?.enabled()===true, request_id:runId||undefined, continuation:request.continuation||undefined,
          context_summary: contextSummary || undefined,
          image: photo || undefined, project_id: request.projectId || undefined,
          auto_image: request.autoImage || undefined
        }),
      });
      const returnedModel=res.headers.get("X-AIRA-Selected-Model");
      if(request.hubModel&&res.ok&&returnedModel!==request.hubModel)throw new Error("Selected model could not be confirmed. Try again.");
      const omitted=Number(res.headers.get("X-AIRA-History-Omitted")||0)+Math.max(0,history.length-sendList.length);
      if(omitted>0&&res.ok){showSendIssue("Older conversation turns were omitted from the model context ("+omitted+"). Your saved chat was not shortened.");}
      if(runId&&res.ok&&res.headers.get("X-AIRA-Run-ID")===runId)runConfirmed=true;
      const left = res.headers.get("X-Messages-Left");
      if (left !== null) leftText(left);
      if (!isCurrentChat()) return;
      if (!res.ok) {
        let waitSeconds = 0, providerLimit=false;
        let reason = "Something went wrong. Please try again.";
        try { const body = await res.json(); reason = body.error || reason;providerLimit=body.error_kind==="rate_limited";
          if (trial && body.trial_used) showGuestTrialPrompt(true);
        } catch (e) { /* not JSON */ }
        if (!isCurrentChat() || !chat.contains(botRow)) return;
        if (res.status === 404 && request.projectId) {
          chatProject = null;
          request.projectId = null;
          saveLocal(); notify();
          reason = "That project is no longer available. You can retry this message outside the project.";
        } else if (res.status === 401 && user) {
          void sessionIssue();
          reason = "Your AIRA session could not be verified. Log in to AIRA again; Vercel login is separate.";
        } else if (res.status === 429) {
          const header = res.headers.get("Retry-After") || "";
          const wait = /^\d+$/.test(header) ? Number(header) : (Date.parse(header) - Date.now()) / 1000;
          if (Number.isFinite(wait) && wait > 0) waitSeconds = Math.min(86400, Math.ceil(wait));
          waitSeconds=noteCooldown(request.hubModel,waitSeconds||3);
          reason="Model cooling down · "+waitSeconds+"s. Your draft is preserved.";
        } else if (res.status >= 500) {
          reason = "AIRA's AI service is temporarily unavailable. " + reason;
        }
        botRow.classList.add("error");
        bubble.textContent = reason;
        markUnsent();
        if (res.status === 401 && user) {
          const login = document.createElement("a");
          login.href = "/login"; login.textContent = "Log in to AIRA free";
          login.className = "retry-response"; botRow.appendChild(login);
        } else if (!trial || !guestTrialUsed) offerRetry(waitSeconds,providerLimit);
        return;
      }
      if (!res.body || !res.body.getReader) throw new Error("The server returned an empty response stream.");
      const decoder = new TextDecoder("utf-8");
      // Keep the first token immediate. Coalesce expensive Markdown renders on phones.
      const mobile = matchMedia("(max-width: 759px)").matches;
      let lastPaint = -Infinity;
      function paintStream(now) {
        frame = 0;
        if (!isCurrentChat() || requestController.signal.aborted) return;
        const interval = answer.length > 8000 ? 120 : mobile ? 80 : 0;
        if (now - lastPaint < interval) {
          frame = requestAnimationFrame(paintStream);
          return;
        }
        lastPaint = now;
        bubble.innerHTML = format(answer);
        scrollDown(false);
      }
      const onDelta=piece=>{if(!isCurrentChat()||requestController.signal.aborted)return;answer+=piece;if(!frame)frame=requestAnimationFrame(paintStream);};
      if(runConfirmed){
        const seqReader=new window.AiraChatV3Events(onDelta,runId,(kind,payload)=>{if(kind==="status"&&typeof payload.message==="string"){activity=payload.message;tick()}});
        try{streamCompletion=await seqReader.consume(res,{signal:requestController.signal});}
        catch(error){
          if(requestController.signal.aborted||!isCurrentChat())throw error;
          activity="Recovering missing stream events";tick();
          // Exactly one recovery GET; never restart a model generation silently.
          streamCompletion=await seqReader.recover(requestOwner,{signal:requestController.signal});
        }
      }else{
        const reader=res.body.getReader();
        const eventReader=res.headers.get("Content-Type")?.includes("text/event-stream")&&window.AiraChatEvents?
          new window.AiraChatEvents(onDelta):null;
        for (;;) {
          const {value,done}=await reader.read();
          if(!isCurrentChat()){try{await reader.cancel()}catch(_){}return}
          if(done)break;
          const decoded=decoder.decode(value,{stream:true});
          if(eventReader)eventReader.push(decoded);else onDelta(decoded);
        }
        if(eventReader){eventReader.push(decoder.decode());streamCompletion=eventReader.finish();}
        else onDelta(decoder.decode());
      }
      cancelAnimationFrame(frame);
      if(Number(streamCompletion?.context_omitted)>0)showSendIssue("Older turns were omitted to fit this model's estimated context. Your full history remains saved.");
      if(streamCompletion?.context_records)window.AiraV3Context?.setReceipt({records:streamCompletion.context_records,omitted:streamCompletion.context_skipped||[]},requestChatId);
      if(streamCompletion?.evidence)window.AiraChatEvidence?.renderLedger(botRow,streamCompletion.evidence);
      }
      if (!answer.trim()) {
        botRow.classList.add("error");
        const wait=streamRetrySeconds(streamCompletion,request.hubModel);
        bubble.textContent = wait?"Model cooling down · "+wait+"s. Your draft is preserved.":streamCompletion?.message || "AIRA returned an empty answer. Please try again.";
        markUnsent();
        offerRetry(wait,wait>0);
      } else {
        bubble.innerHTML = format(answer);
        scrollDown(false);
        const complete = streamCompletion?streamCompletion.status==="completed":!answer.startsWith("⚠")&&!answer.includes("\n\n⚠ The answer was cut off:");
        if (complete) attachPublishAction(botRow, answer, isCurrentChat() && !document.getElementById("view-chat").hidden);
        if (request.autoImage && complete) {
          const status = document.createElement("p");
          status.className = "aira-tool-status";
          status.textContent = "AIRA is generating your image…";
          bubble.appendChild(status);
          scrollDown(false);
          try {
            const imageResponse = await fetch("/api/image", {
              method: "POST", credentials: "same-origin", cache: "no-store",
              headers: { "Content-Type": "application/json", "Accept": "application/json" },
              signal: requestController.signal,
              body: JSON.stringify({ prompt: text.slice(0, 500) })
            });
            const imageData = await imageResponse.json().catch(() => ({}));
            if (!imageResponse.ok) throw new Error(imageData.error || "Image generation is not available right now.");
            if (!imageData.id && !imageData.image) throw new Error("The image service did not return a usable image.");
            status.remove();
            if (imageData.id) {
              answer += "\\n\\n![Generated image](/api/items/" + imageData.id + "/image)";
              bubble.innerHTML = format(answer);
            } else {
              const generated = document.createElement("img");
              generated.className = "aira-generated-image";
              generated.alt = "Image generated by AIRA";
              generated.src = imageData.image;
              bubble.appendChild(generated);
              answer += "\\n\\n[Image generated in this chat; it could not be saved to Library.]";
            }
            if (isCurrentChat()) {
              const assistantMessage = messages[messages.length - 1];
              if (assistantMessage && assistantMessage.role === "assistant") assistantMessage.content = answer;
            }
            scrollDown(false);
          } catch (imageError) {
            status.textContent = "Image generation unavailable: " + (imageError.message || "Please try again.");
            status.classList.add("error");
          }
        }
        if (!streamCompletion && answer.startsWith("⚠")) {
          botRow.classList.add("error");
          markUnsent();
          offerRetry();
        } else {
          if (isCurrentChat()) {
            const turn={role:"assistant",sent:Date.now(),content:answer,versions:request.versions};
            if(streamCompletion){turn.completion=streamCompletion.status;if(request.hubModel)turn.hubModel=request.hubModel;if(runConfirmed&&streamCompletion.run_id===runId)turn.run_id=runId;}
            messages.push(turn);showCompletion(botRow,turn);
          }
          taskSucceeded = complete;
          if (trial && complete) showGuestTrialPrompt(true);
          if(taskSucceeded && isCurrentChat()){addAnswerDownload(botRow,answer);window.ChatKit?.decorate(botRow,answer,request.output);if(!request.device)speakReply(answer);}
          if (!complete) {
            botRow.classList.add("error");
            if(streamCompletion?.status!=="length_limited")offerRetry(streamRetrySeconds(streamCompletion,request.hubModel));
          }
        }
      }
    } catch (error) {
      if (!isCurrentChat()) return;
      if (error.name === "AbortError") {
        if (answer) {
          bubble.innerHTML = format(answer);
          if (isCurrentChat()){const turn={role:"assistant",sent:Date.now(),content:answer,versions:request.versions,completion:timedOut?"partial":"cancelled",hubModel:request.hubModel||undefined};messages.push(turn);showCompletion(botRow,turn);}
          if (timedOut) {
            botRow.classList.add("error");
            offerRetry();
          }
        } else {
          botRow.classList.add("error");
          bubble.textContent = timedOut
            ? "AIRA did not finish responding within " + timeoutSeconds + " seconds."
            : "Response stopped.";
          markUnsent();
          if (timedOut) offerRetry();
        }
      } else {
        botRow.classList.add("error");
        if (answer.trim()) {
          bubble.innerHTML = format(answer);
          const turn={role:"assistant",content:answer,sent:Date.now(),versions:request.versions,completion:"partial",hubModel:request.hubModel||undefined};
          messages.push(turn);showCompletion(botRow,turn);
        } else {
          markUnsent();
          bubble.textContent = !navigator.onLine
            ? "You appear to be offline. Reconnect and choose Try again."
            : "The connection was interrupted. Choose Try again to resend.";
        }
        offerRetry();
      }
    } finally {
      clearInterval(clock);elapsed.remove();
      cancelAnimationFrame(frame);
      if (requestTimer) clearTimeout(requestTimer);
      if (isCurrentChat()) clearPendingRequest(requestChatId);
      if (isCurrentChat()) window.dispatchEvent(new CustomEvent("aira:task-status", { detail: { status: taskSucceeded ? "completed" : "failed", answer: answer } }));
      // A response from an older chat must not clear the busy state of a newer request.
      if (controller === requestController) {
        controller = null;
        setBusy(false);
      }
      if(isCurrentChat() && request.versions?.length && messages.length<=historyLength+1){
        messages.length=historyLength;
        messages.push(request.savedTurn,{role:"assistant",content:request.versions.at(-1),versions:request.versions.slice(0,-1)});
        showAll();
        alert("No new answer received. Previous answer restored.");
      }
      if (isCurrentChat()) {
        saveLocal();const synced=saveRemote();refreshMessageActions();input.focus({preventScroll:true});notify();
        if(queued?.id===chatId){
          const next=queued.text,replaceAfterStop=queued.replaceAfterStop===true;
          queueClear();
          if((taskSucceeded||replaceAfterStop) && !input.value && !attached && !attachedDoc){
            input.value=next;autosize();saveDraft();
            await synced;
            if(isCurrentChat() && !busy && input.value===next && !attached && !attachedDoc)form.requestSubmit();
          }
          else {input.value=[next,input.value].filter(Boolean).join("\n");autosize();saveDraft()}
        }
      }
    }
  }
  // Explicit commands must not be accidentally interpreted as reminders or workflows.
  form.addEventListener("submit",e=>{
    if(!isSkillCommand(input.value)&&!messages.some(m=>m.localSkill==="mask"))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(busy)return;
    void ask(input.value);
  },true);
  // Intercept device commands before task history, search hints or AI routing.
  form.addEventListener("submit", e=>{
    if (guestTrial && !user) return;
    const value=input.value.trim();
    if(!/^\/?(?:device|phone|android|laptop)(?:\s|$)/i.test(value))return;
    if(busy){e.preventDefault();e.stopImmediatePropagation();return}
    try{
      if(!window.ChatKit)throw Error("Device controls unavailable. Reload AIRA.");
      if(!window.ChatKit.askDevice(value))return;
      input.value="";input.dispatchEvent(new Event("input",{bubbles:true}));
    }catch(err){alert(err.message)}
    e.preventDefault();e.stopImmediatePropagation();
  },true);
  form.addEventListener("submit",event=>{
    if(!largePasteFile)return;
    event.preventDefault();event.stopImmediatePropagation();
    if(!busy)window.AiraLargeContext?.open(largePasteFile);
  },true);
  // Explicit automation requests open a private review UI, never auto-execute.
  form.addEventListener("submit",event=>{
    if(!user || busy || temporary || attached || attachedDoc ||
       !["aira","dot"].includes(modeSel.value) || window.ChatKit?.device ||
       !window.AiraAutomation || !/^automation\s*[:：]/i.test(input.value.trim()))return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const command=input.value.trim();
    window.AiraAutomation.open(command);
  },true);
  // Handle organizer requests locally before search, provider and conversation history.
  form.addEventListener("submit",event=>{
    if((guestTrial && !user) || busy || attached || attachedDoc || !["aira","dot"].includes(modeSel.value) ||
       window.ChatKit?.device || window.ChatKit?.hasSelection ||
       !window.AiraDay)return;
    const command=window.AiraDayIntent?.parse(input.value);
    if(!command)return;
    event.preventDefault();
    event.stopImmediatePropagation();
    window.AiraDay.open(command,input.value);
  },true);
  let queued=null;
  const queuedButton=document.createElement("button");
  queuedButton.type="button";queuedButton.id="queuedTurn";queuedButton.hidden=true;
  form.after(queuedButton);
  function queueClear(){queued=null;queuedButton.hidden=true;queuedButton.textContent=""}
  queuedButton.onclick=()=>{input.value=[queued.text,input.value].filter(Boolean).join("\n");queueClear();autosize();saveDraft()};
  document.addEventListener("aira:update",()=>{if(queued && queued.id!==chatId)queueClear()});
  form.addEventListener("submit", e=>{
    e.preventDefault();
    if(!(guestTrial && !user) && !busy && modeSel.value==="dot" && !attached && !attachedDoc && window.DotMemory?.matches(input.value)){
      const text=input.value.trim();
      input.value="";autosize();clearDraft();
      window.DotMemory.open(text,messages.filter(m=>m.role==="user").at(-1)?.content||"");
      return;
    }
    if(!busy){
      const draft=input.value,ownerChat=chatId;
      void ask(draft).catch(()=>{
        if(chatId!==ownerChat)return;
        if(!input.value)input.value=draft;
        autosize();saveDraft();showSendIssue("The message could not be sent. Your draft is preserved; try again.");
      });
      return;
    }
    if(!input.value.trim())return;
    if(/^\s*(?:ruk(?:o)?|stop|wait|रुको|रुक)[, .!]+/i.test(input.value)&&!attached&&!attachedDoc){
      if(confirm("Stop the current answer and send your new instruction as a separate request? This uses another chat allowance; partial text is kept.")){
        queued={text:input.value,id:chatId,replaceAfterStop:true};queuedButton.textContent="Revised request queued · cancel";queuedButton.hidden=false;
        input.value="";autosize();clearDraft();controller?.abort();
      }
      return;
    }
    if(queued||attached||attachedDoc){alert("Queue one text message at a time.");return}
    queued={text:input.value,id:chatId};
    queuedButton.textContent="Queued · "+queued.text.slice(0,55)+" · Cancel";
    queuedButton.hidden=false;input.value="";autosize();clearDraft();
  });
  stopBtn.addEventListener("click", () => { if (controller) controller.abort(); });
  $("#chips").addEventListener("click", (e) => { const c = e.target.closest(".chip"); if (c) { input.value = c.dataset.prompt || c.textContent.trim(); autosize(); saveDraft(); input.focus(); } });

  function newChat() {
    temporary=false;beforeTemp=null;lastRequest=null;clearDocument();
    if (busy && controller) controller.abort();
    if (speechAvailable) window.speechSynthesis.cancel();
    chatId = newId(); chatProject = null; messages = []; input.value = ""; autosize(); clearDraft(); clearPendingRequest();
    if (recoveryNotice) { recoveryNotice.hidden = true; recoveryNotice.textContent = ""; }
    clearPhoto(); saveLocal(); showAll(); closeDrawer(); input.focus(); notify();
  }
  $("#newChat").addEventListener("click", newChat);
  $("#drawerNew").addEventListener("click", newChat);
  $("#exportCurrentChat").addEventListener("click", () => {
    if (!messages.length) { alert("There is no conversation to export yet."); return; }
    const lines = messages.map((m) => (m.role === "user" ? "## You" : "## AIRA") + "\n\n" + m.content);
    const content = "# AIRA conversation\n\nExported: " + new Date().toLocaleString() + "\n\n" + lines.join("\n\n---\n\n");
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob), link = document.createElement("a");
    link.href = url; link.download = "aira-chat-" + new Date().toISOString().slice(0,10) + ".md";
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  });

  // ---------- saved chats (logged-in only) ----------
  const drawer = $("#drawer"), scrim = $("#scrim"), chatList = $("#chatList"), drawerGuest = $("#drawerGuest");
  let savedChats = [];
  let chatFilter = null;      // search results shown in the drawer (null = show all saved chats)
  function openDrawer() { drawer.hidden = false; scrim.hidden = false; }
  function closeDrawer() { drawer.hidden = true; scrim.hidden = true; }
  $("#menuBtn").addEventListener("click", openDrawer);
  document.addEventListener("keydown", (e) => {
    if (!$("#view-chat").hidden) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openDrawer();
      const search = $("#chatSearch");
      if (!search.hidden) window.setTimeout(() => search.focus(), 0);
    }
  });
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
      rename.className = "rename"; rename.type = "button"; rename.textContent = "✎";
      rename.setAttribute("aria-label", "Rename chat: " + c.title); rename.title = "Rename chat";
      rename.addEventListener("click", async () => {
        const next = prompt("Rename this chat (up to 60 characters):", c.title);
        if (next === null) return;
        const title = next.trim();
        if (!title || title.length > 60) { alert("Title must be between 1 and 60 characters."); return; }
        rename.disabled = true;
        const result = await api("/api/chats/" + c.id + "/title", "PATCH", { title });
        rename.disabled = false;
        if (!result.ok) { alert(result.data.error || "Could not rename this chat."); return; }
        c.title = result.data.title; loadList();
      });
      const pin = document.createElement("button");
      pin.className = "chat-pin"; pin.type = "button"; pin.textContent = c.pinned ? "★" : "☆";
      pin.title = c.pinned ? "Unpin chat" : "Pin chat";
      pin.addEventListener("click", async () => {
        const r = await api("/api/chats/" + c.id + "/organize", "PATCH", { pinned: !c.pinned });
        if (!r.ok) { alert(r.data.error || "Could not update pin."); return; }
        c.pinned = !c.pinned; loadList();
      });
      const del = document.createElement("button");
      del.className = "del"; del.type = "button"; del.textContent = "×"; del.setAttribute("aria-label", "Delete chat");
      del.addEventListener("click", () => removeSaved(c.id));
      li.append(open, pin, rename, del); chatList.appendChild(li);
    });
    markCurrent();
    notify();
  }
  let searchTimer = null;
  $("#chatSearch").addEventListener("keydown", (e) => {
    if (e.key === "Escape" && e.target.value) {
      e.preventDefault(); e.target.value = ""; chatFilter = null; drawList();
    }
  });
  $("#chatSearch").addEventListener("input", (e) => {
    clearTimeout(searchTimer);
    const q = e.target.value.trim();
    if (q.length < 2) { chatFilter = null; drawList(); return; }
    searchTimer = setTimeout(async () => {
      const owner = user;
      const r = await api("/api/chat-search?q=" + encodeURIComponent(q));
      if (owner !== user) return;
      if (e.target.value.trim() !== q) return;          // the person kept typing
      chatFilter = r.ok ? r.data.chats : [];
      drawList();
      if (!chatFilter.length) { const li = document.createElement("li"); li.className = "muted small"; li.textContent = "No chats match."; chatList.appendChild(li); }
    }, 250);
  });
  async function loadList() {
    if (!user) { savedChats = []; drawList(); return; }
    const owner = user;
    const r = await api("/api/chats");
    if (owner !== user) return;
    if (r.ok) savedChats = r.data.chats;
    drawList();
  }
  async function saveRemote() {
    if (temporary) return;
    if (!user || !messages.length) return;
    const first = messages.find((m) => m.role === "user");
    const title = savedChats.find(c=>c.id===chatId)?.title || (first ? first.content : "New chat").slice(0, 40);
    const r = await api("/api/chats/" + chatId, "PUT", { title, mode: modeSel.value, messages, project_id: chatProject });
    if (r.ok) loadList();
    else if(recoveryNotice){recoveryNotice.hidden=false;recoveryNotice.textContent=r.data.error||"Could not sync this conversation."}
  }
  async function openSaved(id) {
    if (busy && controller) controller.abort();
    const owner = user;
    const r = await api("/api/chats/" + id);
    if (owner !== user) return;
    if (!r.ok) { alert(r.data.error || "Could not open that chat."); return; }
    temporary=false;beforeTemp=null;lastRequest=null;clearDocument();clearPhoto();
    chatId = id; messages = r.data.messages; chatProject = r.data.project_id || null;
    input.value = ""; autosize(); clearDraft(); clearPendingRequest();
    if (recoveryNotice) { recoveryNotice.hidden = true; recoveryNotice.textContent = ""; }
    if ([...modeSel.options].some((o) => o.value === r.data.mode)) modeSel.value = r.data.mode;
    updatePlaceholder(); saveLocal(); showAll(); closeDrawer(); notify();
  }
  async function removeSaved(id) {
    if (!confirm("Move to Trash and revoke any shared link?")) return;
    const result=await api("/api/library/chats/"+id,"POST",{action:"trash"});
    if(!result.ok){alert(result.data.error||"Could not move chat.");return}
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
    if(user!==email)window.AiraChatV3Edits?.clearUndo();
    if(user!==email&&temporary){temporary=false;beforeTemp=null;messages=[];chatId=newId();lastRequest=null;input.value="";showAll()}
    if (user !== email) { savedChats = []; chatFilter = null; }
    const changed=user!==email;
    user = email; sessionInvalid=false; me = email ? (info || {}) : {};
    if(changed||hubSelect?.options.length===1)void refreshHub();
    showGuestTrialPrompt();updateInputLimit();
    if (docAttachBtn) docAttachBtn.hidden = !email;
    if(changed)providerCooldowns.clear();
    if ((changed||!email) && (attachedDoc||largePasteFile)) clearDocument();
    if (!email) chatProject = null;
    $("#accountBtn").textContent = email ? "Account" : "Log in";
    updateSpeakControl();
    notify();
    if (leftEl.textContent) leftText(email ? userPerDay : perDay);
  }

  // Optional browser speech for completed replies. It is off by default and stays local.
  const speakRepliesToggle = $("#speakReplies");
  const speechAvailable = !!(window.speechSynthesis && window.SpeechSynthesisUtterance);
  function updateSpeakControl() {
    if (!speakRepliesToggle) return;
    const enabled = readPrefs().speakReplies === true;
    speakRepliesToggle.checked = enabled && speechAvailable;
    speakRepliesToggle.disabled = !speechAvailable;
    if (!speechAvailable) speakRepliesToggle.title = "Speech replies are not supported by this browser.";
  }
  function speakReply(text) {
    if (!speechAvailable || readPrefs().speakReplies !== true) return;
    const spoken = String(text || "")
      .replace(/\x60{3}[\s\S]*?\x60{3}/g, " Code block omitted. ")
      .replace(/\[([^\]]+)\]\((?:https?:\/\/)[^)]+\)/g, "$1")
      .replace(/https?:\/\/\S+/g, "")
      .replace(/[*_>#]/g, " ")
      .replace(/\s+/g, " ").trim().slice(0, 5000);
    if (!spoken) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(spoken);
      const locale = navigator.language || "en-IN";
      const language = locale.split("-")[0].toLowerCase();
      utterance.lang = locale;
      utterance.rate = 1;
      const voices = window.speechSynthesis.getVoices();
      const voice = voices.find(item => item.lang.toLowerCase() === locale.toLowerCase())
        || voices.find(item => item.lang.toLowerCase().startsWith(language + "-"));
      if (voice) utterance.voice = voice;
      const setAvatarSpeech = speaking => document.dispatchEvent(
        new CustomEvent("aira:avatar-speech", { detail: { speaking } })
      );
      utterance.onstart = () => setAvatarSpeech(true);
      utterance.onend = () => setAvatarSpeech(false);
      utterance.onerror = () => setAvatarSpeech(false);
      window.speechSynthesis.speak(utterance);
    } catch (error) {
      console.warn("[AIRA] Speech playback is unavailable:", error);
    }
  }
  // Main-chat voice input: browser speech recognition feeds the normal AIRA chat router.
  if (voiceInput) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      let listening = false;
      recognition.lang = navigator.language || "en-IN";
      recognition.interimResults = false;
      recognition.continuous = false;
      recognition.onstart = () => {
        listening = true;
        voiceInput.textContent = "■";
        voiceInput.setAttribute("aria-label", "Stop voice input");
        voiceInput.title = "Listening… tap again to stop";
      };
      recognition.onresult = (event) => {
        const transcript = Array.from(event.results || []).map((result) => result[0] && result[0].transcript || "").join(" ").trim();
        if (!transcript) return;
        input.value = [input.value.trim(), transcript].filter(Boolean).join(" ");
        autosize(); saveDraft();
        if (typeof form.requestSubmit === "function") form.requestSubmit();
      };
      recognition.onerror = (event) => {
        voiceInput.title = event.error === "not-allowed" ? "Allow microphone access to use voice input." : "Voice input unavailable. You can type instead.";
      };
      recognition.onend = () => {
        listening = false;
        voiceInput.textContent = "⌕";
        voiceInput.setAttribute("aria-label", "Use voice input");
        if (voiceInput.title === "Listening… tap again to stop") voiceInput.title = "Speak a message to AIRA";
      };
      voiceInput.addEventListener("click", () => {
        if (listening) { recognition.stop(); return; }
        try { recognition.start(); } catch (_) { voiceInput.title = "Microphone is busy. Try again."; }
      });
    } else {
      voiceInput.disabled = true;
      voiceInput.title = "Voice input is not supported in this browser. You can type instead.";
    }
  }
  if (speakRepliesToggle) {
    updateSpeakControl();
    speakRepliesToggle.addEventListener("change", () => {
      const prefs = readPrefs();
      prefs.speakReplies = !!speakRepliesToggle.checked;
      writePrefs(prefs);
      if (!prefs.speakReplies && speechAvailable) {
        window.speechSynthesis.cancel();
        document.dispatchEvent(new CustomEvent("aira:avatar-speech", { detail: { speaking: false } }));
      }
    });
  }
  $("#accountBtn").addEventListener("click", (event) => {
    event.preventDefault();
    if (user && !sessionInvalid) {
      $("#accountName").textContent = me.name || user.split("@")[0];
      $("#accountEmail").textContent = user;
      const pic = $("#accountPic");
      if (me.picture && /^https:\/\//.test(me.picture)) { pic.src = me.picture; pic.hidden = false; } else { pic.removeAttribute("src"); pic.hidden = true; }
      $("#adminLink").hidden = !me.admin;
      const usesPassword = me.hasPassword !== false;
      $("#delLabel").textContent = usesPassword ? "To delete your account and all saved chats, type your password:" : "To delete your account and all saved data, type your email address:";
      $("#delPass").type = usesPassword ? "password" : "email"; $("#delPass").autocomplete = usesPassword ? "current-password" : "off";
      $("#accountStatus").textContent = ""; $("#delPass").value = ""; openDialog(accountDialog);
    } else { loginForFeature(); }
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
    if(r.data.second)return window.AiraShield.second();
    const who = await api("/api/me");
    setUser(r.data.email, who.ok ? who.data : null);
    await saveRemote();       // keep the chat you were just having
    loadList();
  });
  $("#logoutBtn").addEventListener("click", async () => {
    const button = $("#logoutBtn");
    button.disabled = true;
    const result = await api("/api/logout", "POST", {});
    button.disabled = false;
    if (!result.ok) {
      $("#accountStatus").textContent = result.data.error || "Could not sign out. Please try again.";
      $("#accountStatus").classList.add("bad");
      return;
    }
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
    const [cfgRes, meRes] = await Promise.all([window.AiraApp.config, api("/api/me")]);
    const local=loadLocal(meRes.ok ? meRes.data.email : null);
    if (cfgRes.ok) {
      const cfg = cfgRes.data;
      perDay = cfg.perDay || perDay; userPerDay = cfg.userPerDay || userPerDay;
      features = cfg.features || features;
      modelHubConfigured=cfg.modelHubEnabled===true;
      hubRequested=Array.isArray(cfg.modelHubRequested)?cfg.modelHubRequested:[];
      chatRequiresSignIn=cfg.chatRequiresSignIn===true;guestTrial = cfg.guestTrial === true;
      signedInputLimit=cfg.chatInputLimit||100000;guestInputLimit=cfg.guestInputLimit||24000;
      if (cfg.chatMode === "development-mock") {
        const notice = document.createElement("small");
        notice.setAttribute("role","status");
        notice.textContent = "Development mock · No AI connected";
        form.before(notice);
      } else if (cfg.chatProvider === "Groq" && cfg.chatModel) {
        const notice = $("#chatProviderNotice");
        notice.textContent = "Temporary Groq preview · " + cfg.chatModel;
        notice.hidden = false;
      } else if (cfg.chatMode === "offline") {
        input.placeholder = "AI chat offline · API setup pending";
      }
      const rules = (features.searchRules || []).map(([decision, pattern, guard, negate]) =>
        [decision, new RegExp(pattern), guard && new RegExp(guard), negate]);
      window.airaSuggestSearch = value => {
        if (!features.search) return false;
        const text = value.trim().toLowerCase().replace(/\s+/g, " ");
        for (const [decision, pattern, guard, negate] of rules) {
          if (pattern.test(text) && (!guard || guard.test(text) !== negate)) return decision;
        }
        return false;
      };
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
    if (local) { chatId = local.id; messages = local.messages; chatProject = local.project; }
    setUser(meRes.ok ? meRes.data.email : null, meRes.ok ? meRes.data : null);
    if(!meRes.ok){sessionInvalid=true;sessionBanner("AIRA could not verify your sign-in because the service is unavailable. Check your session before continuing.");}
    updatePlaceholder(); showAll(); restoreDraft(); restoreInterruptedNotice(); paintStars();
    if(user){const next=window.AiraAuthReturn?.consume();if(next&&next!==window.AiraAuthReturn.current()){location.replace(next);return}}
    if(user){
      try{
        const held=JSON.parse(sessionStorage.getItem("aira_guest_unsent_draft")||"null");
        if(held&&typeof held.text==="string"&&Date.now()-held.created<3600000&&!input.value){
          input.value=held.text;autosize();saveDraft();showSendIssue("Your unsent guest draft is restored. Press Send when ready.");
          sessionStorage.removeItem("aira_guest_unsent_draft");
        }
      }catch(_){}
    }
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
  if (location.protocol === "file:") $("#nofile").classList.add("is-visible");
  // A small, read-only doorway for the dashboard (dashboard.js). It does not change how chat works.
  function isStrictOutput(prompt){return /\b(?:only\s+(?:valid\s+)?json|json\s+only|sirf\s+(?:valid\s+)?json)\b|केवल\s+JSON|માત્ર\s+(?:માન્ય\s+)?JSON/i.test(prompt||"")}
  function v3EditSnapshot(row,index){
    const m=messages[index];if(!row.isConnected||!m||m.role!=="assistant")return null;
    const count=(m.versions||[]).length;
    return {accountId:user&&!sessionInvalid?String(me.id):null,chatId,index,content:m.content,revision:count+":"+m.content,busy,temporary,model:m.hubModel||"",latest:index===messages.length-1&&!isStrictOutput(messages[index-1]?.content)};
  }
  async function v3Revision(text,count){
    const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
    return count+":"+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
  }
  async function v3EditRequest(selection,action,replacement,signal){
    const m=messages[selection.index], owner=user?String(me.id):null;
    if(owner!==selection.accountId||chatId!==selection.chatId||temporary||busy||!m||m.content!==selection.content)throw Error("Answer or account changed.");
    const rev=await v3Revision(m.content,(m.versions||[]).length);
    const payload={action,index:selection.index,revision:rev,start:selection.start,end:selection.end,selected:selection.selected,correction:selection.correction||"",replacement};
    if(action==="undo")payload.original=replacement;
    const response=await fetch("/api/chat-v3/edits/"+encodeURIComponent(chatId),{method:"POST",credentials:"same-origin",cache:"no-store",signal,headers:{"Content-Type":"application/json","X-Aira-Owner":owner},body:JSON.stringify(payload)});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw Error(data.error||"Could not change this revision.");
    if(user===null||String(me.id)!==owner||chatId!==selection.chatId||messages[selection.index]?.content!==selection.content)throw Error("Current chat changed.");
    return data;
  }
  function mountV3Edit(row,index){
    const edits=window.AiraChatV3Edits;
    if(!edits||row.querySelector(".chat-v3-edits")||isStrictOutput(messages[index-1]?.content))return;
    edits.mount(row,{
      snapshot:()=>v3EditSnapshot(row,index),
      draft:text=>{if(!busy){input.value=text;autosize();saveDraft();input.focus()}},
      format,
      preview:async(selection,signal)=>{
        // Validate the immutable saved selection and ownership on the server;
        // one explicit free text-only call, no history, file, search or tools.
        const verified=await v3EditRequest(selection,"validate",undefined,signal);
        const model=selection.model||hubSelect?.value;
        if(!model||![...hubSelect.options].some(o=>o.value===model&&!o.disabled))throw Error("Choose a verified free text model for this preview.");
        const res=await fetch("/api/chat",{method:"POST",credentials:"same-origin",cache:"no-store",signal,
          headers:{"Content-Type":"application/json","Accept":"text/event-stream","X-Aira-Owner":selection.accountId},
          body:JSON.stringify({mode:"aira",hub_model:model,temporary:true,messages:[{role:"user",content:verified.prompt}],use_history:false,use_memory:false,use_preferences:false,search:false,numeric_tools:false,document_ids:[],answer_size:"standard"})});
        if(!res.ok)throw Error((await res.json().catch(()=>({}))).error||"Replacement unavailable.");
        if(res.headers.get("X-AIRA-Selected-Model")!==model)throw Error("Selected model could not be confirmed.");
        const parser=new window.AiraChatEvents(piece=>answer+=piece),reader=res.body.getReader(),decoder=new TextDecoder();
        let answer="";
        try{for(;;){const {done,value}=await reader.read();if(done)break;parser.push(decoder.decode(value,{stream:true}));}parser.push(decoder.decode());
          if(parser.finish().status!=="completed"||!answer.trim())throw Error("The replacement did not complete.");
          return answer;
        }finally{await reader.cancel().catch(()=>{});}
      },
      apply:async(selection,replacement)=>{
        const data=await v3EditRequest(selection,"apply",replacement);
        messages[index]=data.message;saveLocal();showAll();notify();
        const fresh=messageRows()[index];return fresh?v3EditSnapshot(fresh,index):false;
      },
      undo:async record=>{
        const s=v3EditSnapshot(row,index);if(!s||s.revision!==record.revision||s.content!==record.content)return false;
        const data=await v3EditRequest(s,"undo",record.selection.content);
        messages[index]=data.message;saveLocal();showAll();notify();return true;
      }
    });
  }
  function mountV3Controls(){
    const host=$("#chatV3Tools");if(!host||host.dataset.ready)return;
    host.dataset.ready="1";
    window.AiraV3Context?.mount(host,{getState:()=>window.AiraApp.state,openSaved:id=>openSaved(id),refreshChats:loadList});
    window.AiraChatV3Library?.mount(host);
    window.AiraChatV3Compare?.mountPreferences(host);
    const launch=(label,fn)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=fn;host.appendChild(b)};
    function showOverlay(title,fill){
      $("#chatToolsMenu").open=false;
      const d=document.createElement("dialog");d.className="chat-v3-overlay";const header=document.createElement("header"),h=document.createElement("h2"),close=document.createElement("button"),body=document.createElement("div");
      h.textContent=title;close.type="button";close.textContent="Close";header.append(h,close);d.append(header,body);document.body.append(d);
      let cleanup=fill(body,()=>d.open);const owner=user,original=chatId;
      const guard=()=>{if(user!==owner||chatId!==original||location.hash&&location.hash!=="#/chat")d.close()};
      close.onclick=()=>d.close();d.addEventListener("close",()=>{if(typeof cleanup==="function")cleanup();document.removeEventListener("aira:update",guard);d.remove()},{once:true});
      document.addEventListener("aira:update",guard);d.showModal();
    }
    launch("Compare free models",()=>showOverlay("Compare models",(body,active)=>{
      const snapshot=()=>({owner:user&&!sessionInvalid?String(me.id):null,chatId,temporary,prompt:input.value,messages:messages.map(({role,content})=>({role,content})),
        style:window.AiraChatV3Compare.getStyle(),thinking:$("#reasoningMode")?.value,answerSize:$("#answerSize")?.value,
        unsupported:busy||attached||attachedDoc||isSkillCommand(input.value)||messages.some(m=>m.localSkill==="mask"||m.docIds?.length||m.content?.startsWith("(photo) "))||chatProject||window.AiraV3Context?.enabled()?"Comparison uses an idle plain-text chat without attachments, project or pins.":""});
      const w=window.AiraChatV3Compare.mount(body,{getSnapshot:snapshot,active,accept:({snapshot:frozen,model,answer})=>{
        try{
          const current=window.AiraChatV3Compare.freezeSnapshot(snapshot());
          if(JSON.stringify(current)!==JSON.stringify(frozen)||!answer.trim())return false;
          messages.push({role:"user",content:frozen.prompt,sent:Date.now()},{role:"assistant",content:answer,sent:Date.now(),hubModel:model,completion:"completed"});
          input.value="";autosize();clearDraft();window.AiraChatV3Compare.resetStyle();saveLocal();void saveRemote();showAll();notify();return true;
        }catch{return false}
      }});
      return ()=>w?.close();
    }));
    launch("Selected CSV calculator",()=>showOverlay("Selected CSV calculator",body=>{window.AiraChatEvidence?.mountTableCalculator(body,{owner:()=>user?me.id:null,temporary:()=>temporary})}));
    launch("Download answer files",()=>showOverlay("Local answer file versions",body=>window.AiraChatV3LocalFiles?.mount(body,{owner:()=>String(me.id||"guest")+":"+chatId,source:()=>{const m=messages.at(-1);return m?.role==="assistant"&&(!m.completion||m.completion==="completed")?{index:messages.length-1,content:m.content}:null}})));
    launch("CSV file revisions",()=>showOverlay("Local downloadable file revisions",body=>{window.AiraChatEvidence?.mountFileRevisions(body,{owner:()=>user?String(me.id)+":"+chatId:temporary?"temporary:"+chatId:null,source:()=>{const m=messages.at(-1);return m?.role==="assistant"&&(!m.completion||m.completion==="completed")?m.content:"";}})}));
    refreshMessageActions();
  }

  window.AiraApp = {
    asksForExplanation, formatReply:format, sessionIssue, loginForFeature, mountV3Controls,
    updateDisplayName(email, name) {
      if (user && email === user) {
        me.name = name;
        notify();
      }
    },
    config: api("/api/config"),
    get state() {
      return {
        temporary, busy, chatRequiresSignIn, user:sessionInvalid?null:user, accountId:sessionInvalid?null:me.id, savedChats, currentChatId: chatId, currentChatTitle: messages.find(m => m.role === "user")?.content.slice(0, 60) || "", features, perDay, userPerDay, hasMessages: messages.length > 0,
        profile: {
          name: sessionInvalid?"":me.name || (user ? user.split("@")[0] : ""),
          email: sessionInvalid?null:user,
          picture: !sessionInvalid && typeof me.picture === "string" && /^https:\/\//.test(me.picture) ? me.picture : "",
          signedIn: !!user&&!sessionInvalid,
        },
        speakReplies: readPrefs().speakReplies === true && speechAvailable,
        modes: [...modeSel.options].map((o) => ({ id: o.value, label: o.textContent })),
        mode: modeSel.value, project: chatProject,
      };
    },
    // Put the current chat in a project (or null to take it out). If it is already saved online it is moved there too.
    async setProject(id) {
      if(temporary)return;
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
    consumeLocalPaste(file){if(largePasteFile===file)clearDocument();},
    prefillLocalSkill(id,payload=""){
      if(busy||!window.AiraLocalSkills?.definitions.some(x=>x.id===id))return false;
      if(input.value.trim()&&!confirm("Replace the current unsent draft with a local skill command?"))return false;
      if(id==="mask"&&!temporary){
        showSendIssue("Start Temporary Chat before entering sensitive content.");
      }
      location.hash="#/chat";
      input.value="/skill "+id+"\n"+payload;autosize();saveDraft();input.focus();
      return true;
    },
    hasSavedMode() { return !!readPrefs().mode; },
    startChat(mode, projectId) {
      if (mode && [...modeSel.options].some((o) => o.value === mode)) {
        modeSel.value = mode; const p = readPrefs(); p.mode = mode; writePrefs(p); updatePlaceholder();
      }
      newChat();
      if (projectId) { chatProject = projectId; saveLocal(); notify(); }
    },
    reference(doc){
      if(!user || temporary || busy)return;
      clearDocument();attachedDoc=[{name:doc.name,id:doc.id,reference:true}];
      docAttachLabel.hidden=false;docAttachLabel.textContent="Referencing "+doc.name+" ×";
    },
    referenceSelected(docs){
      if(!user||temporary||busy||!Array.isArray(docs)||!docs.length||docs.length>5||
         docs.some(doc=>!doc||typeof doc.id!=="string"||typeof doc.name!=="string"))return false;
      clearPhoto();clearDocument();
      attachedDoc=docs.map(doc=>({name:doc.name,id:doc.id,reference:true,privateRetrieval:true}));
      docAttachLabel.hidden=false;docAttachLabel.textContent="Selected files only · "+docs.map(d=>d.name).join(", ")+" ×";
      return true;
    },
    detachDocuments(){
      if(busy)return;
      for(const m of messages)delete m.docIds;
      clearDocument();saveLocal();saveRemote();notify();
    },
    documents(){return messages.some(m=>m.docIds?.length)},
    transcript(){return messages.map(({role,content})=>({role,content}))},
    setPhoto(value){if(busy)return;clearDocument();attached=value;thumb.src=value;thumbWrap.hidden=false;input.focus()},
    toggleTemporary(){
      if(busy)return;
      if(!temporary){
        beforeTemp={chatId,chatProject,messages,draft:input.value,user,mode:modeSel.value};
        temporary=true;chatId=newId();chatProject=null;messages=[];input.value="";
      }else{
        temporary=false;
        if(!beforeTemp||beforeTemp.user!==user){newChat();return}
        ({chatId,chatProject,messages}=beforeTemp);input.value=beforeTemp.draft;modeSel.value=beforeTemp.mode;beforeTemp=null;
      }
      lastRequest=null;clearPhoto();clearDocument();autosize();showAll();notify();input.focus();
    },
    async branch(index){
      if(busy||temporary||!user||messages[index]?.role!=="assistant")return false;
      const copy=messages.slice(0,index+1), id=newId(), owner=user, original=chatId;
      const result=await api("/api/chats/"+id,"PUT",{title:"Branch · "+(copy[0]?.content||"Chat").slice(0,28),mode:modeSel.value,messages:copy,project_id:chatProject});
      if (!result.ok||owner!==user||busy||original!==chatId)return false;
      await openSaved(id);loadList();return true;
    },
    openSaved, newChat,
    refreshChats: loadList,
    showChat() { scrollDown(true); if (matchMedia("(pointer: fine)").matches) input.focus(); },
  };
  function example(name) {
    if (!["site","game"].includes(name)) return;
    window.AiraLive.open({files:window.AiraExamples[name].map(f=>({...f}))});
  }
  document.querySelectorAll("[data-example]").forEach(btn=>btn.onclick=()=>example(btn.dataset.example));
  start().then(()=>{
    notify();
    if(location.pathname==="/chat"&&!document.getElementById("view-chat").hidden)
      example(new URLSearchParams(location.search).get("preview"));
  });
})();
