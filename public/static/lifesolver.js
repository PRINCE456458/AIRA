(() => {
  "use strict";
  const K = window.AiraKit, V = window.AiraViews;
  const { el, card, field, textarea, select, button, status, say, spinner, copy } = K;

  const CATEGORIES = [
    ["scam", "Suspicious message or online scam"],
    ["college", "College, forms or admin problem"],
    ["tech", "Phone, laptop or app problem"],
    ["shopping", "Shopping, refund or delivery issue"],
    ["communication", "Difficult conversation or message"],
    ["daily", "Everyday planning or decision"],
    ["other", "Something else"],
  ];

  V.life = {
    mount() {},
    show(root) {
      root.replaceChildren();
      root.className = "view page-wrap life-page";
      const head = el("section", "life-hero");
      head.append(
        el("span", "life-eyebrow", "AIRA • REAL-WORLD HELP"),
        el("h2", "", "Let's solve something real."),
        el("p", "", "Explain what's happening. AIRA will help you understand the situation, choose practical next steps and draft a message when useful.")
      );
      const examples = el("div", "life-examples");
      ["A suspicious SMS says my parcel is stuck.", "My college form has an error.", "My laptop Wi-Fi keeps disconnecting.", "An online order arrived damaged."].forEach((s) => {
        const b = button(s, "life-example", () => { problem.value = s; problem.focus(); });
        examples.appendChild(b);
      });
      head.appendChild(examples);

      const form = card("Tell AIRA what happened", "Don't include passwords, OTPs, full card numbers, private IDs or other sensitive information.");
      const category = select(CATEGORIES);
      const problem = textarea(6, { maxlength: "3500", placeholder: "Describe the problem. What happened, what have you tried, and what outcome do you want?" });
      problem.maxLength = 3500;
      const msg = status();
      const go = button("Find a practical solution", "primary");
      const output = el("section", "life-result");
      output.hidden = true;
      const resultHead = el("div", "life-result-head");
      resultHead.append(el("h3", "", "Your action plan"));
      const copyBtn = button("Copy solution", "ghost small", () => copy(outputText.textContent, "Solution copied"));
      resultHead.appendChild(copyBtn);
      const outputText = el("div", "life-result-text");
      output.append(resultHead, outputText);

      let controller = null;
      go.addEventListener("click", async () => {
        const details = problem.value.trim();
        say(msg, "");
        output.hidden = true;
        if (details.length < 8) {
          say(msg, "Please describe the problem in a little more detail.", true);
          problem.focus();
          return;
        }
        if (controller) controller.abort();
        controller = new AbortController();
        go.disabled = true;
        go.textContent = "Thinking...";
        output.hidden = false;
        outputText.replaceChildren(spinner("AIRA is working through your situation..."));
        const prompt = [
          "You are AIRA's Real-Life Problem Solver. Help the user with the following everyday situation.",
          "Category: " + category.options[category.selectedIndex].text,
          "Problem: " + details,
          "Give a clear, practical response using: (1) what may be happening, (2) immediate safe next steps in order, (3) what to avoid, (4) a short ready-to-use message or checklist if helpful.",
          "Ask one focused follow-up question only if essential information is missing. Be honest about uncertainty. Never claim you verified facts or contacted anyone.",
          "For suspicious messages, warn the user not to click links, share OTPs/passwords, or transfer money; advise verifying through the organisation's official app/site/contact details entered independently.",
          "For legal, medical, financial or emergency matters, provide only general information, do not make decisions for the user, and recommend an appropriate trusted adult or qualified professional. Do not provide dangerous instructions.",
          "Keep the answer simple, respectful and actionable."
        ].join("\n\n");
        try {
          const res = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({ messages: [{ role: "user", content: prompt }], mode: "aira", search: false })
          });
          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data.error || "AIRA couldn't process this request. Please try again.");
          }
          const reader = res.body.getReader();
          const decoder = new TextDecoder("utf-8");
          let answer = "";
          outputText.replaceChildren();
          const textNode = document.createTextNode("");
          outputText.appendChild(textNode);
          for (;;) {
            const part = await reader.read();
            if (part.done) break;
            answer += decoder.decode(part.value, { stream: true });
            textNode.textContent = answer;
          }
          answer += decoder.decode();
          textNode.textContent = answer || "No answer was returned. Please try again.";
          if (answer.startsWith("⚠")) say(msg, answer.replace(/^⚠\s*/, ""), true);
        } catch (error) {
          if (error.name !== "AbortError") {
            outputText.textContent = "";
            say(msg, error.message || "Could not reach AIRA. Check your connection.", true);
          }
        } finally {
          controller = null;
          go.disabled = false;
          go.textContent = "Find a practical solution";
        }
      });
      const note = el("p", "life-safety-note", "AIRA can make mistakes. Check important details with official sources. For urgent danger, contact local emergency services or a trusted person.");
      form.append(field("Type of problem", category), field("What happened?", problem), go, msg);
      root.append(head, form, output, note);
    }
  };
})();
