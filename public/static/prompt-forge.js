(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const root = $("promptForge");
  if (!root) return;
  const task=$("forgeTask"), context=$("forgeContext"), depth=$("forgeDepth"), format=$("forgeFormat");
  const output=$("forgeOutput"), status=$("forgeStatus"), copy=$("forgeCopy"), send=$("forgeSend");
  const templates={
    general:{task:"Help me solve this problem or develop this idea clearly.",context:"",depth:"Balanced",format:"Clear sections and bullet points"},
    study:{task:"Teach me this topic from the fundamentals, then help me practise it.",context:"My current level, subject, syllabus or exam goal…",depth:"Detailed",format:"Examples followed by practice questions"},
    coding:{task:"Help me build or debug this software feature. Explain the solution and provide reliable code.",context:"Language, framework, existing files, error message and constraints…",depth:"Detailed",format:"Step-by-step numbered instructions"},
    research:{task:"Research this topic carefully. Separate established facts from uncertainty and explain the key findings.",context:"Scope, date range, questions to answer and sources to prioritize…",depth:"Detailed",format:"Clear sections and bullet points"},
    creative:{task:"Develop this creative concept into an original, engaging result.",context:"Audience, tone, platform, style and any must-include details…",depth:"Balanced",format:"A polished final draft"}
  };
  let current="general";
  const wordCount=(s)=>s.trim()?s.trim().split(/\s+/).length:0;
  function setTemplate(name){
    const t=templates[name]; if(!t)return; current=name;
    root.querySelectorAll("[data-forge-template]").forEach(b=>{const on=b.dataset.forgeTemplate===name;b.classList.toggle("is-active",on);b.setAttribute("aria-pressed",String(on));});
    task.value=t.task; context.value=t.context; depth.value=t.depth; format.value=t.format;
    output.value="";copy.disabled=true;send.disabled=true;
    $("forgeWordCount").textContent="0 WORDS";
    status.textContent="Template selected. Edit the details, then forge your prompt.";
  }
  function forge(){
    const idea=task.value.trim();
    if(!idea){status.textContent="Pehle apna task ya idea likho.";task.focus();return;}
    const extra=context.value.trim();
    const modeText={study:"study",coding:"coder",research:"research",creative:"builder",general:"AIRA"}[current];
    const lines=[
      "Act as a thoughtful, capable assistant working in "+modeText+" mode.",
      "YOUR TASK: "+idea,
      extra?"CONTEXT AND CONSTRAINTS: "+extra:"",
      "RESPONSE DEPTH: "+depth.value+".",
      "OUTPUT FORMAT: "+format.value+".",
      "WORKING RULES:",
      "- Understand the request before answering. If one essential detail is missing, ask one focused question.",
      "- Be accurate. Do not invent facts, sources, test results, or capabilities.",
      "- Break complex work into practical steps and explain important decisions in plain language.",
      "- Respect the supplied context and constraints. Preserve existing work when editing or improving something.",
      "- Make the response useful and specific; avoid filler and unnecessary repetition.",
      "Start with the most useful next step."
    ].filter(Boolean);
    output.value=lines.join("\n");
    $("forgeWordCount").textContent=wordCount(output.value)+" WORDS";
    copy.disabled=false;send.disabled=false;
    status.textContent="Prompt forged. Review it, copy it, or send it to AIRA.";
  }
  root.querySelectorAll("[data-forge-template]").forEach(b=>b.addEventListener("click",()=>setTemplate(b.dataset.forgeTemplate)));
  $("forgeGenerate").addEventListener("click",forge);
  copy.addEventListener("click",async()=>{
    if(!output.value)return;
    try{await navigator.clipboard.writeText(output.value);status.textContent="Prompt copied to clipboard.";}
    catch(_){output.focus();output.select();try{document.execCommand("copy");status.textContent="Prompt copied.";}catch(e){status.textContent="Select the prompt text and copy it manually.";}}
  });
  send.addEventListener("click",()=>{
    if(!output.value)return;
    const input=$("input"),form=$("form"),mode=$("mode");
    if(!input||!form){status.textContent="Chat is unavailable. Open Talk to AIRA and try again.";return;}
    const preferred={study:"study",coding:"coder",research:"aira",creative:"builder",general:"aira"}[current];
    if(mode&&Array.from(mode.options).some(o=>o.value===preferred))mode.value=preferred;
    input.value=output.value;
    input.dispatchEvent(new Event("input",{bubbles:true}));
    status.textContent="Opening chat and sending your prompt…";
    send.disabled=true;
    const submit=()=>{form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));status.textContent="Prompt sent to AIRA. Continue in your chat.";send.disabled=false;};
    if(location.hash!=="#/chat"){location.hash="#/chat";window.setTimeout(submit,500);}else submit();
  });
  setTemplate("general");
})();