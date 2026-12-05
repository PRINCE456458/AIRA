(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const start = $("interviewStart"), status = $("interviewStatus");
  if (!start || !status) return;
  start.addEventListener("click", () => {
    const role = $("interviewRole").value.trim();
    if (!role) { status.textContent = "Pehle role ya target enter karo — for example, AI/ML student internship."; $("interviewRole").focus(); return; }
    const type = $("interviewType").value;
    const level = $("interviewLevel").value;
    const count = $("interviewCount").value;
    const context = $("interviewContext").value.trim();
    const prompt = [
      "Act as a supportive but realistic interview coach. Run a mock interview for this target: " + role + ".",
      "Interview type: " + type + ". Difficulty: " + level + ". Total questions: " + count + ".",
      context ? "Candidate context: " + context : "The candidate may be a beginner; do not assume experience that was not provided.",
      "Ask exactly ONE question per turn and wait for my answer before asking the next. Do not reveal a model answer before I attempt the question.",
      "After each answer, give concise feedback in this format: what was good, one specific improvement, and a stronger sample answer when useful. Be constructive, respectful and realistic.",
      "For technical questions, adapt to my demonstrated level and explain any important concept I missed. For personal questions, never invent experiences on my behalf.",
      "At the end, give an overall score out of 10 with a short breakdown, strengths, improvement priorities and 3 practical next steps.",
      "Start now with a brief welcome and Question 1 only. Match the language style I use; simple Hinglish is welcome."
    ].join("\n");
    const input = $("input"), form = $("form"), mode = $("mode");
    if (!input || !form) { status.textContent = "Chat interface is unavailable. Open Talk to AIRA and try again."; return; }
    if (mode && Array.from(mode.options).some(option => option.value === "aira")) mode.value = "aira";
    input.value = prompt;
    input.dispatchEvent(new Event("input", {bubbles:true}));
    status.textContent = "Mock interview prepared. Opening AIRA chat…";
    start.disabled = true;
    const send = () => {
      form.dispatchEvent(new Event("submit", {bubbles:true,cancelable:true}));
      status.textContent = "Interview started. Answer Question 1 in your AIRA chat.";
      start.disabled = false;
    };
    if (location.hash !== "#/chat") { location.hash = "#/chat"; window.setTimeout(send, 450); }
    else send();
  });
})();