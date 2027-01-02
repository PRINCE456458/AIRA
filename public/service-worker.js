"use strict";

const CACHE = "aira-shell-v77-paste-txt";
const CORE_URLS = [
  "/static/ocean/ocean.css",
  "/static/ocean/ocean.js",
  "/static/aira-ecosystem.css?v=1",
  "/static/aira-ecosystem.js?v=1",
  "/static/ocean/mona.woff2",
  "/static/ocean/rider.glb",
  "/static/ocean/craft.glb",
  "/static/aira-valley-poster.webp",
  "/static/fonts/cinematic/instrument-serif.woff2",
  "/static/fonts/cinematic/instrument-serif-italic.woff2",
  "/static/fonts/cinematic/inter-400.woff2",
  "/static/fonts/cinematic/inter-500.woff2",
  "/static/fonts/cinematic/inter-600.woff2",
  "/static/plugin-brands/canva.svg",
  "/static/plugin-brands/slack.svg",
  "/static/plugin-brands/teams.svg",
  "/static/plugin-brands/outlook.svg",
  "/static/aira-motion-lab.css?v=3",
  "/static/aira-motion-lab.js?v=3",
  "/static/aira-bowl.css?v=1",
  "/static/aira-bowl.js?v=1",
  "/static/fonts/aira-inter-tight.woff2",
  "/static/home-phone.css?v=1",
  "/static/landing-page.js?v=pages-3",
  "/static/atlas.css?v=motion-20261227-2",
  "/static/atlas.js?v=motion-20261227-2",
  "/",
  "/chat",
  "/static/landing3d.css?v=aira-jarvis-public-site-20261220",
  "/static/landing3d-cream.css?v=aira-public-motion-20261224-1",
  "/static/landing3d.js?v=aira-jarvis-public-site-20261220",
  "/static/landing-page.js?v=aira-cream-pwa-refresh-20261224-1",
  "/static/logo.svg",
  "/static/aira-motion-engine.js?v=aira-motion-engine-20261224-2",
  "/static/aira-liquid-glass-cursor.css?v=aira-liquid-glass-20261224-2",
  "/static/aira-liquid-glass-cursor.js?v=aira-liquid-glass-20261224-2",
  "/static/landing3d-antigravity.css?v=aira-antigravity-20261224-1",
  "/static/aira-antigravity-motion.js?v=aira-antigravity-motion-20261224-1",
  "/static/aira-live-worklet.js?v=1",
  "/static/aira-cinematic-theme.css?v=5",
  "/static/aira-cosmic-theme.css?v=2",
  "/static/chat-clean.css?v=text-chat-reliability-1",
  "/static/chat-v3-context.css?v=1",
  "/static/chat-v3-edits.css?v=1",
  "/static/chat-v3-evidence.css?v=1",
  "/static/chat-v3-compare.css?v=1",
  "/static/chat-v3-library.css?v=1",
  "/static/chat-v3-integration.css?v=1",
  "/static/aira-large-context.css?v=1",
  "/static/conversation.css?v=2",
  "/static/aira-avatar-3d.css?v=cyan1",
  "/static/dot-agents.css?v=agent-catalog-20261231",
  "/static/rail.css?v=workspace-hub-20261231",
  "/static/ember.css?v=devices2",
  "/static/site.webmanifest",
  "/static/ember.svg",
  "/static/apple-touch-icon.png",
  "/static/chat-kit.css?v=1",
  "/static/live-project.css?v=1",
  "/static/style.css?v=aira-chat-auto-tools-20261221-1",
  "/static/standalone-tools.css?v=workspace-hub-20261231",
  "/static/knowledge-universe.css?v=aira-knowledge-universe-20261208",
  "/static/desktop-install.css?v=aira-desktop-app-20261208",
  "/static/offline-workspace.css?v=aira-offline-workspace-20261213",
  "/static/backup-center.css?v=aira-backup-center-20261213",
  "/static/cloud-sync.css?v=aira-cloud-sync-20261213-2",
  "/static/calendar.css?v=aira-calendar-20261213",
  "/static/opportunity-tracker.css?v=aira-opportunity-tracker-20261213",
  "/static/team-workspace.css?v=aira-team-workspace-20261208-2",
  "/static/simulab.css?v=aira-simulab-20261208",
  "/static/digital-twin.css?v=aira-digital-twin-20261209",
  "/static/sentinel.css?v=aira-sentinel-20261209",
  "/static/code-lab.css?v=aira-code-lab-multiruntime-20261213",
  "/static/data-studio.css?v=aira-data-studio-20261213",
  "/static/chat-first.css?v=aira-layout-recovery-20261210-1",
  "/static/mobile-experience.css?v=aira-mobile-experience-20261224-2",
  "/static/jarvis-workspace.css?v=aira-interactive-simulation-20261220-3&layering=20261221-1",
  "/static/jarvis-gestures.css?v=aira-hand-control-20261224-2",
  "/static/aira-cream-theme.css?v=aira-atelier-20261225-1",
  "/static/chat-composer-tools.css?v=1",
  "/static/aira-local-skills.css?v=1",
  "/static/my-day.css?v=1",
  "/static/aira-antigravity-redesign.css?v=aira-atelier-20261225-1",
  "/static/aira-knot.css?v=1",
  "/static/aira-knot.js?v=ember",
  "/static/chat-studio.css?v=2",
  "/static/avatar-devices.css?v=1",
  "/static/type.css",
  "/static/personal.css?v=quiz3",
  "/static/image-studio.css?v=cookbook-media-73",
  "/static/study-roadmap.css?v=workspace-hub-20261231",
  "/static/shopping-research.css?v=workspace-hub-20261231",
  "/static/files-insights.css?v=workspace-hub-20261231",
  "/static/workspace-unified.css?v=workspace-hub-20261231",
  "/static/aira-theme.js?v=cinematic-1",
  "/static/route-entry.js?v=aira-activity-route-fix-20261220",
  "/static/mobile-viewport.js?v=aira-mobile-viewport-20261214-1",
  "/static/project-examples.js?v=1",
  "/static/live-project.js?v=2",
  "/static/dot-diagram.js",
  "/static/brain-context.js?v=2",
  "/static/day-intent.js?v=1",
  "/static/my-day.js?v=1",
  "/static/purify.min.js?v=3.5.2",
  "/static/auth-return.js?v=1",
  "/static/shield.js?v=return2",
  "/static/chat-stream.js?v=1",
  "/static/chat-v3-runs.js?v=1",
  "/static/aira-local-skills.js?v=cookbook-catalog-76",
  "/static/app.js?v=paste-txt-77",
  "/static/model-picker.js?v=2",
  "/static/chat-kit.js?v=large-context-1",
  "/static/tool-intelligence.js?v=clean-task1",
  "/static/chat-avatar.js?v=20261205-1",
  "/static/kit.js?v=session-scan1",
  "/static/views1.js?v=cookbook-media-73",
  "/static/study-quiz.js?v=quiz2",
  "/static/personal.js?v=quiz2",
  "/static/views2.js?v=workspace-hub-20261231",
  "/static/calendar.js?v=aira-calendar-20261213-3",
  "/static/opportunity-tracker.js?v=session-scan1",
  "/static/knowledge-universe.js?v=aira-knowledge-universe-20261208",
  "/static/desktop-install.js?v=workspace-polish-1",
  "/static/offline-workspace.js?v=ecosystem-20270102",
  "/static/backup-center.js?v=aira-backup-center-20261213-2",
  "/static/cloud-sync.js?v=code-scope-71",
  "/static/team-workspace.js?v=aira-team-workspace-20261208-2",
  "/static/simulab.js?v=aira-simulab-20261208",
  "/static/digital-twin.js?v=aira-digital-twin-20261209",
  "/static/sentinel.js?v=aira-sentinel-20261209",
  "/static/code-lab.js?v=language-switch-75",
  "/static/data-studio.js?v=aira-data-studio-20261213",
  "/static/agents.js?v=automation-1",
  "/static/agent-project-catalog.js?v=1",
  "/static/dot-agents.js?v=automation-1",
  "/static/lifesolver.js?v=20261203-tools",
  "/static/builder.js?v=aira-app-factory-save-20261208",
  "/static/repair-lab.js?v=20261205-1",
  "/static/autoheal.js?v=20261205-autoheal-1",
  "/static/avatar-devices.js?v=2",
  "/static/aira-avatar-3d.js?v=cyan-speech-20261227-2",
  "/static/hologram.js?v=cyan1",
  "/static/jarvis-gestures.js?v=aira-hand-control-20261224-2",
  "/static/guardian.js",
  "/static/dot-call.css?v=orbit-2",
  "/static/aira-automation.css?v=1",
  "/static/dot-memory.js",
  "/static/dot-listen.js?v=1",
  "/static/aira-automation.js?v=1",
  "/static/aira-brand-icons.js?v=1",
  "/static/aira-live-call.js?v=cookbook-voice-73",
  "/static/aira-voice-orbit.js?v=2",
  "/static/dot-call.js?v=orbit-2",
  "/static/assistant-views.js?v=local-skills-1",
  "/static/more-registry.js?v=workspace-hub-20261231",
  "/static/explore-catalog.js?v=workspace-hub-20261231",
  "/static/study-roadmap.js?v=workspace-hub-20261231",
  "/static/shopping-research.js?v=workspace-hub-20261231",
  "/static/shopping-profile.js?v=workspace-hub-20261231",
  "/static/files-insights.js?v=workspace-hub-20261231",
  "/static/more-pages.js?v=workspace-hub-20261231",
  "/static/dashboard.js?v=workspace-polish-1",
  "/static/jarvis-workspace.js?v=aira-jarvis-workspace-20261220",
  "/static/workflow-engine.css?v=aira-autopilot-expansion-20261208",
  "/static/tool-intelligence.css?v=aira-intelligence-blue-20261225-1",
  "/static/aira-workspace-cream.css?v=aira-motion-20261224-1",
  "/static/aira-motion-experience.css?v=aira-motion-experience-20261224-3",
  "/static/chat-answer.css?v=1",
  "/static/aira-cosmic-motion.js?v=3",
  "/static/workflow-engine.js?v=dot1",
  "/static/command-center.js?v=clean1",
  "/static/workspace-os.js?v=20261203-1",
  "/static/focus-studio.js?v=aira-visual-polish-1",
  "/static/decision-lab.js?v=20261203-1",
  "/static/daily-brief.js?v=aira-visual-polish-1",
  "/static/habit-tracker.js?v=20261203-1",
  "/static/ai-mission.js?v=20261203-1",
  "/static/neural-arena.js?v=20261203-1",
  "/static/creator-room.js?v=20261203-1",
  "/static/prompt-forge.js?v=20261203-1",
  "/static/snippet-vault.js?v=20261203-1",
  "/static/learning-analytics.js?v=aira-visual-polish-2",
  "/static/flashcard-studio.js?v=20261203-1",
  "/static/interview-gym.js?v=20261203-1",
  "/static/future-simulator.js?v=aira-visual-polish-1",
  "/static/cyber-arena.js?v=aira-visual-polish-1",
  "/static/portfolio-forge.js?v=20261203-1",
  "/static/intelligence-core.js?v=20261203-1",
  "/static/aira-workbench.js?v=20261203-2",
  "/static/aira-creator-suite.js?v=aira-visual-polish-2",
  "/static/goal-orbit.js?v=aira-visual-polish-1",
  "/static/achievement-vault.js?v=aira-visual-polish-1",
  "/static/projects.js?v=rail1",
  "/static/vision.js",
  "/static/cosmic-motion.js",
  "/static/chat-composer-tools.js?v=text-chat-1",
  "/static/aira-skill-ui.js?v=cookbook-catalog-76",
  "/static/aira-large-context.js?v=2",
  "/static/chat-v3-context.js?v=1",
  "/static/chat-v3-edits.js?v=1",
  "/static/chat-v3-evidence.js?v=1",
  "/static/chat-v3-compare.js?v=2",
  "/static/chat-v3-library.js?v=2",
  "/static/chat-v3-localfiles.js?v=1",
  "/static/chat-v3-init.js?v=1",
  "/static/rail.js?v=workspace-hub-20261231",
  "/static/conversation.js?v=clean1",
  "/static/aira-workspace-polished.css?v=2",
  "/static/private-retrieval.css?v=1",
  "/static/private-retrieval.js?v=cookbook-retrieval-73",
];
const WORKSPACE_ROOTS = new Set([
  "chat","writing","write","image","research","pdf","docs","projects","life","agents",
  "builder","repair","voice","files","planner","study-planner","tasks","reminders",
  "expenses","library","memory","toolbox","vision","hologram","guardian","settings",
  "pro","help","backup","cloudsync","calendar","opportunities"
]);

async function cacheOne(cache, url) {
  try {
    const request = new Request(url, { cache: "reload", credentials: "same-origin" });
    const response = await fetch(request);
    if (!response.ok || response.type === "opaque") return false;
    await cache.put(request, response.clone());
    return true;
  } catch (_) {
    return false;
  }
}

async function refreshCore() {
  const cache = await caches.open(CACHE);
  const results = await Promise.all(CORE_URLS.map(url => cacheOne(cache, url)));
  // Vite emits fingerprinted bundles. Cache only same-origin generated
  // hero JS/CSS referenced by the cached landing page; source-only installs
  // continue using the original Motion Lab without additional requirements.
  const home = await cache.match("/");
  if (home) {
    const html = await home.text();
    const paths = [...new Set(html.match(/\/static\/cinematic\/assets\/[a-zA-Z0-9_.-]+\.(?:js|css)/g) || [])];
    await Promise.all(paths.map(url => cacheOne(cache, url)));
  }
  return {
    cachedAssets: results.filter(Boolean).length,
    expectedAssets: CORE_URLS.length,
    failedAssets: results.filter(value => !value).length,
    version: CACHE
  };
}

async function getStatus() {
  const cache = await caches.open(CACHE);
  let cachedAssets = 0;
  await Promise.all(CORE_URLS.map(async url => {
    if (await cache.match(url)) cachedAssets += 1;
  }));
  return { cachedAssets, expectedAssets: CORE_URLS.length, version: CACHE };
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    await refreshCore();
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith("aira-shell-") && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  const type = event.data && event.data.type;
  if (type !== "GET_STATUS" && type !== "REFRESH_CACHE") return;
  const port = event.ports && event.ports[0];
  event.waitUntil((async () => {
    try {
      const result = type === "REFRESH_CACHE" ? await refreshCore() : await getStatus();
      if (port) port.postMessage(result);
    } catch (error) {
      if (port) port.postMessage({ error: error && error.message ? error.message : "Offline cache request failed." });
    }
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("Range")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/ecosystem/")) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok && response.headers.get("content-type")?.includes("text/html")) {
          const cache = await caches.open(CACHE);
          await cache.put(request, response.clone());
        }
        return response;
      } catch (_) {
        const cache = await caches.open(CACHE);
        const exact = await cache.match(request, { ignoreSearch: true });
        if (exact) return exact;
        const firstPath = url.pathname.split("/").filter(Boolean)[0] || "";
        if (url.pathname === "/" || WORKSPACE_ROOTS.has(firstPath) || /^projects\/[a-f0-9]{16}$/.test(url.pathname.slice(1))) {
          const workspace = await cache.match("/chat");
          if (workspace) return workspace;
        }
        return new Response(
          "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>AIRA offline</title><body style=\"font:16px system-ui;background:#09080f;color:#f2effa;padding:10vh 8vw\"><h1>AIRA is offline</h1><p>This page is not saved on this device yet. Reconnect once and open the workspace to make it available offline.</p><a href=\"/chat\" style=\"color:#c3a6ff\">Open saved workspace</a></body></html>",
          { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      }
    })());
    return;
  }

  if (url.pathname.startsWith("/static/")) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      // Versioned assets must be matched by their full URL. Ignoring query strings can
      // return an older stylesheet or script after a deployment changes its ?v key.
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })());
  }
});
