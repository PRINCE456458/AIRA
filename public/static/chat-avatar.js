(() => {
  "use strict";
  const avatar = document.getElementById("chatAvatar");
  const status = document.getElementById("chatAvatarStatus");
  if (!avatar || !status) return;
  let busy = false;
  let typingTimer = 0;
  function setState(state) {
    avatar.dataset.state = state;
    const labels = { idle: "READY", typing: "LISTENING", talking: "RESPONDING" };
    const descriptions = { idle: "AIRA avatar is idle", typing: "AIRA is listening while you type", talking: "AIRA is responding" };
    status.textContent = labels[state] || labels.idle;
    avatar.setAttribute("aria-label", descriptions[state] || descriptions.idle);
  }
  document.addEventListener("aira:chat-busy", (event) => {
    busy = !!(event.detail && event.detail.busy);
    window.clearTimeout(typingTimer);
    setState(busy ? "talking" : "idle");
  });
  document.addEventListener("aira:chat-typing", (event) => {
    if (busy) return;
    const typing = !!(event.detail && event.detail.typing);
    window.clearTimeout(typingTimer);
    if (!typing) { setState("idle"); return; }
    setState("talking");
    typingTimer = window.setTimeout(() => { if (!busy) setState("idle"); }, 1400);
  });
  setState("idle");
})();
