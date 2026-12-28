(() => {
  "use strict";

  const previousSections = {"#home":"/chat","#features":"/features","#how":"/how-it-works","#mobile":"/mobile","#pricing":"/pricing","#reviews":"/feedback","#faq":"/faq","#download":"/download"};
  const updateOldLink = () => {
    if (document.getElementById('hero') && previousSections[location.hash]) location.replace(previousSections[location.hash]);
  };
  updateOldLink();
  window.addEventListener("hashchange", updateOldLink);

  const installButton = document.getElementById("installAira");
  const installHelp = document.getElementById("installHelp");
  let installPrompt = null;

  if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/service-worker.js", { scope: "/", updateViaCache: "none" })
        .then(registration => registration.update())
        .catch(error => {
          console.warn("[AIRA] App install support is unavailable:", error);
        });
    }, { once: true });
  }

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    if (installButton) installButton.hidden = false;
    if (installHelp) installHelp.textContent = "Your browser can install AIRA on this device.";
  });

  if (installButton) {
    installButton.addEventListener("click", async () => {
      if (!installPrompt) return;
      installButton.disabled = true;
      try {
        installPrompt.prompt();
        const choice = await installPrompt.userChoice;
        if (installHelp) {
          installHelp.textContent = choice && choice.outcome === "accepted"
            ? "AIRA installation was accepted by your browser."
            : "Installation was not completed. You can still use AIRA in your browser.";
        }
      } catch (error) {
        if (installHelp) installHelp.textContent = "Your browser could not start installation. Open AIRA in your browser instead.";
      } finally {
        installPrompt = null;
        installButton.hidden = true;
        installButton.disabled = false;
      }
    });
  }

  window.addEventListener("appinstalled", () => {
    if (installHelp) installHelp.textContent = "AIRA has been installed on this device.";
    if (installButton) installButton.hidden = true;
    installPrompt = null;
  });

  const mobileMenu = document.querySelector(".mobile-nav");
  if (mobileMenu) {
    mobileMenu.querySelectorAll("a[href]").forEach(link => {
      link.addEventListener("click", () => { mobileMenu.open = false; });
    });
  }

  const faqItems = Array.from(document.querySelectorAll(".faq-list details"));
  faqItems.forEach(item => {
    item.addEventListener("toggle", () => {
      if (!item.open) return;
      faqItems.forEach(other => { if (other !== item) other.open = false; });
    });
  });
})();
// Warm the workspace document on intent, without sending chat data.
(() => {
  let requested = false;
  function warm(event) {
    if (requested || navigator.connection?.saveData || !event.target.closest?.('a[href="/chat"]')) return;
    const hint = document.createElement("link");
    hint.rel = "prefetch";
    hint.href = "/chat";
    document.head.appendChild(hint);
    requested = true;
  }
  for (const type of ["focusin","pointerover","pointerdown"]) document.addEventListener(type, warm);
})();

// Keep the original navigation intact outside the phone layout.
(() => {
  const phone = matchMedia("(max-width: 759px)");
  const nav = document.querySelector(".site-nav");
  const links = nav?.querySelector(".page-links");
  if (!links) return;
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "phone-menu";
  toggle.setAttribute("aria-controls", "phone-links");
  function show(open) {
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    links.hidden = !open;
  }
  function layout() {
    if (phone.matches) {
      links.id = "phone-links";
      links.before(toggle);
      show(false);
    } else {
      toggle.remove();
      links.removeAttribute("id");
      links.hidden = false;
    }
  }
  toggle.onclick = () => show(links.hidden);
  function dismiss(event) {
    if (!toggle.isConnected || links.hidden) return;
    if (event.key === "Escape") {
      show(false);
      toggle.focus();
    } else if (event.type !== "keydown" && !toggle.contains(event.target) &&
               (!links.contains(event.target) || event.type === "click" && event.target.closest("a"))) {
      show(false);
    }
  }
  for (const event of ["click","focusin","keydown"]) document.addEventListener(event, dismiss);
  phone.addEventListener("change", layout);
  layout();
})();
