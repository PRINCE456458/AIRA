(() => {
  "use strict";
  const dialog = document.getElementById("commandDialog");
  const search = document.getElementById("commandSearch");
  const results = document.getElementById("commandResults");
  const count = document.getElementById("commandCount");
  const openButton = document.getElementById("openCommand");
  const closeButton = document.getElementById("commandClose");
  if (!dialog || !search || !results || !openButton) return;

  const icons = {
    home:"⌂",chat:"✧",life:"✦",agents:"◈",projects:"▤",opportunities:"◈",knowledge:"◉",team:"♧",simulab:"∿",write:"✎",builder:"⌘",
    image:"▧",voice:"♫",files:"▤",research:"⌕",docs:"▣",planner:"▦",tasks:"✓",
    reminders:"◷",expenses:"＄",library:"▤",memory:"◉",toolbox:"⌘",vision:"◎",
    hologram:"◌",guardian:"⬡",settings:"⚙",pro:"✧",help:"?"
  };
  const descriptions = {
    home:"Your overview, activity and connected capabilities",
    chat:"Talk to AIRA, solve problems and explore ideas",
    life:"Structured help for real-world decisions and tasks",
    agents:"Specialist agents for focused work",
    projects:"Keep related chats and instructions together",
    opportunities:"Track application stages, deadlines and follow-ups for programs and events",
    knowledge:"Explore connections across your saved Library and Memory",
    team:"Collaborate on shared project task boards with invited members",
    simulab:"Create interactive models, run simulations, compare what-if scenarios and export experiment data",
    write:"Draft, rewrite and polish content",
    builder:"Create and refine websites and apps",
    image:"Create images and visual concepts",
    voice:"Speak to AIRA or listen to responses",
    files:"Create downloadable documents",
    research:"Explore topics and organise findings",
    docs:"Ask questions about PDFs and notes",
    planner:"Build study and revision plans",
    tasks:"Manage your to-do list",
    reminders:"Keep track of important moments",
    expenses:"Organise spending records",
    library:"Your saved resources",
    memory:"Manage information AIRA can remember",
    toolbox:"Calculators and useful mini-tools",
    vision:"Understand images and camera input",
    hologram:"Open the interactive AIRA avatar",
    guardian:"Review browser privacy and permissions",
    settings:"Personalise your AIRA workspace",
    pro:"View account plan and usage",
    help:"Get help and send feedback"
  };
  let items = [];
  let active = 0;

  function collect() {
    items = Array.from(document.querySelectorAll("#sideNav .nav-item[data-view]")).map((link) => {
      const id = link.dataset.view;
      const title = (link.textContent || "").trim();
      return { id, title, href: link.getAttribute("href"), description: descriptions[id] || "Open this AIRA workspace", icon: icons[id] || "✧" };
    }).filter((item) => item.id && item.href);
    count.textContent = items.length + " modules";
  }

  function score(item, query) {
    if (!query) return 1;
    const q = query.toLowerCase().trim();
    const title = item.title.toLowerCase();
    const id = item.id.toLowerCase();
    const desc = item.description.toLowerCase();
    if (title === q || id === q) return 100;
    if (title.startsWith(q) || id.startsWith(q)) return 60;
    if (title.includes(q) || id.includes(q)) return 40;
    if (desc.includes(q)) return 15;
    const words = q.split(/\s+/).filter(Boolean);
    return words.every((word) => (title + " " + id + " " + desc).includes(word)) ? 8 : 0;
  }

  function render() {
    const query = search.value;
    const matches = items.map((item) => ({ item, score: score(item, query) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title))
      .slice(0, 12);
    results.replaceChildren();
    active = Math.min(active, Math.max(0, matches.length - 1));
    count.textContent = matches.length + (query ? " matches" : " modules");
    if (!matches.length) {
      const empty = document.createElement("div");
      empty.className = "command-empty";
      empty.textContent = "No matching AIRA tools. Try another keyword.";
      results.appendChild(empty);
      return;
    }
    matches.forEach(({ item }, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "command-result" + (index === active ? " is-active" : "");
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", index === active ? "true" : "false");
      const glyph = document.createElement("span");
      glyph.className = "command-result-icon";
      glyph.textContent = item.icon;
      const copy = document.createElement("span");
      copy.className = "command-result-copy";
      const title = document.createElement("b");
      title.textContent = item.title;
      const desc = document.createElement("small");
      desc.textContent = item.description;
      copy.append(title, desc);
      const arrow = document.createElement("span");
      arrow.className = "command-result-arrow";
      arrow.textContent = "↗";
      button.append(glyph, copy, arrow);
      button.addEventListener("mouseenter", () => { active = index; syncActive(); });
      button.addEventListener("click", () => launch(item));
      results.appendChild(button);
    });
  }

  function syncActive() {
    results.querySelectorAll(".command-result").forEach((node, index) => {
      node.classList.toggle("is-active", index === active);
      node.setAttribute("aria-selected", index === active ? "true" : "false");
    });
    const selected = results.querySelectorAll(".command-result")[active];
    if (selected) selected.scrollIntoView({ block: "nearest" });
  }

  function launch(item) {
    dialog.close();
    location.hash = item.href;
  }

  function open() {
    collect();
    search.value = "";
    active = 0;
    render();
    if (!dialog.open) dialog.showModal();
    requestAnimationFrame(() => search.focus());
  }

  openButton.addEventListener("click", open);
  closeButton.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  search.addEventListener("input", () => { active = 0; render(); });
  search.addEventListener("keydown", (event) => {
    const total = results.querySelectorAll(".command-result").length;
    if (event.key === "ArrowDown" && total) { event.preventDefault(); active = (active + 1) % total; syncActive(); }
    else if (event.key === "ArrowUp" && total) { event.preventDefault(); active = (active - 1 + total) % total; syncActive(); }
    else if (event.key === "Enter" && total) { event.preventDefault(); results.querySelectorAll(".command-result")[active].click(); }
  });
  document.addEventListener("keydown", (event) => {
    if (!document.getElementById("view-chat")?.hidden) return;
    const target = event.target;
    const typing = target && (target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(target.tagName));
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (dialog.open) dialog.close(); else open();
    } else if (event.key === "/" && !typing && !dialog.open && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault(); open();
    }
  });
  collect();
})();