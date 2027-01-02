(() => {
  "use strict";

  const V = window.AiraViews = window.AiraViews || {};
  const LAST_REFRESH_KEY = "aira_offline_cache_refreshed_v1";
  const EXPECTED_ASSETS = 210;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const formatBytes = value => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return "Not available";
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / (1024 * 1024)).toFixed(1) + " MB";
  };
  const lastRefresh = () => {
    try {
      const value = Number(localStorage.getItem(LAST_REFRESH_KEY));
      return value > 0 ? new Date(value).toLocaleString() : "Not refreshed on this device yet";
    } catch (_) { return "Not available"; }
  };
  function requestWorker(type) {
    return new Promise(async (resolve, reject) => {
      if (!("serviceWorker" in navigator)) {
        reject(new Error("This browser does not support service workers."));
        return;
      }
      try {
        // A registered worker is not guaranteed in an offline-disabled or
        // protected preview. Bound the readiness wait so controls recover.
        const service = navigator.serviceWorker;
        let waitTimer;
        const registration = await Promise.race([
          service.ready,
          new Promise((_, rejectReady) => {
            waitTimer = window.setTimeout(() => rejectReady(new Error("AIRA's offline worker is unavailable. Reload or use a supported browser.")), 8000);
          })
        ]).finally(() => window.clearTimeout(waitTimer));
        const worker = service.controller || registration.active;
        if (!worker) throw new Error("AIRA's offline worker is not active yet. Reload the page once.");
        const channel = new MessageChannel();
        const timeout = window.setTimeout(() => {
          channel.port1.close();
          reject(new Error("AIRA did not receive a response from the offline worker."));
        }, 15000);
        channel.port1.onmessage = event => {
          window.clearTimeout(timeout);
          channel.port1.close();
          const data = event.data || {};
          if (data.error) reject(new Error(data.error));
          else resolve(data);
        };
        worker.postMessage({ type }, [channel.port2]);
      } catch (error) {
        reject(error);
      }
    });
  }

  V.offline = {
    mount() {},
    async show(root) {
      root.replaceChildren();
      root.className = "view page-wrap aira-offline-view";

      const heading = el("div", "page-head");
      heading.append(el("h2", "", "AIRA Offline Workspace"));
      heading.append(el("p", "muted", "Keep the AIRA workspace shell and local tools available when your internet connection drops."));
      root.appendChild(heading);

      const overview = el("section", "off-overview");
      const onlineCard = el("article", "off-card off-connection-card");
      onlineCard.append(el("span", "off-eyebrow", "CONNECTION"));
      const connectionValue = el("strong", "off-value", navigator.onLine ? "Online" : "Offline");
      const connectionDetail = el("p", "muted", navigator.onLine ? "Internet connection is available." : "You are offline. Local tools can still work.");
      onlineCard.append(connectionValue, connectionDetail);

      const cacheCard = el("article", "off-card");
      cacheCard.append(el("span", "off-eyebrow", "OFFLINE PACKAGE"));
      const cacheValue = el("strong", "off-value", "Checking…");
      const cacheDetail = el("p", "muted", "Checking this browser's saved AIRA files.");
      cacheCard.append(cacheValue, cacheDetail);

      const storageCard = el("article", "off-card");
      storageCard.append(el("span", "off-eyebrow", "BROWSER STORAGE"));
      const storageValue = el("strong", "off-value", "Checking…");
      const storageDetail = el("p", "muted", "Storage estimate for this website on this device.");
      storageCard.append(storageValue, storageDetail);
      overview.append(onlineCard, cacheCard, storageCard);
      root.appendChild(overview);

      const actions = el("div", "off-actions");
      const refresh = el("button", "primary off-refresh", "↻ Update offline files");
      refresh.type = "button";
      const refreshMeta = el("span", "off-refresh-status", "Last update: " + lastRefresh());
      actions.append(refresh, refreshMeta);
      root.appendChild(actions);

      const capabilities = el("section", "off-capabilities");
      const works = el("article", "off-capability");
      works.append(el("h3", "", "Available offline"));
      const worksList = el("ul", "");
      [
        "Open the cached AIRA workspace and move between local modules.",
        "Code Lab: edit projects, run HTML/CSS/JavaScript previews, and save drafts on this device.",
        "Data Studio: import, inspect, clean and export local CSV, TSV and JSON datasets.",
        "Use browser-local tools and data already saved on this device."
      ].forEach(value => worksList.appendChild(el("li", "", value)));
      works.appendChild(worksList);

      const needs = el("article", "off-capability");
      needs.append(el("h3", "", "Needs an internet connection"));
      const needsList = el("ul", "");
      [
        "AI chat, web research, image generation and cloud AI actions.",
        "Login, account changes, cloud-saved chats and shared team features.",
        "Loading new files, external compiler services and online websites."
      ].forEach(value => needsList.appendChild(el("li", "", value)));
      needs.appendChild(needsList);
      capabilities.append(works, needs);
      root.appendChild(capabilities);

      const note = el("p", "off-note", "Offline availability starts after the new offline package has been cached while online. Browser storage can be cleared by your browser settings. Your local datasets and drafts are not uploaded by this offline feature.");
      root.appendChild(note);

      async function refreshStatus() {
        connectionValue.textContent = navigator.onLine ? "Online" : "Offline";
        connectionDetail.textContent = navigator.onLine ? "Internet connection is available." : "No connection detected. Only local features are available.";
        refresh.disabled = !navigator.onLine;
        try {
          const data = await requestWorker("GET_STATUS");
          const count = Number(data.cachedAssets) || 0;
          const expected = Number(data.expectedAssets) || EXPECTED_ASSETS;
          cacheValue.textContent = count + " / " + expected + " files";
          cacheDetail.textContent = data.version ? "Offline worker " + data.version + " · " + (count >= expected ? "Package ready" : "Some files may still need caching") : "The offline worker is active.";
        } catch (error) {
          cacheValue.textContent = "Not active";
          cacheDetail.textContent = error.message || "Open AIRA online once to activate offline support.";
        }
        try {
          if (navigator.storage && navigator.storage.estimate) {
            const estimate = await navigator.storage.estimate();
            storageValue.textContent = formatBytes(estimate.usage);
            storageDetail.textContent = estimate.quota ? formatBytes(estimate.quota) + " estimated browser origin quota." : "Browser-reported storage usage for this website.";
          } else {
            storageValue.textContent = "Unavailable";
            storageDetail.textContent = "This browser does not expose a storage estimate.";
          }
        } catch (_) {
          storageValue.textContent = "Unavailable";
          storageDetail.textContent = "The browser did not provide a storage estimate.";
        }
      }

      refresh.addEventListener("click", async () => {
        refresh.disabled = true;
        refresh.textContent = "Updating…";
        cacheValue.textContent = "Updating…";
        try {
          const result = await requestWorker("REFRESH_CACHE");
          cacheValue.textContent = (Number(result.cachedAssets) || 0) + " / " + (Number(result.expectedAssets) || EXPECTED_ASSETS) + " files";
          cacheDetail.textContent = result.failedAssets ? result.failedAssets + " files could not be cached. Keep AIRA online and retry." : "All offline workspace files have been refreshed.";
          refreshMeta.textContent = "Last update: " + new Date().toLocaleString();
          try { localStorage.setItem(LAST_REFRESH_KEY, String(Date.now())); } catch (_) {}
          if (result.failedAssets) refreshMeta.textContent += " · " + result.failedAssets + " errors";
        } catch (error) {
          cacheDetail.textContent = error.message || "Could not update offline files.";
        } finally {
          refresh.disabled = !navigator.onLine;
          refresh.textContent = "↻ Update offline files";
          await refreshStatusAndStorage();
        }
      });

      const refreshStatusAndStorage = async () => {
        await refreshStatus();
        refreshMeta.textContent = "Last update: " + lastRefresh();
      };
      if (window.__airaOfflineConnectionHandler) {
        window.removeEventListener("online", window.__airaOfflineConnectionHandler);
        window.removeEventListener("offline", window.__airaOfflineConnectionHandler);
      }
      window.__airaOfflineConnectionHandler = () => { refreshStatus(); };
      window.addEventListener("online", window.__airaOfflineConnectionHandler);
      window.addEventListener("offline", window.__airaOfflineConnectionHandler);
      await refreshStatus();
    }
  };
})();