(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const topic = $("missionTopic"), launch = $("missionLaunch"), status = $("missionStatus");
  if (!topic || !launch || !status) return;

  launch.addEventListener("click", () => {
    const subject = topic.value.trim();
    if (!subject) {
      status.textContent = "Pehle topic enter karo — for example, Engineering Maths: Taylor series.";
      topic.focus();
      return;
    }
    const time = $("missionTime").value;
    const level = $("missionLevel").value;
    const goal = $("missionGoal").value;
    const prompt = [
      "Act as my personal AI study coach. Create a practical study mission for this topic: " + subject + ".",
      "Available time: " + time + ". Current level: " + level + ". My target: " + goal + ".",
      "First give a realistic time breakdown. Then teach in small steps using simple language and relatable examples.",
      "Include key concepts, worked examples, common mistakes, a short practice set with answers hidden until I attempt them, and a final quick revision checklist.",
      "Do not assume I already know prerequisites. If the time is too short, prioritize the most important concepts and say what should be continued later.",
      "Use the same language style as my message. Keep the first response organized and start with Step 1; do not overwhelm me."
    ].join("\n");
    const input = document.getElementById("input");
    const form = document.getElementById("form");
    const mode = document.getElementById("mode");
    if (!input || !form) {
      status.textContent = "Chat interface is not available right now. Open Talk to AIRA and try again.";
      return;
    }
    if (mode && Array.from(mode.options).some((option) => option.value === "study")) mode.value = "study";
    input.value = prompt;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    status.textContent = "Your mission is ready. Opening AIRA Study Helper…";
    launch.disabled = true;
    const send = () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      status.textContent = "Mission sent to AIRA. Continue in your chat.";
      launch.disabled = false;
    };
    if (location.hash !== "#/chat") {
      location.hash = "#/chat";
      window.setTimeout(send, 450);
    } else {
      send();
    }
  });
})();
