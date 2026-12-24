/* AIRA Motion Engine — viewport reveals and route transitions; no app state or network access. */
(() => {
  "use strict";
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduced.matches || !("IntersectionObserver" in window)) return;
  const root = document.documentElement;
  root.classList.add("aira-motion-ready");

  const targets = [
    "#view-home .cc-hero",
    "#view-home .cc-module",
    "#view-home .cc-suggestion",
    "#view-home .home-tool-card",
    "#view-home .home-personal-card",
    ".main > .view .section-heading",
    ".main > .view .section-card",
    ".main > .view .workspace-card",
    ".main > .view .tool-card",
    ".main > .view .agent-card",
    ".main > .view .ah-agent",
    ".main > .view .memory-panel",
    ".main > .view .life-card",
    ".main > .view .settings-card",
    ".main > .view .panel"
  ].join(",");

  const observed = new WeakSet();
  const revealObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("aira-in-view");
      revealObserver.unobserve(entry.target);
    });
  }, { threshold:0.08, rootMargin:"0px 0px -5% 0px" });

  function collect(scope) {
    if (!scope || scope.nodeType !== 1) return;
    const nodes = [];
    if (scope.matches && scope.matches(targets)) nodes.push(scope);
    if (scope.querySelectorAll) nodes.push(...scope.querySelectorAll(targets));
    let order = 0;
    nodes.forEach(node => {
      if (observed.has(node)) return;
      observed.add(node);
      node.classList.add("aira-reveal");
      node.style.setProperty("--aira-reveal-delay", Math.min(order++ % 5, 4) * 65 + "ms");
      revealObserver.observe(node);
    });
  }

  collect(document.body);
  const mutations = new MutationObserver(records => {
    records.forEach(record => record.addedNodes.forEach(node => {
      if (node.nodeType === 1) collect(node);
    }));
  });
  mutations.observe(document.body, { childList:true, subtree:true });

  let lastView = "";
  function animateView() {
    const hash = location.hash || "#/home";
    if (hash === lastView) return;
    const route = (hash.startsWith("#/") ? hash.slice(2) : hash.replace("#", "")).split(/[/?]/)[0] || "home";
    const view = document.getElementById("view-" + route)
      || document.querySelector(".main > .view.active");
    if (!view) return;
    lastView = hash;
    view.classList.remove("aira-view-enter");
    void view.offsetWidth;
    view.classList.add("aira-view-enter");
    collect(view);
  }
  window.addEventListener("hashchange", animateView, { passive:true });
  window.addEventListener("aira:route-change", animateView);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) { animateView(); collect(document.body); }
  });
  animateView();

  reduced.addEventListener?.("change", event => {
    if (!event.matches) return;
    revealObserver.disconnect();
    mutations.disconnect();
    root.classList.remove("aira-motion-ready");
    document.querySelectorAll(".aira-reveal").forEach(node => {
      node.classList.remove("aira-reveal");
      node.classList.add("aira-in-view");
    });
  });
})();
