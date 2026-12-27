(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  // Keep the primary navigation compact. The full original module registry below
  // powers the Knowledge/Create hubs and preserves direct routes for every tool.
  const ALL_NAV = [
    [null, [["home", "Command Center", "i-home"], ["chat", "Aira Brain", "i-chat"], ["projects", "Projects", "i-folder"]]],
    ["Create", [["write", "Aira Studio", "i-pen"], ["image", "Image Studio", "i-image"], ["voice", "Aira Voice", "i-mic"], ["files", "PDF & DOCX Creator", "i-doc"], ["builder", "Website Builder", "i-plug"], ["codelab", "AIRA Code Lab", "i-code"], ["repair", "Builder Lab", "i-cog"]]],
    ["Learn", [["research", "Research", "i-search"], ["docs", "PDF & Notes", "i-doc"], ["datastudio", "AIRA Data Studio", "i-brain"], ["planner", "Study Planner", "i-book"], ["agents", "AI Agents", "i-brain"], ["life", "Life Solver", "i-star"]]],
    ["Organise", [["calendar", "AIRA Calendar", "i-book"], ["opportunities", "Opportunity Tracker", "i-star"], ["tasks", "Tasks", "i-check"], ["reminders", "Reminders", "i-bell"], ["expenses", "Expenses", "i-wallet"], ["library", "Library", "i-folder"], ["memory", "Aira Memory", "i-brain"], ["team", "Team Workspace", "i-folder"], ["cloudsync", "AIRA Cloud Sync", "i-brain"], ["offline", "Offline Workspace", "i-check"]]],
    ["Explore", [["toolbox", "Toolbox", "i-plug"], ["vision", "Aira Vision", "i-image"], ["hologram", "Aira Avatar", "i-image"], ["knowledge", "Knowledge Universe", "i-brain"], ["simulab", "SIMULAB", "i-plug"], ["digitaltwin", "Digital Twin", "i-brain"], ["guardian", "AIRA Guardian", "i-cog"], ["sentinel", "AIRA Sentinel", "i-cog"]]],
    ["Account", [["settings", "Settings", "i-cog"], ["backup", "Backup & Restore", "i-folder"], ["pro", "Pro / Subscription", "i-star"], ["help", "Help & Support", "i-help"]]],
  ];
  const NAV = [
    [null, [
      ["chat", "Chat", "i-chat"], ["dot", "Dot", "i-dot"],
      ["team", "Space", "i-space"], ["plugins", "Plugins", "i-plug"],
      ["business", "Business", "i-shop"], ["projects", "Projects", "i-folder"],
      ["image", "Images", "i-image"], ["builder", "Sites", "i-grid"],
      ["reminders", "Scheduled", "i-check"], ["maps", "Maps", "i-map"],
      ["agents", "Agents", "i-agent"], ["research", "Deep research", "i-scope"],
      ["codelab", "Codex", "i-code"], ["settings", "Settings", "i-cog"],
    ]],
  ];
  const VIEWS = {};
  ALL_NAV.forEach(([, items]) => items.forEach(([id, name]) => { VIEWS[id] = name; }));
  NAV.forEach(([, items]) => items.forEach(([id, name]) => { VIEWS[id] = name; }));
  VIEWS["knowledge-hub"] = "Knowledge";
  VIEWS["create"] = "Create";
  VIEWS.activity = "AI Activity";
  for(const f of window.AiraFeatures) VIEWS[f.id]=f.label;
  const TOOL_INFO = {
    knowledge: "Explore connections across your saved Library items and Memory.",
    "knowledge-hub": "Your knowledge and capabilities, organised in one place.",
    create: "Writing, images, documents, coding and website creation.",
    simulab: "Build and run interactive system simulations, compare scenarios, and export experiment data.",
    digitaltwin: "Model real-world systems from CSV observations, test scenario assumptions, inspect trends and export reports.",
    team: "Collaborate on shared project task boards with invited members.",
    offline: "Prepare AIRA for low-connectivity use, check cached workspace files and update this device’s offline package.",
    cloudsync: "Synchronize Code Lab projects and Data Studio datasets across devices with your private AIRA account and conflict protection.",
    life: "Get practical, step-by-step help with everyday real-world problems.",
    agents: "Choose a specialist AI agent for research, study, coding, writing or planning.",
    builder: "Create, preview, edit and download a responsive website with AI.",
    codelab: "Write, save and run browser projects plus supported compiled languages in the embedded multi-language Code Lab.",
    repair: "Diagnose errors, review code, run safe checks and prepare repair patches.",
    write: "Blogs, emails, captions, rewriting and grammar fixes.",
    image: "Turn a description into a picture.",
    voice: "Speak to type, or hear text read aloud.",
    files: "Make a PDF, Word or text file from your text.",
    research: "Search the web and get a summary with sources.",
    docs: "Upload a PDF, then summarise it or ask questions.",
    datastudio: "Import CSV, TSV and JSON datasets, inspect column types, clean missing or duplicate values, chart numeric distributions and export results locally.",
    planner: "Turn an exam date into a day-by-day plan.",
    calendar: "View tasks, reminders and study plans in month or week layouts. Create events and export an .ics calendar.",
    opportunities: "Track internships, hackathons, scholarships and competitions with application stages, deadlines, follow-ups and CSV export.",
    tasks: "A simple to-do list with due dates.",
    reminders: "Get a reminder at a set date and time.",
    expenses: "Track spending by category and month.",
    library: "Everything you saved, in one place.",
    memory: "Tell Aira things to remember about you.",
    toolbox: "Word counter, CGPA calculator, timer and more.",
    hologram: "Open AIRA as an interactive fullscreen 3D human hologram.",
    guardian: "Review browser security and privacy signals.",
    sentinel: "Review selected source files for common security risks and get remediation guidance.",
    settings: "Your name, default mode and your data.",
    backup: "Create password-encrypted backups of local AIRA projects, datasets, preferences and drafts; validate and restore them safely.",
    projects: "Group chats and give Aira standing instructions.",
    pro: "See your plan and limits.",
  };

  // Keep the primary navigation small without unregistering any original module.
  const KNOWLEDGE_GROUPS = [
    { title: "Learn & research", items: [
      ["docs", "PDF & Notes", "Upload documents, ask questions and explore your notes."],
      ["vision", "AIRA Vision", "Understand images and visual information."],
      ["datastudio", "Data Studio", "Explore datasets, charts and structured information."],
      ["life", "Life Solver", "Work through everyday questions and decisions."],
      ["knowledge", "Knowledge Universe", "Explore links between your saved Library items and Memory."],
    ]},
    { title: "Organise & remember", items: [
      ["library", "Library", "Browse saved notes, files and resources."],
      ["memory", "AIRA Memory", "Manage information saved for future conversations."],
      ["planner", "Study Planner", "Build study and revision plans."],
      ["tasks", "Tasks", "Manage to-dos and due dates."],
      ["reminders", "Reminders", "Keep track of important moments."],
      ["calendar", "Calendar", "View and manage your events."],
      ["opportunities", "Opportunity Tracker", "Track applications, events and deadlines."],
      ["expenses", "Expenses", "Organise spending records."],
      ["team", "Team Workspace", "Collaborate on shared project task boards."],
      ["cloudsync", "Cloud Sync", "Synchronise supported workspace data."],
      ["offline", "Offline Workspace", "Check this device's offline workspace."],
      ["backup", "Backup & Restore", "Create and restore encrypted workspace backups."],
    ]},
    { title: "System & performance", items: [
      ["activity", "AI Activity", "Inspect private chat traces, provider routing, latency and fallback events."],
    ]},
    { title: "Explore & advanced", items: [
      ["voice", "AIRA Voice", "Speak to AIRA or listen to responses."],
      ["hologram", "AIRA Avatar", "Open the interactive AIRA avatar."],
      ["guardian", "AIRA Guardian", "Review browser security and privacy signals."],
      ["sentinel", "AIRA Sentinel", "Review source files for common security risks."],
      ["simulab", "SIMULAB", "Build interactive simulations and compare scenarios."],
      ["digitaltwin", "Digital Twin", "Model systems from data and test scenarios."],
      ["pro", "Pro / Subscription", "Review your account plan and usage."],
      ["help", "Help & Support", "Get help and send feedback."],
    ]},
  ];
  const CREATE_GROUPS = [
    { title: "Create with AIRA", items: [
      ["write", "Writing Studio", "Draft, rewrite and polish blogs, emails and other content."],
      ["files", "PDF & DOCX Creator", "Turn your content into downloadable documents."],
      ["builder", "Website & App Builder", "Create, preview and refine websites and apps."],
      ["codelab", "AIRA Code Lab", "Write and work on code projects."],
      ["repair", "Builder Lab", "Diagnose errors and prepare safe code repairs."],
    ]},
  ];
  const MAIN_SECTION_FOR_VIEW = {};
  KNOWLEDGE_GROUPS.forEach(group => group.items.forEach(([id]) => { MAIN_SECTION_FOR_VIEW[id] = "knowledge-hub"; }));
  CREATE_GROUPS.forEach(group => group.items.forEach(([id]) => { MAIN_SECTION_FOR_VIEW[id] = "create"; }));
  MAIN_SECTION_FOR_VIEW["knowledge"] = "knowledge-hub";

  function renderToolHub(root, heading, description, groups) {
    root.replaceChildren();
    root.className = "view page-wrap aira-tool-hub";
    const header = el("header", "aira-hub-header");
    header.appendChild(el("span", "aira-hub-eyebrow", "AIRA WORKSPACE"));
    header.appendChild(el("h2", "", heading));
    header.appendChild(el("p", "", description));
    const searchWrap = el("label", "aira-hub-search");
    searchWrap.appendChild(el("span", "", "⌕"));
    const search = el("input", "", "");
    search.type = "search";
    search.placeholder = "Search tools and capabilities...";
    search.setAttribute("aria-label", "Search tools and capabilities");
    searchWrap.appendChild(search);
    const content = el("div", "aira-hub-groups");
    function renderGroups() {
      const query = search.value.trim().toLowerCase();
      content.replaceChildren();
      let visibleCount = 0;
      groups.forEach(group => {
        const items = group.items.filter(([id, title, detail]) =>
          !query || (id + " " + title + " " + detail + " " + group.title).toLowerCase().includes(query)
        );
        if (!items.length) return;
        visibleCount += items.length;
        const section = el("section", "aira-hub-group");
        const groupHead = el("div", "aira-hub-group-head");
        groupHead.appendChild(el("h3", "", group.title));
        groupHead.appendChild(el("span", "", String(items.length).padStart(2, "0")));
        section.appendChild(groupHead);
        const grid = el("div", "aira-hub-grid");
        items.forEach(([id, title, detail]) => {
          const link = el("a", "aira-hub-card");
          link.href = "#/" + id;
          link.dataset.tool = id;
          link.appendChild(el("span", "aira-hub-card-icon", title.slice(0, 1).toUpperCase()));
          const copy = el("span", "aira-hub-card-copy");
          copy.appendChild(el("b", "", title));
          copy.appendChild(el("small", "", detail));
          link.appendChild(copy);
          link.appendChild(el("span", "aira-hub-card-arrow", "↗"));
          grid.appendChild(link);
        });
        section.appendChild(grid);
        content.appendChild(section);
      });
      if (!visibleCount) content.appendChild(el("p", "aira-hub-empty", "No matching tools. Try another search."));
    }
    search.addEventListener("input", renderGroups);
    root.append(header, searchWrap, content);
    renderGroups();
  }

  window.AiraViews = window.AiraViews || {};
  window.AiraViews["knowledge-hub"] = {
    mount() {},
    async show(root) {
      renderToolHub(root, "Knowledge", "Your knowledge and capabilities, organised in one place. Nothing is removed — open any tool whenever you need it.", KNOWLEDGE_GROUPS);
    },
  };
  window.AiraViews.create = {
    mount() {},
    async show(root) {
      root.replaceChildren();
      root.className = "view page-wrap aira-create-workspace";
      const shell = el("div", "aira-studio-shell");
      const head = el("header", "aira-studio-header");
      const identity = el("div", "aira-studio-identity");
      identity.append(el("span", "aira-studio-eyebrow", "AIRA AI · INTERACTIVE WORKSPACE"));
      identity.append(el("h2", "", "Your ideas, in one workspace."));
      identity.append(el("p", "", "Choose a capability from the side panel. Its working interface opens here, without leaving your AIRA workspace."));
      const status = el("span", "aira-studio-status", "● WORKSPACE READY");
      head.append(identity, status);
      const layout = el("div", "aira-studio-layout");
      const rail = el("aside", "aira-studio-rail");
      rail.append(el("span", "aira-studio-rail-label", "FEATURES"));
      const browser = el("section", "aira-simulation-browser");
      const browserBar = el("div", "aira-simulation-browser-bar");
      const browserDots = el("div", "aira-simulation-dots");
      browserDots.append(el("span", "dot-red"),el("span", "dot-yellow"),el("span", "dot-green"));
      const address = el("div", "aira-simulation-address");
      address.append(el("span", "aira-simulation-lock", "⌑"),el("span", "aira-simulation-url", "aira.ai / workspace"));
      const browserActions = el("span", "aira-simulation-actions", "⋯");
      browserBar.append(browserDots,address,browserActions);
      const preview = el("section", "aira-studio-preview");
      preview.setAttribute("aria-live", "polite");
      browser.append(browserBar,preview);
      const features = [
        {id:"research",name:"Research",eyebrow:"DISCOVER",desc:"Explore topics and collect source-backed findings.",icon:"⌕"},
        {id:"image",name:"Image Studio",eyebrow:"CREATE",desc:"Turn visual ideas into image concepts.",icon:"✧"},
        {id:"agents",name:"AI Agents",eyebrow:"AUTOMATE",desc:"Choose a specialist workflow for focused tasks.",icon:"◈"}
      ];
      const buttons = new Map();
      function showOverview() {
        preview.replaceChildren();
        address.querySelector(".aira-simulation-url").textContent = "aira.ai / workspace";
        const hero = el("div", "aira-studio-preview-hero");
        hero.append(el("span", "aira-studio-eyebrow", "AIRA CREATIVE & INTELLIGENCE SUITE"));
        hero.append(el("h3", "", "One space. Three powerful capabilities."));
        hero.append(el("p", "", "Explore, create and get focused help. Select a feature on the left to open its interactive workspace."));
        const visual = el("div", "aira-studio-visual");
        visual.append(el("span", "aira-studio-visual-orbit orbit-one"),el("span", "aira-studio-visual-orbit orbit-two"),el("span", "aira-studio-visual-core", "A"));
        hero.append(visual);
        const cards = el("div", "aira-studio-feature-grid");
        features.forEach(feature => {
          const tile = el("button", "aira-studio-feature-card");
          tile.type = "button";
          tile.append(el("span", "aira-studio-feature-icon", feature.icon),el("small", "", feature.eyebrow),el("b", "", feature.name),el("span", "", feature.desc),el("i", "", "Open workspace ↗"));
          tile.addEventListener("click", () => openFeature(feature.id));
          cards.append(tile);
        });
        preview.append(hero,cards);
      }
      async function openFeature(id) {
        const feature = features.find(item => item.id === id);
        if (!feature) return;
        buttons.forEach((button, key) => {
          const active = key === id;
          button.classList.toggle("active", active);
          button.setAttribute("aria-current", active ? "page" : "false");
        });
        preview.replaceChildren();
        address.querySelector(".aira-simulation-url").textContent = "aira.ai / workspace / " + feature.id;
        const site = el("div", "aira-sim-site aira-sim-site-" + id);
        const siteHead = el("header", "aira-sim-site-head");
        const brand = el("div", "aira-sim-site-brand");
        brand.append(el("span", "aira-sim-site-mark", "A"), el("span", "", "AIRA"));
        const breadcrumb = el("div", "aira-sim-site-breadcrumb");
        breadcrumb.append(el("span", "", "Workspace"), el("span", "aira-sim-site-sep", "/"), el("b", "", feature.name));
        const siteStatus = el("span", "aira-sim-site-status", "● CONNECTED");
        siteHead.append(brand, breadcrumb, siteStatus);
        const siteContent = el("main", "aira-sim-site-content");
        site.append(siteHead, siteContent);
        preview.append(site);
        siteContent.append(el("div", "aira-studio-loading", "Opening " + feature.name + "…"));
        const module = (window.AiraViews || {})[id];
        if (!module || typeof module.show !== "function") {
          siteContent.replaceChildren(el("p", "aira-studio-error", feature.name + " is temporarily unavailable. Refresh AIRA and try again."));
          return;
        }
        try {
          if (!siteContent.dataset["mounted" + id] && typeof module.mount === "function") {
            await module.mount(siteContent);
            siteContent.dataset["mounted" + id] = "1";
          }
          await module.show(siteContent);
        } catch (error) {
          console.error("[AIRA] Studio feature failed:", id, error);
          siteContent.replaceChildren(el("p", "aira-studio-error", "AIRA could not open " + feature.name + ". Please try again."));
        }
      }
      features.forEach(feature => {
        const item = el("button", "aira-studio-rail-item");
        item.type = "button";
        item.append(el("span", "aira-studio-rail-icon", feature.icon),el("span", "aira-studio-rail-copy", feature.name),el("span", "aira-studio-rail-arrow", "↗"));
        item.addEventListener("click", () => openFeature(feature.id));
        buttons.set(feature.id, item);
        rail.append(item);
      });
      const railFoot = el("div", "aira-studio-rail-foot");
      railFoot.append(el("span", "", "AIRA AI"),el("small", "", "Your workspace"));
      rail.append(railFoot);
      layout.append(rail,browser);
      shell.append(head,layout);
      root.append(shell);
      showOverview();
      const more = el("section", "aira-studio-more");
      more.append(el("div", "aira-studio-more-head", "MORE WORKSPACE TOOLS"));
      renderToolHub(more, "Keep building", "Your other AIRA creation tools remain available below.", CREATE_GROUPS);
      root.append(more);
    },
  };

  const COLLAPSE_KEY = "aira_side_collapsed";

  const MODE_INFO = {
    aira: ["General help", "Ask anything. Short, friendly answers."],
    study: ["Study helper", "Step-by-step explanations with a quick check question."],
    coder: ["Coder", "Beginner-friendly code with simple explanations."],
    friend: ["Friend", "A warm, casual chat when you just want to talk."],
    builder: ["Website builder", "Describe a site, then preview or download it."],
    repair: ["Builder Lab", "Debug code, inspect logs and prepare safe fixes."],
  };

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const icon = (id) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "ic");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", "#" + id);
    svg.appendChild(use);
    return svg;
  };
  const state = () => (window.AiraApp ? window.AiraApp.state : null);

  // ---------- sidebar ----------
  const shell = $("#shell"), sideScrim = $("#sideScrim");
  const sideBtn = $("#sideBtn"), sidebar = $("#sidebar");
  const isMobile = () => window.matchMedia("(max-width: 899px)").matches;
  function syncSideAccessibility() {
    const open = shell.classList.contains("side-open");
    sideBtn.setAttribute("aria-expanded", String(open));
    sideBtn.setAttribute("aria-controls", "sidebar");
    const visuallyHidden = isMobile() && !open;
    sidebar.setAttribute("aria-hidden", String(visuallyHidden));
    sidebar.inert = visuallyHidden;
  }
  function openSide() {
    shell.classList.add("side-open");
    sideScrim.hidden = false;
    syncSideAccessibility();
  }
  function closeSide(restoreFocus = false) {
    const wasOpen = shell.classList.contains("side-open");
    shell.classList.remove("side-open");
    sideScrim.hidden = true;
    syncSideAccessibility();
    if (restoreFocus && wasOpen && isMobile()) sideBtn.focus({ preventScroll: true });
  }
  sideBtn.addEventListener("click", () => (shell.classList.contains("side-open") ? closeSide() : openSide()));
  sideScrim.addEventListener("click", () => closeSide(true));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSide(true); });
  window.addEventListener("resize", () => {
    if (!isMobile()) closeSide();
    else syncSideAccessibility();
  });
  syncSideAccessibility();
  try { if (localStorage.getItem(COLLAPSE_KEY) === "1") shell.classList.add("collapsed"); } catch (e) { /* ignore */ }
  $("#collapseBtn").addEventListener("click", () => {
    shell.classList.toggle("collapsed");
    try { localStorage.setItem(COLLAPSE_KEY, shell.classList.contains("collapsed") ? "1" : "0"); } catch (e) { /* ignore */ }
  });

  // ---------- side menu (built from NAV above) ----------
  const sideNav = $("#sideNav");
  NAV.forEach(([label, items]) => {
    if (label) sideNav.appendChild(el("p", "side-label side-text", label));
    items.forEach(([id, name, ic]) => {
      const a = el("a", "nav-item");
      a.href = "#/" + id; a.dataset.view = id; a.title = name;
      a.appendChild(icon(ic));
      a.appendChild(el("span", "side-text", name));
      sideNav.appendChild(a);
    });
  });

  // ---------- routing (#/home, #/chat, #/projects, #/write ...) ----------
  let current = "";
  function ensureSection(name) {
    let sec = $("#view-" + name);
    if (!sec) {
      sec = el("section", "view page-wrap"); sec.id = "view-" + name; sec.hidden = true;
      sec.setAttribute("aria-label", VIEWS[name]);
      $(".main").appendChild(sec);
    }
    return sec;
  }
  async function showModule(name, arg) {
    const sec = ensureSection(name);
    const mod = (window.AiraViews || {})[name];
    const who = (state() && state().user) || "";
    try {
      if (!mod || typeof mod.show !== "function") {
        throw new Error("The " + name + " module did not register. Check that its script loaded successfully.");
      }
      if (!sec.dataset.mounted) {
        if (typeof mod.mount === "function") await mod.mount(sec);
        sec.dataset.mounted = "1";
      }
      sec.dataset.user = who;
      await mod.show(sec, arg);
      window.AiraMore?.enhance(name,sec);
      if (current === name) sec.hidden = false;
    } catch (error) {
      console.error("[AIRA] Module render failed:", name, error);
      sec.replaceChildren();
      sec.className = "view page-wrap aira-module-error";
      sec.hidden = current !== name;
      const card = document.createElement("section");
      card.className = "card";
      const heading = document.createElement("h2");
      heading.textContent = "AIRA could not open " + (VIEWS[name] || name);
      const detail = document.createElement("pre");
      detail.className = "aira-module-error-detail";
      detail.textContent = error && error.stack ? error.stack : String(error);
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "primary";
      retry.textContent = "Try again";
      retry.addEventListener("click", () => showModule(name, arg));
      card.append(heading, detail, retry);
      sec.appendChild(card);
    }
  }
  async function route() {
    try {
    const m = location.hash.match(/^#\/([\w-]+)(?:\/([a-f0-9]{16}))?/) || [];
    const name = m[1];
    if (name === "business") { location.replace("/tracker"); return; }
    const view = VIEWS[name] ? name : "chat";
    current = view;
    document.body.classList.toggle("aira-hologram-active", view === "hologram");
    const mod = (window.AiraViews || {})[view];
    if (view !== "home" && view !== "chat" && view !== "projects" && view !== "help") ensureSection(view);
    document.querySelectorAll(".main > .view").forEach((sec) => { sec.hidden = sec.id !== "view-" + view; });
    document.querySelectorAll(".nav-item[data-view]").forEach((a) => {
      const activeView = MAIN_SECTION_FOR_VIEW[view] || view;
      const on = a.dataset.view === activeView;
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    $("#viewTitle").textContent = VIEWS[view];
    document.title = VIEWS[view] + " - Aira AI";
    closeSide();
    if (view === "chat" && window.AiraApp) window.AiraApp.showChat();
    if (view === "home") {
      refreshUsage();
      render();
    }
    if (view !== "home" && view !== "chat" && view !== "projects" && view !== "help") {
      await showModule(view, m[2] || "");
    }
    document.dispatchEvent(new CustomEvent("aira:route", { detail: { view, arg: view === "projects" ? m[2] || "" : "" } }));
    } catch (error) {
      console.error("[AIRA] Route failed:", error);
      const main = $(".main");
      let panel = $("#aira-route-fatal");
      if (!panel) {
        panel = document.createElement("section");
        panel.id = "aira-route-fatal";
        panel.className = "view page-wrap aira-module-error";
        main.appendChild(panel);
      }
      document.querySelectorAll(".main > .view").forEach(sec => { sec.hidden = true; });
      panel.hidden = false;
      panel.replaceChildren();
      const card = document.createElement("section");
      card.className = "card";
      const title = document.createElement("h2");
      title.textContent = "AIRA page failed to load";
      const detail = document.createElement("pre");
      detail.className = "aira-module-error-detail";
      detail.textContent = error && error.stack ? error.stack : String(error);
      const retry = document.createElement("button");
      retry.className = "primary";
      retry.type = "button";
      retry.textContent = "Retry page";
      retry.addEventListener("click", () => route());
      card.append(title, detail, retry);
      panel.appendChild(card);
    }
  }
  window.addEventListener("hashchange", route);

  // ---------- Home ----------
  let usage = null;
  async function refreshUsage() {
    try {
      const r = await fetch("/api/usage");
      usage = r.ok ? await r.json() : null;
    } catch (e) { usage = null; }
    renderUsage();
  }
  function renderUsage() {
    const text = $("#usageText"), note = $("#usageNote"), bar = $("#usageBar");
    if (!usage) {
      text.textContent = "Not available right now";
      note.textContent = "Usage could not be loaded. Chat still works.";
      window.AiraProgress(bar, 0);
      return;
    }
    text.textContent = usage.left + " of " + usage.limit + " messages left";
    const pct = Math.min(100, Math.round((usage.used / Math.max(usage.limit, 1)) * 100));
    window.AiraProgress(bar, pct);
    $("#usageBarWrap").setAttribute("aria-valuenow", String(pct));
    note.textContent = usage.loggedIn ? "Logged-in accounts get a higher daily limit. It resets every day." : "Log in for a higher daily limit. It resets every day.";
  }

  function renderModes(s) {
    const box = $("#modeCards");
    // The current Command Deck uses static .cc-modules cards in index.html.
    // Keep this legacy renderer optional so a missing legacy container cannot crash Home.
    if (!box) return;
    box.replaceChildren();
    s.modes.forEach((m) => {
      const info = MODE_INFO[m.id] || [m.label, "Start a chat in this mode."];
      const card = el("button", "mode-card");
      card.type = "button";
      card.appendChild(el("b", "", info[0]));
      card.appendChild(el("span", "", info[1]));
      card.addEventListener("click", () => { window.AiraApp.startChat(m.id); location.hash = "#/chat"; });
      box.appendChild(card);
    });
  }

  function renderRecent(s) {
    const list = $("#recentList"), empty = $("#recentEmpty"), login = $("#homeLogin");
    list.replaceChildren();
    login.hidden = !!s.user;
    if (s.user) {
      if (!s.savedChats.length) { empty.textContent = "No saved chats yet. Start one and it will appear here."; return; }
      empty.textContent = "";
      s.savedChats.slice(0, 5).forEach((c) => {
        const li = el("li");
        const b = el("button", "recent-item", c.title);
        b.type = "button";
        b.addEventListener("click", async () => { await window.AiraApp.openSaved(c.id); location.hash = "#/chat"; });
        li.appendChild(b);
        list.appendChild(li);
      });
    } else if (s.hasMessages) {
      empty.textContent = "You have a chat in progress in this browser.";
      const li = el("li"); const b = el("a", "recent-item", "Continue your chat"); b.href = "#/chat"; li.appendChild(b); list.appendChild(li);
    } else {
      empty.textContent = "Chats are kept only in this browser until you log in.";
    }
  }

  function renderCaps(s) {
    const caps = $("#capList");
    caps.replaceChildren();
    const rows = [
      ["AI chat with 5 modes", true],
      ["Website builder with preview", true],
      ["Saved chats (needs an account)", true],
      ["Projects with custom instructions (needs an account)", true],
      ["Writing Studio, PDF & Notes, Tasks, Expenses, Memory", true],
      ["Web search and Research assistant", !!s.features.search],
      ["Photo understanding", !!s.features.image],
      ["Image Studio (picture generation)", !!s.features.imageGen],
    ];
    rows.forEach(([name, on]) => {
      const li = el("li", on ? "on" : "off");
      li.appendChild(el("span", "dot"));
      li.appendChild(el("span", "", name));
      li.appendChild(el("em", "", on ? "On" : "Off"));
      caps.appendChild(li);
    });
  }

  function renderHello(s) {
    const name = s.user ? s.user.split("@")[0] : "";
    $("#homeHello").textContent = name ? "Welcome back, " + name : "Welcome to Aira";
  }

  // ---------- Help ----------
  function setupHelp() {
    $("#helpFeedback").addEventListener("click", () => $("#openFeedback").click());
    window.AiraApp.config.then(({data: cfg}) => {
      if (cfg.whatsapp && /^https:\/\/wa\.me\//.test(cfg.whatsapp)) { const a = $("#helpWhatsapp"); a.href = cfg.whatsapp; a.hidden = false; }
      if (cfg.instagram && /^https:\/\//.test(cfg.instagram)) { const a = $("#helpInsta"); a.href = cfg.instagram; a.hidden = false; }
    }).catch(() => {});
  }

  $("#homeLogin").addEventListener("click", () => $("#accountBtn").click());

  const previous = new Map();
  function update(draw, data, state) {
    const key = JSON.stringify(data);
    if (previous.get(draw) === key) return;
    draw(state);
    previous.set(draw, key);
  }
  function render() {
    const s = state();
    if (!s) return;
    update(renderHello, s.user, s);
    update(renderModes, s.modes, s);
    update(renderRecent, [s.user, s.user ? s.savedChats.slice(0, 5).map(c => [c.id, c.title]) : s.hasMessages], s);
    update(renderCaps, [s.features.search, s.features.image, s.features.imageGen], s);
    renderTools();
  }
  function renderTools() {
    const box = $("#toolCards");
    if (box.dataset.done) return;
    box.dataset.done = "1";
    NAV.forEach(([, items]) => items.forEach(([id, name]) => {
      if (!TOOL_INFO[id]) return;
      const card = el("a", "mode-card"); card.href = "#/" + id;
      card.appendChild(el("b", "", name)); card.appendChild(el("span", "", TOOL_INFO[id]));
      box.appendChild(card);
    }));
  }
  document.addEventListener("aira:update", () => {
    render(); if (current === "home") refreshUsage();
    // a section built by views1/views2 is redrawn when the person logs in or out
    const sec = window.AiraViews && window.AiraViews[current] ? $("#view-" + current) : null;
    if (sec && sec.dataset.mounted && sec.dataset.user !== ((state() && state().user) || "")) showModule(current, "");
  });

  setupHelp();
  route();
})();
