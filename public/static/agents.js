// AIRA Agent Hub: specialist workflows that reuse the existing authenticated, rate-limited chat pipeline.
(() => {
  "use strict";
  const K = window.AiraKit, V = window.AiraViews;
  const { el, pageHead, toast } = K;
  const AGENTS = [
    {id:"research",name:"Research Agent",tag:"DISCOVER",icon:"⌕",mode:"aira",search:true,desc:"Explore a topic, compare ideas and organize findings with web sources.",placeholder:"What topic should I research?"},
    {id:"study",name:"Study Agent",tag:"LEARN",icon:"✧",mode:"study",desc:"Understand concepts step by step, make revision notes and practice questions.",placeholder:"Which subject or concept should we study?"},
    {id:"coding",name:"Coding Agent",tag:"BUILD",icon:"⌘",mode:"coder",desc:"Explain code, debug errors and guide you through building projects.",placeholder:"Paste your code or describe what you want to build."},
    {id:"writing",name:"Writing Agent",tag:"CREATE",icon:"✎",mode:"aira",desc:"Draft, rewrite and polish emails, reports, captions and other writing.",placeholder:"What would you like to write or improve?"},
    {id:"planning",name:"Planning Agent",tag:"ORGANISE",icon:"◷",mode:"study",desc:"Break a goal into practical steps, milestones and a realistic schedule.",placeholder:"What goal or project should we plan?"},
    {id:"custom",name:"Custom Agent",tag:"YOUR WORKFLOW",icon:"＋",mode:"aira",desc:"Give AIRA your own role and instructions for a focused task.",placeholder:"Describe the role, instructions and task for your custom agent."}
  ];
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
        top.append(el("span","ah-agent-icon",agent.icon),el("span","ah-agent-tag",agent.tag));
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
})();