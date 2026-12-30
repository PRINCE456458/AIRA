(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const form = $("#form"), input = $("#input"), chat = $("#chat");
  const searchOn = $("#searchOn");
  if (!form || !input || !chat || $("#aira-intelligence")) return;

  const STORE = "aira_task_tracker_v1";
  const registry = [
    { id:"agent", name:"AI Agents", route:"#/agents", description:"Delegate a bounded task to a specialist agent", match:/\b(ai agent|agents?|autonomous|multi.?agent|delegate|automate workflow|agent banao|kaam automate)\b/i },
    { id:"coding", name:"Code Lab", route:"#/code-lab", description:"Write, inspect and debug code", match:/\b(code|coding|debug|bug fix|python|javascript|typescript|html|css|sql|compiler|syntax error|code likho|error fix|bug fix karo)\b/i },
    { id:"research", name:"Research", route:"#/research", description:"Web research, current facts and sourced summaries", match:/\b(research|latest|current|today|news|sources?|citations?|web search|find online|look up|aaj ke|aaj ka|latest batao|online dhundo)\b/i },
    { id:"builder", name:"App Builder", route:"#/builder", description:"Create and preview websites or app prototypes", match:/\b(website|web app|app builder|landing page|prototype|website banao|site banao|app banao|(?:build|create|make|develop)\s+(?:a |an )?(?:website|web app|app|prototype))\b/i },
    { id:"write", name:"Aira Studio", route:"#/write", description:"Draft, rewrite, polish and format writing", match:/\b(write|writing|draft|email|caption|blog|article|rewrite|grammar|proofread|resume|cover letter|likho|likhna|email banao|caption likho)\b/i },
    { id:"image", name:"Image Studio", route:"#/image", description:"Create a visual from a text description", match:/\b(image|picture|illustration|poster|logo|thumbnail|visual|draw|generate an image|tasveer|image banao|photo banao)\b/i },
    { id:"docs", name:"PDF & Notes", route:"#/docs", description:"Work with uploaded PDFs and notes", match:/\b(pdf|document|docx|notes|summarize this file|summarise this file|extract from file|file samjhao)\b/i },
    { id:"planner", name:"Study Planner", route:"#/planner", description:"Turn study goals and exam dates into a schedule", match:/\b(study plan|revision plan|exam schedule|study schedule|timetable|revision timetable|padhai ka plan|time table|padhai schedule)\b/i },
    { id:"tasks", name:"Tasks", route:"#/tasks", description:"Track to-dos and due dates", match:/\b(to-do|todo|task list|remind me|track tasks|checklist|yaad dilao|kaam ki list)\b/i }
  ];

  let history = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE) || "[]");
    if (Array.isArray(parsed)) history = parsed.filter(x => x && typeof x.title === "string").slice(-20);
  } catch (_) {}

  const panel = document.createElement("section");
  panel.id = "aira-intelligence";
  panel.className = "aira-intel";
  panel.setAttribute("aria-label", "AIRA tool intelligence and task progress");
  panel.innerHTML = '<div class="aira-intel-head"><span class="aira-intel-kicker">AIRA INTELLIGENCE</span><span class="aira-intel-state" id="airaIntelState" aria-live="polite">READY</span></div>' +
    '<div class="aira-intel-main"><div class="aira-intel-recommend"><div><small>RECOMMENDED TOOL</small><strong id="airaIntelTool">AIRA Chat</strong><p id="airaIntelWhy">Ask anything. AIRA will suggest a workspace when it helps.</p></div><a id="airaIntelOpen" href="#/chat" hidden>Open tool ↗</a></div>' +
    '<div class="aira-intel-plan" id="airaIntelPlan" hidden><small>PROPOSED TASK PLAN</small><ol id="airaIntelSteps"></ol></div></div>' +
    '<div class="aira-intel-approval" id="airaIntelApproval" hidden><div><b>Web search needs your approval</b><p id="airaIntelApprovalText">This request may use an external search provider. Nothing will be searched until you approve.</p></div><button type="button" id="airaIntelApprove">Approve & search</button><button type="button" id="airaIntelOffline">Answer without search</button></div>' +
    '<div class="aira-intel-progress"><div class="aira-intel-progress-top"><small>TASK PROGRESS</small><span id="airaIntelProgressLabel" aria-live="polite">No active task</span></div><div class="aira-intel-track"><i id="airaIntelProgressBar"></i></div><ol id="airaIntelHistory" class="aira-intel-history"></ol></div>';
  const details = document.createElement("details");
  details.className = "task-details";
  details.dataset.state = "ready";
  const summary = document.createElement("summary");
  summary.append("Task details · ", panel.querySelector("#airaIntelState"));
  const approvalRow = panel.querySelector("#airaIntelApproval");
  panel.querySelector(".aira-intel-head").remove();
  details.append(summary, panel);
  form.before(details, approvalRow);

  const el = (id) => $("#" + id);
  const safeSave = () => { if(window.AiraApp?.state.temporary)return; try { localStorage.setItem(STORE, JSON.stringify(history.slice(-20))); } catch (_) {} };
  const escapeText = (value) => String(value || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let activeTask = null;
  let approvedText = "";

  function classify(text) {
    const value = String(text || "").trim();
    const suggestSearch = !!window.airaSuggestSearch?.(value);
    const selected = registry.find(tool => tool.id === "research" ? suggestSearch : tool.match.test(value));
    const imageAttached = !!($("#thumbWrap") && !$("#thumbWrap").hidden);
    let tool = selected || { id:"chat", name:"AIRA Chat", route:"#/chat", description:"General questions, explanations and problem solving" };
    let why = tool.description;
    if (imageAttached) {
      tool = { id:"vision", name:"AIRA Vision", route:"#/vision", description:"Understand the picture attached to your message" };
      why = "A photo is attached, so visual understanding is the best fit.";
    } else if (tool.id === "research") {
      why = "This request depends on finding or checking information. Use Research for source-backed work, or approve web search in chat.";
    } else if (tool.id === "builder") {
      why = "The request is about creating a website or app. App Builder has a dedicated preview and build workspace.";
    } else if (tool.id === "write") {
      why = "Aira Studio is designed for drafting, rewriting and polishing ready-to-use text.";
    } else if (tool.id === "image") {
      why = "Image Studio is the dedicated workspace for visual creation.";
    } else if (tool.id === "docs") {
      why = "PDF & Notes is better suited to uploaded documents and extracting their content.";
    } else if (tool.id === "planner") {
      why = "Study Planner can turn a study goal and exam date into a structured schedule.";
    } else if (tool.id === "tasks") {
      why = "Tasks keeps individual to-dos and due dates organised.";
    }
    const complex = value.length > 150 || /\b(and then|also|first|second|finally|step by step|complete project|end to end|full app|all features|multiple|workflow)\b/i.test(value);
    const plans = {
      research:["Clarify the question and scope","Find relevant, reliable sources","Compare evidence and note uncertainty","Prepare a sourced summary"],
      builder:["Confirm the goal and core requirements","Choose the page structure and interactions","Build the smallest complete version","Review behavior and prepare a preview"],
      write:["Identify audience, purpose and tone","Organise the key points","Draft the content","Polish clarity and check requirements"],
      image:["Confirm the subject and visual goal","Choose composition and visual direction","Prepare the image request","Review the result against the brief"],
      docs:["Read the supplied document","Extract relevant sections and key facts","Organise findings by topic","Summarise without adding unsupported details"],
      planner:["Define the goal, deadline and available time","Break the goal into manageable sessions","Add practice and review checkpoints","Check that the schedule is realistic"],
      tasks:["Identify the actions and due dates","Order tasks by priority","Add the tasks to the tracker","Review and update progress"],
      agent:["Define the goal, constraints and allowed actions","Choose the specialist and tools","Complete bounded steps and collect evidence","Review the result and flag anything needing approval"],
      coding:["Understand expected behavior and current code","Inspect relevant files and reproduce the issue","Make the smallest compatible change","Run syntax, regression and edge-case checks"],
      chat:["Break the request into smaller questions","Work through the important parts","Check the result against the request"]
    };
    return {tool, why, complex, steps:plans[tool.id] || plans.chat, requiresApproval:suggestSearch && !imageAttached};
  }

  function render() {
    const value = input.value.trim();
    const result = classify(value);
    el("airaIntelTool").textContent = result.tool.name;
    el("airaIntelWhy").textContent = value ? result.why : "Ask anything. AIRA will suggest a workspace when it helps.";
    const open = el("airaIntelOpen");
    open.href = result.tool.route;
    open.hidden = !value || result.tool.id === "chat";
    const plan = el("airaIntelPlan"), steps = el("airaIntelSteps");
    plan.hidden = !value || !result.complex;
    steps.replaceChildren();
    if (!plan.hidden) result.steps.forEach((step) => { const li = document.createElement("li"); li.textContent = step; steps.appendChild(li); });
    const approval = el("airaIntelApproval");
    const canApprove = result.requiresApproval && searchOn && !searchOn.disabled;
    approval.hidden = !canApprove || !!(searchOn && searchOn.checked);
    details.dataset.state = activeTask ? activeTask.status : (value ? "suggestion" : "ready");
    el("airaIntelState").textContent = activeTask ? activeTask.status.toUpperCase() : (value ? "SUGGESTION READY" : "READY");
    return result;
  }

  function renderHistory() {
    const list = el("airaIntelHistory");
    list.replaceChildren();
    history.slice(-3).reverse().forEach(task => {
      const li = document.createElement("li");
      li.className = "aira-intel-history-item " + task.status;
      const title = document.createElement("span"); title.textContent = task.title;
      const status = document.createElement("b"); status.textContent = task.status;
      li.append(title, status); list.appendChild(li);
    });
    if (!history.length) {
      const li = document.createElement("li"); li.className = "aira-intel-empty"; li.textContent = "Your recent chat tasks will appear here."; list.appendChild(li);
    }
  }

  function setProgress(status) {
    if (!activeTask) return;
    activeTask.status = status;
    const pct = status === "pending" ? 18 : status === "running" ? 58 : status === "completed" ? 100 : 100;
    el("airaIntelProgressBar").style.width = pct + "%";
    el("airaIntelProgressBar").dataset.status = status;
    el("airaIntelProgressLabel").textContent = status === "completed" ? "Completed" : status === "failed" ? "Needs attention" : status === "running" ? "AIRA is working…" : "Waiting to start";
    details.dataset.state = status;
    el("airaIntelState").textContent = status.toUpperCase();
    renderHistory();
    safeSave();
  }

  function beginPending() {
    if(window.AiraApp?.state.temporary){ activeTask=null;return;}
    const title = input.value.trim().slice(0, 90);
    if (!title) return;
    activeTask = { id: Date.now().toString(36), title, status:"pending" };
    history.push(activeTask);
    history = history.slice(-20);
    setProgress("pending");
  }

  input.addEventListener("input", render);
  $("#thumbWrap")?.addEventListener("change", render);
  form.addEventListener("submit", (event) => {
    const text = input.value.trim();
    if (approvedText && approvedText === text) {
      approvedText = "";
      beginPending();
      return;
    }
    const result = classify(text);
    if (result.requiresApproval && searchOn && !searchOn.disabled && !searchOn.checked) {
      event.preventDefault();
      event.stopImmediatePropagation();
      el("airaIntelApproval").hidden = false;
      el("airaIntelApprovalText").textContent = "A web search can contact an external provider. AIRA will only enable it after you approve this request.";
      details.dataset.state = "approval";
      el("airaIntelState").textContent = "APPROVAL REQUIRED";
      return;
    }
    beginPending();
  }, true);

  function submitOnce(choice) {
    const text = input.value.trim();
    if (!text || !classify(text).requiresApproval || !searchOn || searchOn.disabled) return;
    form.dataset.searchOnce = choice;
    approvedText = text;
    el("airaIntelApproval").hidden = true;
    try { form.requestSubmit(); }
    finally { delete form.dataset.searchOnce; approvedText = ""; }
  }
  el("airaIntelApprove").addEventListener("click", () => submitOnce("yes"));
  el("airaIntelOffline").addEventListener("click", () => submitOnce("no"));

  window.addEventListener("aira:task-status", (event) => {
    if (!activeTask) return;
    const status = event.detail && event.detail.status;
    if (["running","completed","failed"].includes(status)) {
      setProgress(status);
      if (status === "completed" || status === "failed") activeTask = null;
      render();
    }
  });

  $("#send")?.addEventListener("click", () => { if (input.value.trim()) render(); });
  render();
  renderHistory();
})();