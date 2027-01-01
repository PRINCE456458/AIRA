(() => {
  "use strict";
  let installEvent = null;
  let button = null;
  function setup() {
    const actions = document.querySelector(".topbar .actions");
    if (!actions || button) return;
    button = document.createElement("button");
    button.type = "button";
    button.className = "ghost desktop-install";
    button.textContent = "Install AIRA";
    button.hidden = true;
    button.setAttribute("aria-label", "Install AIRA as a desktop app");
    button.addEventListener("click", async () => {
      if (!installEvent) return;
      installEvent.prompt();
      const choice = await installEvent.userChoice.catch(() => ({outcome:"dismissed"}));
      installEvent = null;
      button.hidden = true;
      if (choice.outcome === "accepted") button.textContent = "AIRA installed";
    });
    actions.insertBefore(button, actions.firstChild);
    window.addEventListener("beforeinstallprompt", event => {
      event.preventDefault();
      installEvent = event;
      button.hidden = false;
    });
    window.addEventListener("appinstalled", () => {
      installEvent = null;
      button.hidden = true;
    });
    if (window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone) button.hidden = true;
    // Sandboxed editor/preview frames may expose the ServiceWorker getter but
    // throw SecurityError on access. Never let install support break the UI.
    try {
      if ("serviceWorker" in navigator && window.isSecureContext) {
        const worker = navigator.serviceWorker;
        worker.register("/service-worker.js", {scope:"/", updateViaCache:"none"})
          .then(registration => registration.update())
          .catch(error => console.warn("[AIRA] Desktop app support could not register:", error));
      }
    } catch (error) {
      console.warn("[AIRA] Desktop app support unavailable in this frame:", error);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup, {once:true});
  else setup();
})();