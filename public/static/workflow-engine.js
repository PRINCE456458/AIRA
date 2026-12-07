(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const form = $("#form"), input = $("#input"), chat = $("#chat");
  const intel = $("#aira-intelligence");
  if (!form || !input || !chat || !intel || $("#aira-workflow-engine")) return;

  const HISTORY_KEY = "aira_workflow_history_v1";
  const panel = document.createElement("section");
  panel.id = "aira-workflow-engine";
  panel.className = "aira-workflow";
  panel.setAttribute("aria-label", "AIRA workflow engine");
  panel.innerHTML = '<div class="aw-head"><div><span class="aw-kicker">AIRA WORKFLOW ENGINE</span><h3>Plan · Connect · Complete</h3><p>Break a multi-part goal into stages. Review each stage before it runs.</p></div><span class="aw-status" id="awStatus">IDLE</span></div>' +
    '<label class="aw-label" for="awMission">YOUR WORKFLOW GOAL</label><textarea id="awMission" rows="2" maxlength="1200" placeholder="Example: Research beginner AI project ideas, compare the best options and create a learning roadmap."></textarea>' +
    '<div class="aw-actions"><button type="button" id="awBuild">Build workflow</button><button type="button" id="awApprove" disabled>Approve plan</button></div>' +
    '<div id="awPlan" class="aw-plan" hidden><div class="aw-plan-head"><b>WORKFLOW STAGES</b><span id="awCount"></span></div><ol id="awStages"></ol>' +
    '<div class="aw-controls"><button type="button" id="awRun" disabled>Run next stage →</button><button type="button" id="awRunAll" disabled>Run all stages</button><button type="button" id="awPause" disabled>Pause</button><button type="button" id="awResume" hidden>Resume</button><button type="button" id="awRetry" hidden>Retry stage</button><button type="button" id="awCancel" disabled>Cancel workflow</button></div>' +
    '<p class="aw-note" id="awNote" role="status">Review the stages, then approve the workflow.</p></div>' +
    '<div class="aw-history"><b>RECENT WORKFLOWS</b><ol id="awHistory"></ol></div>';
  intel.after(panel);

  const $id = (id) => document.getElementById(id);
  const history = (() => { try { const v = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"); return Array.isArray(v) ? v.slice(-8) : []; } catch (_) { return []; } })();
  let workflow = null, running = false, paused = false, awaiting = false, autoRun = false, serverWorkflowId = null;

  const saveHistory = () => { try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(-8))); } catch (_) {} };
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
  function makeStages(goal) {
    const t = goal.toLowerCase();
    const research = /research|latest|current|compare|options|sources|facts|ideas/.test(t);
    const writing = /write|draft|report|presentation|roadmap|plan|document|summary|proposal/.test(t);
    const build = /build|create|develop|website|app|prototype|code|project/.test(t);
    const study = /learn|study|exam|revision|practice|course/.test(t);
    const stages = [];
    if (research) stages.push({name:"Research & evidence", tool:"Research", task:"Find reliable information relevant to the goal. Separate verified facts from assumptions, compare sources and note uncertainty."});
    if (build) stages.push({name:"Design the solution", tool:"AIRA Chat / App Builder", task:"Turn the goal and previous findings into a clear solution design, requirements and an implementation outline. Do not claim to have changed files or deployed anything."});
    if (study) stages.push({name:"Learning breakdown", tool:"Study Planner", task:"Create a beginner-friendly learning sequence with concepts, practice and review checkpoints."});
    if (writing) stages.push({name:"Create the deliverable", tool:"Aira Studio", task:"Prepare the requested written deliverable using the goal and previous stage results. Make it ready to use."});
    stages.push({name:"Review & quality check", tool:"AIRA Chat", task:"Review all previous stage results against the original goal. Identify gaps, correct inconsistencies and provide a concise final deliverable with next actions."});
    return stages.slice(0, 5);
  }
  function draw() {
    const list = $id("awStages"); list.replaceChildren();
    workflow.stages.forEach((stage, i) => {
      const li = document.createElement("li"); li.className = "aw-stage " + stage.status;
      const head = document.createElement("div"); head.className = "aw-stage-head";
      const name = document.createElement("b"); name.textContent = (i + 1) + ". " + stage.name;
      const status = document.createElement("span"); status.textContent = stage.status.toUpperCase();
      const tool = document.createElement("small"); tool.textContent = stage.tool;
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
      if(response.ok && Array.isArray(data.stages)){serverWorkflowId=data.id;workflow={id:data.id,title:data.title,goal:data.goal,stages:data.stages,approved:false,status:"awaiting approval",current:-1};}
      else if(response.status===401){serverWorkflowId=null;workflow={id:Date.now().toString(36),title:goal.slice(0,90),goal,stages:makeStages(goal).map(x=>({...x,status:"pending",output:""})),approved:false,status:"awaiting approval",current:-1};}
      else {note(data.error||"Could not create a server workflow.");return;}
      draw();note(serverWorkflowId?"AI-generated plan saved to your account. Review it, then approve.":"Guest mode: local fallback plan ready; sign in for AI planning and cloud history.");
    } catch(_){note("Could not reach the server. Check your connection.");}
    finally{$id("awBuild").disabled=false;}
  });
  $id("awApprove").addEventListener("click", () => {
    if (!workflow) return;
    workflow.approved = true; workflow.status = "approved";
    if(serverWorkflowId) fetch("/api/workflows/"+serverWorkflowId,{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({status:"approved"})}).catch(()=>{});
    note("Workflow approved. Run next stage manually, ya Run all stages se safe sequential execution start karo.");
    draw();
  });
  function runStage() {
    if (!workflow || !workflow.approved || running || paused) return;
    const index = workflow.stages.findIndex(x => x.status !== "completed");
    if (index < 0) return;
    const stage = workflow.stages[index];
    if (stage.status === "failed") { note("Retry the failed stage first."); return; }
    workflow.current = index; stage.status = "running"; if(serverWorkflowId) fetch("/api/workflows/"+serverWorkflowId,{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({status:"running",stage_index:index,stage_status:"running"})}).catch(()=>{}); running = true; awaiting = true; workflow.status = "running";
    const prior = workflow.stages.slice(0, index).filter(x => x.output).map((x, i) => "Stage " + (i + 1) + " (" + x.name + ") result:\n" + x.output.slice(0, 2200)).join("\n\n");
    const prompt = "AIRA WORKFLOW — STAGE " + (index + 1) + " OF " + workflow.stages.length + "\nOriginal goal: " + workflow.goal + "\nCurrent stage: " + stage.name + "\nTask: " + stage.task + (prior ? "\n\nPrevious stage results (use as context, verify claims):\n" + prior : "") + "\n\nComplete only this stage. Clearly state its result and any limitations. Do not claim actions you did not perform.";
    stage.status = "running"; draw(); note("Running stage " + (index + 1) + ": " + stage.name);
    if (["research", "writing", "builder", "study"].includes(String(stage.tool).toLowerCase())) {
      const toolName = String(stage.tool).toLowerCase();
      const endpoint = toolName === "builder" || toolName === "study" ? "/api/workflow-stage" : (toolName === "research" ? "/api/research" : "/api/write");
      const stageContext = "Original goal: " + workflow.goal + "\nStage task: " + stage.task + (prior ? "\n\nEarlier workflow findings (verify before reuse): " + prior : "");
      const body = toolName === "research"
        ? {query: (workflow.goal.slice(0, 125) + " " + stage.task.slice(0, 75)).trim().slice(0, 200)}
        : toolName === "writing"
          ? {task:"article", tone:"friendly", length:"medium", topic:stageContext.slice(0, 580)}
          : {tool:toolName, goal:workflow.goal, task:stage.task, context:prior.slice(0, 4500)};
      fetch(endpoint,{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
        .then(async response => ({ok:response.ok,data:await response.json().catch(()=>({}))}))
        .then(result => {
          const output = toolName === "research" ? result.data.answer : (toolName === "builder" || toolName === "study" ? result.data.output : result.data.text);
          window.dispatchEvent(new CustomEvent("aira:task-status",{detail:{status:result.ok && output ? "completed":"failed",answer:output || result.data.error || "The connected tool did not return a result."}}));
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
    note("Failed stage reset. Run next stage to retry."); draw();
  });
  $id("awCancel").addEventListener("click", () => {
    if (!workflow) return;
    workflow.status = "cancelled"; autoRun = false; if(serverWorkflowId) fetch("/api/workflows/"+serverWorkflowId,{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({status:"cancelled"})}).catch(()=>{}); running = false; paused = false; awaiting = false;
    history.push({id:serverWorkflowId || workflow.id,title:workflow.title,goal:workflow.goal,status:"cancelled",stages:workflow.stages.map(x=>({...x})),approved:true}); saveHistory();
    note("Workflow cancelled. No further stages will run."); draw(); renderHistory();
  });
  window.addEventListener("aira:task-status", (event) => {
    if (!workflow || !awaiting) return;
    const status = event.detail && event.detail.status;
    if (status === "running") return;
    if (status !== "completed" && status !== "failed") return;
    const stage = workflow.stages[workflow.current];
    if (!stage) return;
    stage.status = status;
    stage.output = status === "completed" ? clean(event.detail.answer || "Stage completed without a captured summary.") : "";
    if(serverWorkflowId) fetch("/api/workflows/"+serverWorkflowId,{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({status:status==="failed"?"needs attention":(workflow.stages.every(x=>x.status==="completed")?"completed":"approved"),stage_index:workflow.current,stage_status:status,output:stage.output})}).catch(()=>{});
    running = false; awaiting = false;
    if (paused) { autoRun = false; workflow.status = "paused"; note("Workflow paused after the current response. Resume when ready."); }
    else if (status === "failed") { autoRun = false; workflow.status = "needs attention"; note("This stage failed. Review the chat error, then retry this stage."); }
    else if (workflow.stages.every(x => x.status === "completed")) {
      workflow.status = "completed"; history.push({id:serverWorkflowId || workflow.id,title:workflow.title,goal:workflow.goal,status:"completed",stages:workflow.stages.map(x=>({...x})),approved:true}); saveHistory();
      note("All stages completed. Final review is ready in the chat.");
    } else { workflow.status = "approved"; note(autoRun ? "Stage complete. Starting the next approved stage..." : "Stage complete. Its result is attached to the next stage. Review it, then run the next stage."); }
    draw(); renderHistory();
    if (autoRun && workflow.status === "approved") setTimeout(() => { if (autoRun && !paused && workflow && workflow.status === "approved") runStage(); }, 350);
  });

  async function restoreWorkflow(id) {
    if (!id) return;
    const local = history.find(x => x.id === id);
    if (local && !/^[a-f0-9]{16}$/.test(id) && Array.isArray(local.stages)) {
      serverWorkflowId = null;
      workflow = {id:local.id,title:local.title,goal:local.goal || local.title,stages:local.stages.map(x=>({...x})),approved:!!local.approved,status:local.status || "approved",current:local.stages.findIndex(x=>x.status==="running")};
      running=false; awaiting=false; paused=workflow.status==="paused"; $id("awMission").value=workflow.goal; draw();
      note("Guest workflow restored from this browser. Cloud sync is available after sign-in."); return;
    }
    try {
      const response=await fetch("/api/workflows/"+id,{credentials:"same-origin"});
      const data=await response.json().catch(()=>({}));
      if(!response.ok || !Array.isArray(data.stages)){note(data.error||"Could not restore this workflow.");return;}
      serverWorkflowId=data.id;
      workflow={id:data.id,title:data.title,goal:data.goal,stages:data.stages,approved:["approved","running","paused","needs attention"].includes(data.status),status:data.status,current:data.stages.findIndex(x=>x.status==="running")};
      running=false;awaiting=false;paused=data.status==="paused";
      $id("awMission").value=data.goal;draw();note("Saved workflow restored. Review its progress and continue.");
    } catch (_) { note("Could not load the saved workflow."); }
  }
  async function loadRemoteHistory() {
    try {
      const response=await fetch("/api/workflows",{credentials:"same-origin"});
      if(!response.ok)return;
      const data=await response.json();
      if(!Array.isArray(data.workflows))return;
      history.splice(0,history.length,...data.workflows.map(x=>({id:x.id,title:x.title,status:x.status,stages:0})));
      renderHistory();
    } catch (_) {}
  }
  renderHistory();
  loadRemoteHistory();
})();