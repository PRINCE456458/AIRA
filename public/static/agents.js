// AIRA Agent Hub: specialist workflows that reuse the existing authenticated, rate-limited chat pipeline.
(() => {
  "use strict";
  const K = window.AiraKit, V = window.AiraViews;
  const { el, pageHead, toast, needLogin, card, button, status, empty, call, say } = K;
  const AGENTS = [
    {id:"research",name:"Research Agent",tag:"DISCOVER",mode:"aira",search:true,desc:"Explore a topic, compare ideas and organize findings with web sources.",placeholder:"What topic should I research?"},
    {id:"study",name:"Study Agent",tag:"LEARN",mode:"study",desc:"Understand concepts step by step, make revision notes and practice questions.",placeholder:"Which subject or concept should we study?"},
    {id:"coding",name:"Coding Agent",tag:"BUILD",mode:"coder",desc:"Explain code, debug errors and guide you through building projects.",placeholder:"Paste your code or describe what you want to build."},
    {id:"writing",name:"Writing Agent",tag:"CREATE",mode:"aira",desc:"Draft, rewrite and polish emails, reports, captions and other writing.",placeholder:"What would you like to write or improve?"},
    {id:"planning",name:"Planning Agent",tag:"ORGANISE",mode:"study",desc:"Break a goal into practical steps, milestones and a realistic schedule.",placeholder:"What goal or project should we plan?"},
    {id:"custom",name:"Custom Agent",tag:"YOUR WORKFLOW",mode:"aira",desc:"Give AIRA your own role and instructions for a focused task.",placeholder:"Describe the role, instructions and task for your custom agent."}
  ];
  const ICON_PATHS = {
    research:"M11 19a8 8 0 1 1 5.66-2.34L21 21 M16.5 16.5 21 21",
    study:"M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21z M4 5.5V21 M8 7h8 M8 11h7",
    coding:"m8 8-4 4 4 4 M16 8l4 4-4 4 M14 5l-4 14",
    writing:"M12 20h9 M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z",
    planning:"M8 3v3 M16 3v3 M4 9h16 M5 5h14a1 1 0 0 1 1 1v13H4V6a1 1 0 0 1 1-1z M8 13h3 M8 16h6",
    custom:"M12 5v14 M5 12h14"
  };
  function agentIcon(id){
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");svg.setAttribute("focusable","false");
    const path=document.createElementNS("http://www.w3.org/2000/svg","path");
    path.setAttribute("d",ICON_PATHS[id]||ICON_PATHS.custom);svg.append(path);return svg;
  }
  const PREFIX = {
    research:"Act as AIRA's Research Agent. Research the user's request carefully. Separate verified facts from uncertainty, organize the answer with clear headings, compare viewpoints when useful, and include source links when web search results are available. Never invent sources.\n\nTask: ",
    study:"Act as AIRA's Study Agent. Teach the topic in simple, beginner-friendly steps. Use accurate examples, explain important terms, and finish with a short practice question.\n\nTask: ",
    coding:"Act as AIRA's Coding Agent. Help the user understand and build software step by step. Explain assumptions, provide runnable code when asked, point out likely errors, and prioritize safe changes that do not break existing functionality.\n\nTask: ",
    writing:"Act as AIRA's Writing Agent. Produce clear, polished writing in the requested format and tone. Preserve the user's intended meaning and do not invent personal facts.\n\nTask: ",
    planning:"Act as AIRA's Planning Agent. Turn the goal into a practical plan with ordered steps, milestones, dependencies and a simple way to track progress. Keep the plan realistic.\n\nGoal: ",
    custom:"Follow the user's custom agent instructions below, within normal safety and accuracy limits. Be clear about uncertainty and do not claim to perform actions you cannot perform.\n\nCustom instructions and task: "
  };
  V.agents = {
    mount() {},
    show(root) {
      root.replaceChildren();
      const page = el("div","ah-page");
      const hero = el("section","ah-hero");
      const copy = el("div");
      copy.append(el("span","ah-eyebrow","✦  AIRA SPECIALIST WORKSPACE"));
      const h = el("h2"); h.append("One workspace. ",el("em","", "many minds.")); copy.append(h);
      copy.append(el("p","","Choose a specialist agent to approach your task with the right workflow. Every run uses AIRA's existing chat service and can be continued in your chat history."));
      const core = el("div","ah-core"); core.setAttribute("aria-hidden","true");
      core.append(el("span","ah-orbit-dot")); core.append(el("div","ah-core-glow","a"));
      hero.append(copy,core); page.append(hero);
      const head=el("div","ah-section-head"), headCopy=el("div");
      headCopy.append(el("span","ah-eyebrow","THE AGENT COLLECTION"),el("h3","","Choose your agent"));
      head.append(headCopy,el("span","ah-section-note","6 SPECIALISTS · ONE AIRA BRAIN")); page.append(head);
      const grid=el("div","ah-grid");
      AGENTS.forEach(agent=>{
        const c=el("article","ah-agent"), top=el("div","ah-agent-top");
        const icon=el("span","ah-agent-icon"); icon.append(agentIcon(agent.id));
        top.append(icon,el("span","ah-agent-tag",agent.tag));
        c.append(top,el("h4","",agent.name),el("p","",agent.desc));
        const b=el("button","","Use agent ↗"); b.type="button";
        b.addEventListener("click",()=>{selector.value=agent.id;prompt.placeholder=agent.placeholder;prompt.focus();workspace.scrollIntoView({behavior:"smooth",block:"center"});});
        c.append(b); grid.append(c);
      });
      page.append(grid);
      const workspace=el("section","ah-workspace");
      workspace.append(el("h3","","Start a task"),el("p","","Choose an agent, describe what you need, and AIRA will continue in a dedicated chat."));
      const label=el("label","ah-prompt-label","Your task or instructions");
      const prompt=el("textarea","ah-prompt"); prompt.rows=5; prompt.maxLength=1800; prompt.placeholder=AGENTS[0].placeholder;
      label.htmlFor="ahTask"; prompt.id="ahTask"; workspace.append(label,prompt);
      const controls=el("div","ah-controls"), selector=el("select","ah-agent-select");
      selector.setAttribute("aria-label","Choose an AI agent");
      AGENTS.forEach(a=>{const o=el("option","",a.name);o.value=a.id;selector.append(o);});
      selector.addEventListener("change",()=>{const a=AGENTS.find(x=>x.id===selector.value);prompt.placeholder=a.placeholder;});
      const run=el("button","ah-run","Run agent →"); run.type="button";
      const hint=el("span","ah-hint","Uses your normal AIRA message allowance.");
      run.addEventListener("click",()=>{
        const task=prompt.value.trim(), agent=AGENTS.find(x=>x.id===selector.value);
        if(task.length<3){toast("Please describe your task first.",true);prompt.focus();return;}
        const app=window.AiraApp;
        if(!app||typeof app.runAgent!=="function"){toast("AIRA chat is still loading. Please try again.",true);return;}
        run.disabled=true;run.textContent="Starting agent…";
        app.runAgent(PREFIX[agent.id]+task,agent.mode,agent.search).finally(()=>{run.disabled=false;run.textContent="Run agent →";});
      });
      controls.append(selector,run,hint); workspace.append(controls);
      workspace.append(el("p","ah-footnote","Agent outputs are AI-generated and may need checking. Research search is used only when it is enabled for this AIRA deployment. Chats follow the same account and privacy rules as regular AIRA chats."));
      page.append(workspace); root.append(page);
    }
  };
  // ====================== AI Activity / Trace Explorer ======================
  V.activity = {
    mount() {},
    async show(root) {
      root.replaceChildren();
      pageHead(root, "AI Activity", "OpenJarvis-inspired trace explorer for your AIRA chat runs. Tracking is private, optional and stores technical metadata only.");
      if (!K.user()) return needLogin(root, "Log in to view AI Activity");

      const shell = el("section", "aira-activity");
      const privacy = card("Private activity tracking",
        "When enabled, AIRA stores the task route, provider/model, timings, fallback status and approximate output size. Prompts, answers, images and chat contents are never stored in this activity log.");
      const actions = el("div", "aira-activity-actions");
      const toggle = button("Loading tracking preference…", "primary");
      const refresh = button("Refresh", "ghost small");
      const clear = button("Clear activity", "danger small");
      const statusLine = status();
      actions.append(toggle, refresh, clear);
      privacy.append(actions, statusLine);

      const stats = el("div", "aira-activity-stats");
      const history = card("Recent chat traces", "Up to 50 recent chat requests are shown. AIRA retains at most 500 technical traces per account; summary metrics cover the last 30 days.");
      const list = el("div", "aira-activity-list");
      history.appendChild(list);
      shell.append(privacy, stats, history);
      root.appendChild(shell);

      let enabled = false;
      let loading = false;
      const statCard = (label, value) => {
        const item = el("article", "aira-activity-stat");
        item.append(el("span", "", label), el("b", "", String(value)));
        return item;
      };
      function renderStats(summary) {
        stats.replaceChildren();
        stats.append(
          statCard("Chat runs · 30 days", summary.total_runs || 0),
          statCard("Completed", (summary.completion_rate || 0) + "%"),
          statCard("Average response", summary.avg_duration_ms ? (summary.avg_duration_ms + " ms") : "—"),
          statCard("First token", summary.avg_first_token_ms == null ? "—" : (summary.avg_first_token_ms + " ms")),
          statCard("Provider fallbacks", summary.fallback_runs || 0)
        );
      }
      function renderTraces(traces) {
        list.replaceChildren();
        if (!traces.length) {
          list.appendChild(empty(enabled
            ? "No chat traces yet. Send a message in AIRA Chat, then refresh this page."
            : "Activity tracking is off. Enable it above to collect provider and performance traces."));
          return;
        }
        const routeNames = {
          coding: "Coding", reasoning: "Reasoning", writing: "Writing",
          general: "General", vision: "Vision"
        };
        traces.forEach(trace => {
          const row = el("article", "aira-activity-trace");
          const heading = el("div", "aira-activity-trace-heading");
          const title = el("div", "aira-activity-trace-title");
          title.append(
            el("b", "", (routeNames[trace.task_route] || "General") + " · " + (trace.mode || "AIRA")),
            el("small", "", K.when(trace.created) || "Recent request")
          );
          const outcome = el("span", "aira-activity-outcome " + (trace.outcome || "failed"),
            (trace.outcome || "unknown").replaceAll("_", " "));
          heading.append(title, outcome);
          const details = el("div", "aira-activity-trace-details");
          [
            ["Provider", trace.provider || "Unknown"],
            ["Model", trace.model || "Unknown"],
            ["Response", (trace.elapsed_ms || 0) + " ms"],
            ["First token", trace.first_token_ms == null ? "Not recorded" : (trace.first_token_ms + " ms")],
            ["Output", (trace.output_chars || 0).toLocaleString() + " characters"],
            ["Attempts", String(trace.attempts || 1)]
          ].forEach(([label, value]) => {
            const cell = el("span", "aira-activity-detail");
            cell.append(el("small", "", label), el("b", "", value));
            details.appendChild(cell);
          });
          const flags = el("p", "aira-activity-flags");
          const notes = [];
          if (trace.used_search) notes.push("Web search requested (" + (trace.search_results_count || 0) + " usable results)");
          if (trace.used_image) notes.push("Image input");
          if (trace.fallback_used) notes.push("Provider fallback used");
          flags.textContent = notes.length ? notes.join(" · ") : "No additional tools recorded";
          row.append(heading, details, flags);
          list.appendChild(row);
        });
      }
      async function load() {
        if (loading) return;
        loading = true;
        refresh.disabled = true;
        try {
          const result = await call("/api/ai/activity");
          if (!result.ok) {
            say(statusLine, result.data.error || "Could not load AI activity.", true);
            return;
          }
          enabled = result.data.enabled === true;
          toggle.textContent = enabled ? "Pause tracking" : "Enable activity tracking";
          toggle.classList.toggle("primary", !enabled);
          clear.disabled = !enabled || !(result.data.traces || []).length;
          say(statusLine, enabled
            ? "Tracking is enabled. Only technical metadata is saved; prompts and answers are excluded."
            : "Tracking is off. No new activity metadata will be stored until you enable it.");
          renderStats(result.data.summary || {});
          renderTraces(result.data.traces || []);
        } finally {
          loading = false;
          refresh.disabled = false;
        }
      }
      toggle.addEventListener("click", async () => {
        if (toggle.disabled) return;
        const nextEnabled = !enabled;
        toggle.disabled = true;
        toggle.textContent = "Saving…";
        try {
          const result = await call("/api/settings", "PUT", { ai_activity_enabled: nextEnabled });
          if (!result.ok) {
            say(statusLine, result.data.error || "Could not update the tracking preference.", true);
            toggle.textContent = enabled ? "Pause tracking" : "Enable activity tracking";
            return;
          }
          toast(nextEnabled ? "AI activity tracking enabled." : "AI activity tracking paused.");
          await load();
        } finally {
          toggle.disabled = false;
        }
      });
      refresh.addEventListener("click", load);
      clear.addEventListener("click", async () => {
        if (!enabled || !confirm("Delete all saved AI activity traces for this account?")) return;
        clear.disabled = true;
        const result = await call("/api/ai/activity", "DELETE");
        if (!result.ok) {
          say(statusLine, result.data.error || "Could not clear activity.", true);
        } else {
          toast("AI activity history cleared.");
          await load();
        }
      });
      await load();
    }
  };

})();