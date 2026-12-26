(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const form = $("#form"), input = $("#input"), chat = $("#chat");
  const intel = $("#aira-intelligence");
  if (!form || !input || !chat || !intel) return;

  const HISTORY_KEY = "aira_workflow_history_v1";
  // Reuse any earlier inline panel instead of aborting initialization.
  // Move it to body so it cannot occupy space in the chat layout.
  let panel = $("#aira-workflow-engine");
  if (!panel) {
    panel = document.createElement("section");
    panel.id = "aira-workflow-engine";
    panel.className = "aira-workflow";
    panel.setAttribute("aria-label", "AIRA workflow engine");
    panel.innerHTML = '<div class="aw-head"><div><span class="aw-kicker">AIRA AUTOPILOT</span><h3>Plan · Execute · Verify</h3><p>Delegate a real multi-step goal. AIRA routes work across research, knowledge, software, business, study and media specialists. Review the plan before execution.</p></div><span class="aw-status" id="awStatus">IDLE</span></div>' +
      '<label class="aw-label" for="awMission">YOUR WORKFLOW GOAL</label><textarea id="awMission" rows="2" maxlength="1200" placeholder="Example: Research beginner AI project ideas, compare the best options and create a learning roadmap."></textarea>' +
      '<div class="aw-actions"><button type="button" id="awBuild">Build workflow</button><button type="button" id="awApprove" disabled>Approve plan</button></div>' +
      '<div id="awPlan" class="aw-plan" hidden><div class="aw-plan-head"><b>WORKFLOW STAGES</b><span id="awCount"></span></div><ol id="awStages"></ol>' +
      '<div class="aw-controls"><button type="button" id="awRun" disabled>Run next stage →</button><button type="button" id="awRunAll" disabled>Run all stages</button><button type="button" id="awPause" disabled>Pause</button><button type="button" id="awResume" hidden>Resume</button><button type="button" id="awRetry" hidden>Retry stage</button><button type="button" id="awCancel" disabled>Cancel workflow</button></div>' +
      '<p class="aw-note" id="awNote" role="status">Review the stages, then approve the workflow.</p></div>' +
      '<div class="aw-history"><b>RECENT WORKFLOWS</b><ol id="awHistory"></ol></div>';
  } else {
    panel.classList.add("aira-workflow");
    panel.setAttribute("aria-label", "AIRA workflow engine");
  }
  panel.hidden = true;
  panel.setAttribute("aria-hidden", "true");
  const launcher = document.createElement("button");
  launcher.type = "button";
  launcher.id = "awLauncher";
  launcher.className = "aw-launcher";
  launcher.textContent = "◈";
  launcher.setAttribute("aria-label", "Open AIRA Autopilot");
  launcher.setAttribute("aria-controls", "aira-workflow-engine");
  launcher.setAttribute("aria-expanded", "false");
  launcher.title = "AIRA Autopilot";
  document.body.append(launcher);
  document.body.append(panel);
  function setPanelOpen(open, restoreFocus = true) {
    panel.hidden = !open;
    panel.setAttribute("aria-hidden", String(!open));
    launcher.setAttribute("aria-expanded", String(open));
    launcher.setAttribute("aria-label", open ? "Close AIRA Autopilot" : "Open AIRA Autopilot");
    launcher.title = open ? "Close AIRA Autopilot" : "Open AIRA Autopilot";
    launcher.classList.toggle("is-open", open);
    if (open) {
      requestAnimationFrame(() => {
        const firstControl = panel.querySelector("textarea:not([disabled]), button:not([disabled]), input:not([disabled]), select:not([disabled])");
        if (firstControl) firstControl.focus({ preventScroll: true });
      });
    } else if (restoreFocus) {
      launcher.focus({ preventScroll: true });
    }
  }
  launcher.addEventListener("click", () => setPanelOpen(panel.hidden));
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !panel.hidden) {
      event.preventDefault();
      setPanelOpen(false);
    }
  });
  // Clicking the workspace outside the drawer closes it without blocking the click.
  document.addEventListener("pointerdown", event => {
    if (panel.hidden || panel.contains(event.target) || launcher.contains(event.target)) return;
    setPanelOpen(false, false);
  }, true);

  const $id = (id) => document.getElementById(id);
  const history = (() => { try { const v = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"); return Array.isArray(v) ? v.slice(-8) : []; } catch (_) { return []; } })();
  let workflow = null, running = false, paused = false, awaiting = false, autoRun = false, serverWorkflowId = null;

  const saveHistory = () => { try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(-8))); } catch (_) {} };
  function saveWorkflowSnapshot(statusOverride) {
    if (!workflow || !workflow.id) return;
    const snapshot = {
      id: workflow.id,
      title: workflow.title || workflow.goal || "Untitled workflow",
      goal: workflow.goal || "",
      status: statusOverride || workflow.status || "awaiting approval",
      approved: !!workflow.approved,
      stages: workflow.stages.map(stage => ({...stage}))
    };
    const index = history.findIndex(item => item.id === snapshot.id);
    if (index >= 0) history[index] = snapshot;
    else history.push(snapshot);
    while (history.length > 8) history.shift();
    saveHistory();
  }
  const clean = (s) => String(s || "").replace(/[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F]/g, "").trim().slice(0, 4000);
  function renderHistory() {
    const list = $id("awHistory"); list.replaceChildren();
    history.slice(-4).reverse().forEach(item => {
      const li = document.createElement("li");
      const title = document.createElement("button"); title.type = "button"; title.textContent = item.title; title.addEventListener("click", () => restoreWorkflow(item.id));
      const status = document.createElement("b"); status.textContent = item.status;
      const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "Delete";
      remove.setAttribute("aria-label", "Delete workflow " + item.title);
      remove.addEventListener("click", async (event) => {
        event.preventDefault(); event.stopPropagation();
        if (item.id && /^[a-f0-9]{16}$/.test(item.id)) {
          try {
            const response = await fetch("/api/workflows/" + item.id, {method:"DELETE",credentials:"same-origin"});
            if (!response.ok) { note("Could not delete this saved workflow. Sign in and try again."); return; }
          } catch (_) { note("Could not reach the server to delete this workflow."); return; }
        }
        const index = history.findIndex(x => x.id === item.id);
        if (index >= 0) history.splice(index, 1);
        if (serverWorkflowId === item.id) { serverWorkflowId = null; workflow = null; running = false; awaiting = false; autoRun = false; }
        saveHistory(); renderHistory();
        if (workflow) draw(); else { $id("awPlan").hidden = true; $id("awStatus").textContent = "IDLE"; }
        note("Workflow removed from history.");
      });
      li.append(title, status, remove); list.append(li);
    });
    if (!history.length) { const li = document.createElement("li"); li.textContent = "Completed and cancelled workflow summaries will appear here."; list.append(li); }
  }
  function routeTool(value) {
    const key = String(value || "").toLowerCase().replace(/[^a-z]/g, "");
    if (/research|search|evidence/.test(key)) return "research";
    if (/writing|studio|draft|document/.test(key)) return "writing";
    if (/knowledge|vault|savedfiles|documents/.test(key)) return "knowledge";
    if (/^dev$|developer|devfactory|debug|codebase|softwareengineering/.test(key)) return "dev";
    if (/business|operations|enterprise/.test(key)) return "business";
    if (/multimodal|media|imageaudio|video|audio/.test(key)) return "multimodal";
    if (/builder|build|app/.test(key)) return "builder";
    if (/study|learn|coach/.test(key)) return "study";
    return "chat";
  }
  function normalizeStages(source, goal) {
    if (!Array.isArray(source)) return [];
    return source.slice(0, 6).filter(x => x && typeof x === "object").map((x, i) => ({
      name: clean(x.name || ("Stage " + (i + 1))).slice(0, 80),
      tool: routeTool(x.tool),
      task: clean(x.task).slice(0, 900),
      status: ["pending", "running", "completed", "failed"].includes(x.status) ? x.status : "pending",
      output: clean(x.output || ""),
      depends_on: Array.isArray(x.depends_on)
        ? x.depends_on.filter(dep => Number.isInteger(dep) && dep >= 0 && dep < i).slice(0, 5)
        : (i ? [i - 1] : []),
      success_criteria: clean(x.success_criteria || "Return a usable result, state limitations and do not claim unperformed actions.").slice(0, 240)
    })).filter(x => x.name && x.task);
  }
  function makeStages(goal) {
    const t = goal.toLowerCase();
    const research = /research|latest|current|compare|options|sources|facts|ideas|review|analyse|analyze/.test(t);
    const writing = /write|draft|report|presentation|roadmap|plan|document|summary|proposal|create a post/.test(t);
    const build = /build|create|develop|website|app|prototype|code|project|implement/.test(t);
    const study = /learn|study|exam|revision|practice|course|teach|explain/.test(t);
    const knowledge = /knowledge|saved files|my documents|pdf|notes|library|vault/.test(t);
    const dev = /codebase|repository|debug|bug|software|programming|tests|refactor/.test(t);
    const business = /business|customer|inventory|sales|operations|workflow process/.test(t);
    const multimodal = /image|audio|video|transcript|podcast|media|visual content/.test(t);
    const stages = [];
    if (research) stages.push({name:"Research & evidence", tool:"research", task:"Find reliable information relevant to the goal. Separate verified facts from assumptions, compare sources and note uncertainty."});
    if (knowledge) stages.push({name:"Retrieve saved knowledge", tool:"knowledge", task:"Find relevant user-saved documents, notes and prior research. Use only matching retrieved sources and identify gaps."});
    if (dev) stages.push({name:"Software engineering", tool:"dev", task:"Produce a file-aware engineering plan, code or patch where supplied context allows, tests, security checks and rollback guidance. Do not claim execution."});
    if (business) stages.push({name:"Business operations analysis", tool:"business", task:"Map the process, identify bottlenecks, propose practical workflows and measurable success criteria. Label assumptions."});
    if (multimodal) stages.push({name:"Media workflow design", tool:"multimodal", task:"Design the image/audio/video/document processing workflow, required outputs and quality checks. Do not claim media generation."});
    if (build) stages.push({name:"Build specification", tool:"builder", task:"Turn the goal and previous findings into a clear solution and create a safe, self-contained prototype where appropriate. Do not claim deployment or file changes."});
    if (study) stages.push({name:"Learning breakdown", tool:"study", task:"Create a beginner-friendly learning module with concepts, a worked example, practice and self-check questions."});
    if (writing) stages.push({name:"Create the deliverable", tool:"writing", task:"Prepare the requested written deliverable using the goal and previous stage results. Make it ready to use."});
    if (!stages.length) stages.push({name:"Understand & solve", tool:"chat", task:"Break the goal into clear requirements and produce the requested solution, explaining assumptions."});
    stages.push({name:"Review & quality check", tool:"chat", task:"Review every previous result against the original goal. Identify gaps, correct inconsistencies and provide a concise final deliverable with next actions."});
    return normalizeStages(stages.slice(0, 5), goal);
  }
  function draw() {
    const list = $id("awStages"); list.replaceChildren();
    workflow.stages.forEach((stage, i) => {
      const li = document.createElement("li"); li.className = "aw-stage " + stage.status;
      const head = document.createElement("div"); head.className = "aw-stage-head";
      const name = document.createElement("b"); name.textContent = (i + 1) + ". " + stage.name;
      const status = document.createElement("span"); status.textContent = stage.status.toUpperCase();
      const tool = document.createElement("small"); tool.textContent = "AIRA " + String(stage.tool || "chat").toUpperCase() + (stage.depends_on && stage.depends_on.length ? " · depends on previous stage" : " · first stage");
      head.append(name, status); li.append(head, tool); if (stage.output) { const preview = document.createElement("p"); preview.className = "aw-stage-output"; preview.textContent = stage.output.slice(0, 420) + (stage.output.length > 420 ? "…" : ""); li.append(preview); } list.append(li);
    });
    $id("awCount").textContent = workflow.stages.filter(x => x.status === "completed").length + " / " + workflow.stages.length + " complete";
    $id("awPlan").hidden = false;
    $id("awApprove").disabled = workflow.approved;
    $id("awRun").disabled = !workflow.approved || running || paused || workflow.stages.every(x => x.status === "completed") || workflow.stages.some(x => x.status === "failed");
    $id("awRunAll").disabled = $id("awRun").disabled;
    $id("awPause").disabled = !running;
    $id("awResume").hidden = !paused;
    $id("awRetry").hidden = !workflow.stages.some(x => x.status === "failed") || running;
    $id("awCancel").disabled = workflow.status === "completed" || workflow.status === "cancelled";
    $id("awStatus").textContent = workflow.status.toUpperCase();
  }
  function note(message) { $id("awNote").textContent = message; }

  $id("awBuild").addEventListener("click", async () => {
    const goal=clean($id("awMission").value); if(!goal){note("Pehle apna workflow goal likho.");return;}
    $id("awBuild").disabled=true; note("AIRA is understanding your goal and creating a connected plan...");
    try {
      const response=await fetch("/api/workflows",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({goal})});
      const data=await response.json().catch(()=>({}));
      if(response.ok && Array.isArray(data.stages)){const normalized=normalizeStages(data.stages,goal);if(normalized.length<2){note("AIRA returned an incomplete plan. Please simplify the goal and try again.");return;}serverWorkflowId=data.id;workflow={id:data.id,title:data.title,goal:data.goal,stages:normalized,approved:false,status:"awaiting approval",current:-1};}
      else if(response.status===401){serverWorkflowId=null;workflow={id:Date.now().toString(36),title:goal.slice(0,90),goal,stages:makeStages(goal),approved:false,status:"awaiting approval",current:-1};}
      else {note(data.error||"Could not create a server workflow.");return;}
      saveWorkflowSnapshot("awaiting approval");
      draw();note(serverWorkflowId?"AI-generated plan saved to your account. Review it, then approve.":"Guest mode: local fallback plan ready; sign in for AI planning and cloud history.");
    } catch(_){note("Could not reach the server. Check your connection.");}
    finally{$id("awBuild").disabled=false;}
  });
  $id("awApprove").addEventListener("click", () => {
    if (!workflow) return;
    workflow.approved = true; workflow.status = "approved";
    saveWorkflowSnapshot("approved");
    if(serverWorkflowId) fetch("/api/workflows/"+serverWorkflowId,{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({status:"approved"})}).catch(()=>{});
    note("Workflow approved. Run next stage manually, ya Run all stages se safe sequential execution start karo.");
    draw();
  });
  async function runStage() {
    if (!workflow || !workflow.approved || running || paused) return;
    const index = workflow.stages.findIndex(x => x.status !== "completed");
    if (index < 0) return;
    const stage = workflow.stages[index];
    const unmet = (stage.depends_on || []).filter(dep => !workflow.stages[dep] || workflow.stages[dep].status !== "completed" || !workflow.stages[dep].output);
    if (unmet.length) { note("This stage is waiting for verified output from the previous stage."); return; }
    if (stage.status === "failed") { note("Retry the failed stage first."); return; }
    workflow.current = index; stage.status = "running"; running = true; awaiting = true; workflow.status = "running";
    saveWorkflowSnapshot("running");
    if (serverWorkflowId) {
      try {
        const saved = await fetch("/api/workflows/"+serverWorkflowId,{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({status:"running",stage_index:index,stage_status:"running"})});
        const savedData = await saved.json().catch(()=>({}));
        if (!saved.ok) throw new Error(savedData.error || "Could not save workflow progress.");
      } catch (error) {
        stage.status = "pending"; running = false; awaiting = false; workflow.status = "needs attention";
        saveWorkflowSnapshot(workflow.status); draw(); note(error.message || "Could not save workflow progress. No stage was started."); return;
      }
    }
    const prior = workflow.stages.slice(0, index).filter(x => x.output).map((x, i) => "Stage " + (i + 1) + " (" + x.name + ") result:\n" + x.output.slice(0, 2200)).join("\n\n");
    const prompt = "AIRA WORKFLOW — STAGE " + (index + 1) + " OF " + workflow.stages.length + "\nOriginal goal: " + workflow.goal + "\nCurrent stage: " + stage.name + "\nTask: " + stage.task + (prior ? "\n\nPrevious stage results (use as context, verify claims):\n" + prior : "") + "\n\nComplete only this stage. Clearly state its result and any limitations. Do not claim actions you did not perform.";
    stage.status = "running"; draw(); note("Running stage " + (index + 1) + ": " + stage.name);
    if (["research", "writing", "builder", "study", "knowledge", "dev", "business", "multimodal", "chat"].includes(String(stage.tool).toLowerCase())) {
      const toolName = String(stage.tool).toLowerCase();
      const endpoint = "/api/workflow-stage";
      const body = {tool:toolName, goal:workflow.goal, task:stage.task, context:prior.slice(0, 4500)};
      fetch(endpoint,{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
        .then(async response => ({ok:response.ok,data:await response.json().catch(()=>({}))}))
        .then(async result => {
          const output = result.data.output;
          if (!result.ok || !output) {
            window.dispatchEvent(new CustomEvent("aira:task-status",{detail:{status:"failed",answer:result.data.error || "The connected tool did not return a result."}}));
            return;
          }
          try {
            const reviewResponse = await fetch("/api/workflow-verify", {
              method:"POST", credentials:"same-origin",
              headers:{"Content-Type":"application/json"},
              body:JSON.stringify({
                goal:workflow.goal, task:stage.task,
                success_criteria:stage.success_criteria || "",
                output:String(output).slice(0,12000)
              })
            });
            const reviewData = await reviewResponse.json().catch(()=>({}));
            if (!reviewResponse.ok || !reviewData.review) {
              window.dispatchEvent(new CustomEvent("aira:task-status",{detail:{
                status:"failed",
                answer:"Stage output was generated, but independent review could not complete. Nothing is marked complete. " + (reviewData.error || "")
              }}));
              return;
            }
            const review = reviewData.review;
            const reviewText = [
              "QUALITY REVIEW: " + String(review.verdict || "unknown").toUpperCase(),
              review.summary || "",
              ...(Array.isArray(review.issues) && review.issues.length ? ["Issues: " + review.issues.join("; ")] : []),
              ...(Array.isArray(review.unsupported_claims) && review.unsupported_claims.length ? ["Unsupported claims: " + review.unsupported_claims.join("; ")] : []),
              ...(Array.isArray(review.limitations) && review.limitations.length ? ["Limitations: " + review.limitations.join("; ")] : []),
              "Reviewer note: AI review only; code execution and external actions are not independently proven."
            ].filter(Boolean).join("\n");
            window.dispatchEvent(new CustomEvent("aira:task-status",{detail:{
              status:review.verdict === "pass" ? "completed" : "failed",
              answer:String(output) + "\n\n" + reviewText
            }}));
          } catch (_) {
            window.dispatchEvent(new CustomEvent("aira:task-status",{detail:{
              status:"failed",
              answer:"Stage output was generated, but the verification service could not be reached. Nothing is marked complete."
            }}));
          }
        })
        .catch(() => window.dispatchEvent(new CustomEvent("aira:task-status",{detail:{status:"failed",answer:"Could not reach the connected workflow tool."}})));
      return;
    }
    input.value = prompt.slice(0, 1950); input.dispatchEvent(new Event("input", {bubbles:true}));
    form.requestSubmit();
  }
  $id("awRun").addEventListener("click", () => { autoRun = false; runStage(); });
  $id("awRunAll").addEventListener("click", () => { autoRun = true; runStage(); });
  $id("awPause").addEventListener("click", () => {
    if (!workflow || !running) return;
    paused = true; workflow.status = "pause requested";
    note("Current response ko Stop button se rok sakte ho. Pause next stage ko hold karega.");
    draw();
  });
  $id("awResume").addEventListener("click", () => {
    paused = false; autoRun = false; if (workflow) workflow.status = "approved";
    note("Workflow resumed. Run next stage to continue."); draw();
  });
  $id("awRetry").addEventListener("click", () => {
    if (!workflow) return;
    const failed = workflow.stages.find(x => x.status === "failed");
    if (!failed) return;
    failed.status = "pending"; workflow.status = "approved"; paused = false;
    saveWorkflowSnapshot("approved");
    note("Failed stage reset. Run next stage to retry."); draw();
  });
  $id("awCancel").addEventListener("click", () => {
    if (!workflow) return;
    workflow.status = "cancelled"; autoRun = false; if(serverWorkflowId) fetch("/api/workflows/"+serverWorkflowId,{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({status:"cancelled"})}).catch(()=>{}); running = false; paused = false; awaiting = false;
    workflow.approved = true;
    saveWorkflowSnapshot("cancelled");
    note("Workflow cancelled. No further stages will run."); draw(); renderHistory();
  });
  window.addEventListener("aira:task-status", async (event) => {
    if (!workflow || !awaiting) return;
    const status = event.detail && event.detail.status;
    if (status === "running") return;
    if (status !== "completed" && status !== "failed") return;
    const stage = workflow.stages[workflow.current];
    if (!stage) return;
    stage.status = status;
    stage.output = status === "completed" ? clean(event.detail.answer || "Stage completed without a captured summary.") : "";
    running = false; awaiting = false;
    if (paused) { autoRun = false; workflow.status = "paused"; note("Workflow paused after the current response. Resume when ready."); }
    else if (status === "failed") { autoRun = false; workflow.status = "needs attention"; note("This stage failed. Review the chat error, then retry this stage."); }
    else if (workflow.stages.every(x => x.status === "completed")) {
      workflow.status = "completed"; history.push({id:serverWorkflowId || workflow.id,title:workflow.title,goal:workflow.goal,status:"completed",stages:workflow.stages.map(x=>({...x})),approved:true}); saveHistory();
      note("All stages completed. Final review is ready in the chat.");
    } else { workflow.status = "approved"; note(autoRun ? "Stage complete. Starting the next approved stage..." : "Stage complete. Its result is attached to the next stage. Review it, then run the next stage."); }
    saveWorkflowSnapshot(workflow.status);
    if (serverWorkflowId) {
      try {
        const saved = await fetch("/api/workflows/"+serverWorkflowId,{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({status:status==="failed"?"needs attention":(workflow.stages.every(x=>x.status==="completed")?"completed":"approved"),stage_index:workflow.current,stage_status:status,output:stage.output})});
        const savedData = await saved.json().catch(()=>({}));
        if (!saved.ok) throw new Error(savedData.error || "Could not save stage result.");
      } catch (error) {
        autoRun = false; workflow.status = "needs attention";
        stage.status = "failed"; stage.output = "";
        note("Stage result could not be saved to your account. Retry after reconnecting. " + (error.message || ""));
      }
    }
    saveWorkflowSnapshot(workflow.status); draw(); renderHistory();
    if (autoRun && workflow.status === "approved") setTimeout(() => { if (autoRun && !paused && workflow && workflow.status === "approved") runStage(); }, 350);
  });

  async function restoreWorkflow(id) {
    if (!id) return;
    const local = history.find(x => x.id === id);
    if (local && !/^[a-f0-9]{16}$/.test(id) && Array.isArray(local.stages)) {
      serverWorkflowId = null;
      workflow = {id:local.id,title:local.title,goal:local.goal || local.title,stages:normalizeStages(local.stages,local.goal || local.title),approved:!!local.approved,status:local.status || "approved",current:local.stages.findIndex(x=>x.status==="running")};
      running=false; awaiting=false; paused=workflow.status==="paused"; $id("awMission").value=workflow.goal; draw();
      note("Guest workflow restored from this browser. Cloud sync is available after sign-in."); return;
    }
    try {
      const response=await fetch("/api/workflows/"+id,{credentials:"same-origin"});
      const data=await response.json().catch(()=>({}));
      if(!response.ok || !Array.isArray(data.stages)){note(data.error||"Could not restore this workflow.");return;}
      serverWorkflowId=data.id;
      workflow={id:data.id,title:data.title,goal:data.goal,stages:normalizeStages(data.stages,data.goal),approved:["approved","running","paused","needs attention"].includes(data.status),status:data.status,current:data.stages.findIndex(x=>x.status==="running")};
      running=false;awaiting=false;paused=data.status==="paused";
      $id("awMission").value=data.goal;draw();note("Saved workflow restored. Review its progress and continue.");
    } catch (_) { note("Could not load the saved workflow."); }
  }
  let historyOwner;
  async function loadRemoteHistory() {
    const owner = window.AiraApp?.state.user;
    if (owner === historyOwner) return;
    historyOwner = owner;
    if (!owner) return;
    try {
      const response=await fetch("/api/workflows",{credentials:"same-origin"});
      if(!response.ok)return;
      const data=await response.json();
      if(window.AiraApp?.state.user !== owner || !Array.isArray(data.workflows))return;
      const remoteItems = data.workflows.map(x => ({id:x.id,title:x.title,status:x.status,stages:0}));
      const remoteIds = new Set(remoteItems.map(x => x.id));
      const localOnly = history.filter(x => !remoteIds.has(x.id) && Array.isArray(x.stages));
      history.splice(0,history.length,...localOnly,...remoteItems);
      while (history.length > 8) history.shift();
      saveHistory();
      renderHistory();
    } catch (_) {}
  }
  renderHistory();
  document.addEventListener("aira:update",loadRemoteHistory);
  loadRemoteHistory();
})();