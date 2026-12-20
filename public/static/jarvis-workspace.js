(() => {
  "use strict";

  const $ = selector => document.querySelector(selector);
  const state = () => window.AiraApp ? window.AiraApp.state : null;
  const profileButton = $("#sidebarProfile");
  const profileName = $("#sidebarProfileName");
  const profileMeta = $("#sidebarProfileMeta");
  const profilePicture = $("#sidebarProfilePicture");
  const profileInitial = $("#sidebarProfileInitial");
  const recentList = $("#sideRecentList");
  const recentEmpty = $("#sideRecentEmpty");
  const greeting = $("#chatGreeting");
  const greetingSub = $("#chatGreetingSub");

  function greetingPeriod() {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  }

  function renderGreeting(current) {
    if (!greeting) return;
    const name = current && current.profile && current.profile.signedIn
      ? String(current.profile.name || "").trim()
      : "";
    greeting.textContent = greetingPeriod() + (name ? ", " + name : "") + ".";
    if (greetingSub) {
      greetingSub.textContent = name
        ? "What would you like to work on today?"
        : "Your ideas, questions and projects start here.";
    }
  }

  function renderProfile(current) {
    if (!profileButton) return;
    const profile = current && current.profile ? current.profile : {};
    const signedIn = !!profile.signedIn;
    const name = signedIn ? (String(profile.name || "").trim() || "AIRA account") : "Guest";
    profileName.textContent = name;
    profileMeta.textContent = signedIn ? "Signed in" : "Guest workspace";
    const initial = (name.trim().charAt(0) || "A").toLocaleUpperCase();
    profileInitial.textContent = initial;
    const picture = typeof profile.picture === "string" && /^https:\/\//i.test(profile.picture)
      ? profile.picture
      : "";
    if (picture) {
      if (profilePicture.src !== picture) profilePicture.src = picture;
      profilePicture.hidden = false;
      profileInitial.hidden = true;
    } else {
      profilePicture.removeAttribute("src");
      profilePicture.hidden = true;
      profileInitial.hidden = false;
    }
    profileButton.setAttribute("aria-label", signedIn
      ? "Open account for " + name
      : "Sign in to AIRA");
  }

  function makeRecentButton(title, onClick, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "side-recent-item";
    button.title = title;
    button.setAttribute("aria-label", label || title);
    const marker = document.createElement("span");
    marker.className = "side-recent-marker";
    marker.setAttribute("aria-hidden", "true");
    marker.textContent = "◷";
    const text = document.createElement("span");
    text.className = "side-recent-title";
    text.textContent = title;
    button.append(marker, text);
    button.addEventListener("click", onClick);
    return button;
  }

  function renderRecents(current) {
    if (!recentList || !recentEmpty) return;
    recentList.replaceChildren();
    const saved = current && Array.isArray(current.savedChats) ? current.savedChats : [];
    const items = saved.slice(0, 8);
    if (items.length) {
      items.forEach(chat => {
        const title = String(chat && chat.title || "Untitled chat").trim().slice(0, 80) || "Untitled chat";
        const id = String(chat && chat.id || "");
        const button = makeRecentButton(title, async () => {
          if (!id || !window.AiraApp || typeof window.AiraApp.openSaved !== "function") return;
          await window.AiraApp.openSaved(id);
          location.hash = "#/chat";
        }, "Open recent chat: " + title);
        recentList.appendChild(button);
      });
      recentEmpty.hidden = true;
      return;
    }
    if (current && current.hasMessages) {
      recentList.appendChild(makeRecentButton("Continue current chat", () => {
        location.hash = "#/chat";
      }));
      recentEmpty.hidden = true;
      return;
    }
    recentEmpty.textContent = current && current.profile && current.profile.signedIn
      ? "Your conversations will appear here."
      : "Start a chat. Sign in to sync conversations across devices.";
    recentEmpty.hidden = false;
  }

  function render() {
    const current = state();
    if (!current) return;
    renderGreeting(current);
    renderProfile(current);
    renderRecents(current);
  }

  const searchButton = $("#sidebarSearch");
  if (searchButton) {
    searchButton.addEventListener("click", () => {
      const historyButton = $("#menuBtn");
      if (historyButton) historyButton.click();
      const searchInput = $("#chatSearch");
      if (searchInput && !searchInput.hidden) {
        window.setTimeout(() => searchInput.focus(), 0);
      }
    });
  }

  const profileTrigger = $("#sidebarProfile");
  if (profileTrigger) {
    profileTrigger.addEventListener("click", () => {
      const accountButton = $("#accountBtn");
      if (accountButton) accountButton.click();
    });
  }

  const refreshButton = $("#sidebarRefreshChats");
  if (refreshButton) {
    refreshButton.addEventListener("click", async () => {
      if (!window.AiraApp || typeof window.AiraApp.refreshChats !== "function") return;
      refreshButton.disabled = true;
      try {
        await window.AiraApp.refreshChats();
      } finally {
        refreshButton.disabled = false;
        render();
      }
    });
  }

  const newChatButton = $("#newChat");
  if (newChatButton) {
    newChatButton.addEventListener("click", () => {
      if (location.hash !== "#/chat") location.hash = "#/chat";
    });
  }

  document.addEventListener("aira:update", render);
  document.addEventListener("aira:route", event => {
    if (event.detail && event.detail.view === "chat") renderGreeting(state());
  });
  render();
})();