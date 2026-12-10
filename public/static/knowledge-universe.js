(() => {
  "use strict";
  const K = window.AiraKit;
  const { el, call, card, input, button, status, say, empty, needLogin, pageHead, safeUrl, download } = K;
  const NS = "http://www.w3.org/2000/svg";
  const STOP = new Set(["about","after","again","also","and","are","because","been","being","between","could","from","have","into","just","more","most","only","other","over","same","some","such","than","that","their","there","these","they","this","those","through","under","very","what","when","where","which","while","with","your","aira","make","made","note","notes","project","projects"]);
  const words = value => [...new Set(String(value || "").toLowerCase().match(/[a-z0-9]{3,}/g) || [])].filter(w => !STOP.has(w));
  const svg = (tag, attrs) => { const n = document.createElementNS(NS, tag); Object.entries(attrs || {}).forEach(([k,v]) => n.setAttribute(k, String(v))); return n; };

  VIEWS();
  function VIEWS() {
    window.AiraViews = window.AiraViews || {};
    window.AiraViews.knowledge = {
      mount() {},
      async show(root) {
        root.replaceChildren();
        root.className = "view page-wrap knowledge-page";
        pageHead(root, "Knowledge Universe", "Explore connections across your saved Library items and Memory. Links are inferred from shared keywords, not AI-verified facts.");
        if (!K.user()) return needLogin(root, "Log in to explore your Knowledge Universe");
        const controls = el("section", "card ku-controls");
        const query = input("search", { maxlength: "80", placeholder: "Search your knowledge..." });
        const refresh = button("↻ Refresh", "ghost small");
        const exportBtn = button("Export map", "ghost small");
        const state = status();
        controls.append(query, refresh, exportBtn, state);
        const stats = el("div", "ku-stats");
        const graphCard = card("Knowledge map", "Select a node to inspect the saved item. Nearby nodes share one or more meaningful keywords.");
        const graphWrap = el("div", "ku-graph-wrap");
        const graph = svg("svg", { viewBox: "0 0 900 520", role: "img", "aria-label": "Map of saved knowledge and keyword connections", class: "ku-graph" });
        graphWrap.appendChild(graph); graphCard.appendChild(graphWrap);
        const lower = el("div", "ku-lower");
        const listCard = card("Your knowledge", "Saved notes, research, writing, images and memories.");
        const list = el("div", "ku-list");
        listCard.appendChild(list);
        const detail = card("Details", "Choose a node or saved item to inspect it.");
        detail.classList.add("ku-detail");
        lower.append(listCard, detail);
        root.append(controls, stats, graphCard, lower);

        let entries = [];
        function makeEntry(item, type) {
          const title = type === "memory" ? "Memory" : (item.title || "Untitled");
          const body = type === "memory" ? item.text : (item.preview || item.body || "");
          return { id: String(item.id), type, title, body: String(body || ""), kind: item.kind || type, tokens: words(title + " " + body).slice(0, 36), raw: item };
        }
        function renderDetail(entry, full) {
          detail.replaceChildren(el("h3", "", entry.title), el("span", "ku-type", entry.type === "memory" ? "MEMORY" : String(entry.kind).toUpperCase()));
          const body = el("p", "ku-detail-body", full || entry.body || "No preview text available.");
          detail.appendChild(body);
          if (entry.type === "item" && entry.kind === "image") {
            const img = el("img", "ku-detail-image"); img.alt = entry.title; img.loading = "lazy"; img.src = "/api/items/" + encodeURIComponent(entry.id) + "/image"; detail.appendChild(img);
          }
          if (entry.type === "item" && entry.raw.meta && Array.isArray(entry.raw.meta.sources)) {
            entry.raw.meta.sources.slice(0, 8).forEach(source => {
              const a = el("a", "ku-source", source.title || source.url); a.href = safeUrl(source.url); a.target = "_blank"; a.rel = "noopener noreferrer"; detail.appendChild(a);
            });
          }
        }
        async function inspect(entry) {
          renderDetail(entry);
          if (entry.type !== "item") return;
          const r = await call("/api/items/" + encodeURIComponent(entry.id));
          if (r.ok && r.data.item) {
            entry.raw = r.data.item;
            renderDetail(entry, r.data.item.body || entry.body);
          }
        }
        function draw() {
          const q = query.value.trim().toLowerCase();
          const shown = entries.filter(e => !q || (e.title + " " + e.body + " " + e.kind).toLowerCase().includes(q)).slice(0, 48);
          graph.replaceChildren();
          const center = svg("g");
          center.append(svg("circle", { cx: 450, cy: 260, r: 57, class: "ku-core" }));
          const centerText = svg("text", { x: 450, y: 255, "text-anchor": "middle", class: "ku-core-label" }); centerText.textContent = "AIRA";
          const centerSub = svg("text", { x: 450, y: 276, "text-anchor": "middle", class: "ku-core-sub" }); centerSub.textContent = "KNOWLEDGE";
          center.append(centerText, centerSub); graph.appendChild(center);
          const points = shown.map((entry, i) => {
            const angle = (Math.PI * 2 * i / Math.max(1, shown.length)) - Math.PI / 2;
            const ring = 145 + (i % 3) * 42;
            return { entry, x: 450 + Math.cos(angle) * ring, y: 260 + Math.sin(angle) * ring };
          });
          const edges = svg("g", { class: "ku-edges" });
          for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
            const a = points[i], b = points[j], common = a.entry.tokens.filter(t => b.entry.tokens.includes(t));
            if (common.length >= 2 || (common.length === 1 && common[0].length >= 7)) edges.appendChild(svg("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "ku-edge", opacity: Math.min(.7, .18 + common.length * .1) }));
          }
          points.forEach(p => edges.appendChild(svg("line", { x1: 450, y1: 260, x2: p.x, y2: p.y, class: "ku-spoke" })));
          graph.appendChild(edges);
          points.forEach((p, i) => {
            const g = svg("g", { class: "ku-node " + (p.entry.type === "memory" ? "is-memory" : "is-item"), tabindex: "0", role: "button", "aria-label": p.entry.title });
            g.appendChild(svg("circle", { cx: p.x, cy: p.y, r: 23 }));
            const label = svg("text", { x: p.x, y: p.y + 39, "text-anchor": "middle" }); label.textContent = p.entry.title.length > 19 ? p.entry.title.slice(0, 17) + "…" : p.entry.title;
            g.appendChild(label);
            const open = () => inspect(p.entry);
            g.addEventListener("click", open); g.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
            graph.appendChild(g);
          });
          list.replaceChildren();
          if (!shown.length) list.appendChild(empty(q ? "No matching knowledge found." : "Your Library and Memory are empty."));
          shown.forEach(entry => {
            const b = button("", "ku-list-item");
            b.append(el("span", "ku-list-icon", entry.type === "memory" ? "✧" : "▤"), el("span", "ku-list-copy"));
            b.querySelector(".ku-list-copy").append(el("b", "", entry.title), el("small", "", entry.type === "memory" ? "Memory" : entry.kind));
            b.addEventListener("click", () => inspect(entry)); list.appendChild(b);
          });
          stats.replaceChildren();
          [[entries.length, "SAVED ITEMS"], [entries.filter(e=>e.type==="memory").length, "MEMORIES"], [shown.length, "VISIBLE NODES"]].forEach(([n,label]) => {
            const box = el("div", "ku-stat"); box.append(el("b", "", String(n)), el("small", "", label)); stats.appendChild(box);
          });
          if (shown.length < entries.length) say(state, "Showing up to 48 matching nodes. Use search to narrow the map.");
          else say(state, entries.length ? "Map built from your saved content. Connections are keyword overlaps." : "Add notes or save research and writing to start building your map.");
          exportBtn.disabled = !entries.length;
        }
        async function load() {
          refresh.disabled = true; say(state, "Loading your saved knowledge...");
          const [itemsRes, memoryRes] = await Promise.all([call("/api/items?kind=&q="), call("/api/memories")]);
          if (!itemsRes.ok && !memoryRes.ok) { say(state, "Could not load your saved knowledge. Please try again.", true); refresh.disabled = false; return; }
          const items = itemsRes.ok && Array.isArray(itemsRes.data.items) ? itemsRes.data.items : [];
          const memories = memoryRes.ok && Array.isArray(memoryRes.data.memories) ? memoryRes.data.memories : [];
          entries = items.map(x => makeEntry(x, "item")).concat(memories.map(x => makeEntry(x, "memory")));
          draw(); refresh.disabled = false;
        }
        query.addEventListener("input", draw);
        refresh.addEventListener("click", load);
        exportBtn.addEventListener("click", () => download("aira-knowledge-map.json", JSON.stringify({ exportedAt: new Date().toISOString(), note: "Connections are inferred from shared keywords.", entries: entries.map(e => ({ id:e.id, type:e.type, title:e.title, kind:e.kind, body:e.body })) }, null, 2), "application/json"));
        await load();
      }
    };
  }
})();