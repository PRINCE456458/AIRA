(() => {
  "use strict";
  let active=null;
  const E=(t,txt,cls)=>{const el=document.createElement(t);if(txt!==undefined)el.textContent=txt;if(cls)el.className=cls;return el};
  const L=(label,el)=>{const x=E("label",label);x.append(el);return x};
  const currentOwner=()=>window.AiraApp?.state?.accountId;
  const isOwner=()=>!!window.AiraApp?.state?.user;
  function matches(text){return /^(?:automation\s*[:：]|create (?:a )?task\s*[:：]|add (?:a )?task\s*[:：]|task\s*[:：]|कार्य\s*[:：]|टास्क\s*[:：]|(?:show|list) (?:my )?(?:tasks|to-do list|files|calendar|upcoming events)$)/i.test(String(text));}
  async function open(goal="",notify=()=>{}){
    active?.close();
    if(!isOwner()){window.AiraApp?.sessionIssue?.();return}
    const owner=currentOwner();
    const dialog=E("dialog",undefined,"automation-dialog");
    dialog.setAttribute("aria-label","AIRA Automation");
    active=dialog;
    const header=E("header"), title=E("div",undefined,"automation-title"), eyebrow=E("small","AIRA · AUTOMATION"), h=E("h2","Your command center");
    title.append(eyebrow,h);
    const close=E("button","Close"); close.type="button";close.onclick=()=>dialog.close();
    const branding=E("div",undefined,"automation-brand");const mark=E("span","A","automation-mark");mark.setAttribute("aria-hidden","true");branding.append(mark,title);header.append(branding,close);
    const intro=E("p","Build a workflow, connect only the accounts you need, and approve each exact step. No automatic emails, public posts, or paid fallback.");
    const status=E("p","","automation-status");status.setAttribute("role","status");
    const tabs=E("nav"), content=E("section",undefined,"automation-content");
    dialog.append(header,intro,status,tabs,content);
    document.body.append(dialog);
    const valid=()=>dialog.open&&owner===currentOwner()&&isOwner();
    const update=()=>{if(!valid()&&dialog.open)dialog.close()};
    document.addEventListener("aira:update",update);
    dialog.addEventListener("close",()=>{document.removeEventListener("aira:update",update);dialog.remove();if(active===dialog)active=null});
    dialog.showModal();
    let data,run=null,editor=[],view="build",busy=false,catalog=null,catalogSearch="";
    let command=goal.replace(/^automation\s*[:：]\s*/i,"");
    const api=async(path="",body,method)=>{
      if(!valid())throw Error("Account changed.");
      const resp=await fetch("/api/automation"+path,{method:method||(body===undefined?"GET":"POST"),credentials:"same-origin",
          cache:"no-store",headers:{"Content-Type":"application/json","X-Aira-Owner":String(owner)},body:body===undefined?undefined:JSON.stringify(body)});
      const v=await resp.json().catch(()=>null);
      if(!valid())throw Error("Account changed.");
      if(!resp.ok||!v)throw Error(v?.error||"Automation request failed.");
      return v;
    };
    function button(text,fn,kind){
      const b=E("button",text,kind);b.type="button";
      b.onclick=async()=>{if(busy||!valid())return; busy=true;b.disabled=true;status.textContent="Working…";
        try{await fn();if(status.textContent==="Working…")status.textContent=""}
        catch(e){if(valid())status.textContent=e.message}
        finally{busy=false;if(b.isConnected)b.disabled=false}};
      return b;
    }
    const reload=async()=>{data=await api();if(!valid())return;render()};
    function nav(){
      tabs.replaceChildren();
      for(const [key,label] of [["build","Build workflow"],["connections","Connections"],["history","Activity"],["catalog","App directory"]]){
        const b=button(label,async()=>{view=key;run=null;render();dialog.scrollTop=0});
        b.setAttribute("aria-pressed",String(view===key&&!run));tabs.append(b);
      }
    }
    function badge(text,kind="neutral"){const b=E("span",text,"automation-badge");b.dataset.state=kind;return b}
    function cardHeading(card,label,glyph,kind){const row=E("div",undefined,"automation-card-head");const icon=E("span",glyph,"automation-app-icon");icon.dataset.kind=kind;icon.setAttribute("aria-hidden","true");row.append(icon,E("strong",label));card.append(row)}
    function connectorState(id){return id==="local"?"Ready":data.connectors.find(c=>c.id===id)?.status||"setup_required"}
    function render(){
      if(!valid()||!data)return;
      nav();content.replaceChildren();
      if(run)return renderRun();
      if(view==="history"){
        content.append(E("h3","Recent workflows"));
        const stats=E("div",undefined,"automation-stats");
        for(const [k,label] of [["completed","Verified"],["ready","Next step"],["review","In review"],["failed","Failed"],["uncertain","Uncertain"]]){const tile=E("article",undefined,"automation-stat");tile.append(E("strong",String(data.counts[k]||0)),E("small",label));stats.append(tile)}
        content.append(stats);
        if(!data.runs.length)content.append(E("p","No workflows yet."));
        for(const x of data.runs){
          const card=E("article",undefined,"automation-card");card.append(E("strong",x.goal),badge(x.state,x.state),E("p",x.cursor+"/"+x.steps.length+" complete"),button("Open workflow",async()=>{run=await api("/plans/"+x.id);render()}));content.append(card);
        }
        return;
      }
      if(view==="catalog"){
        content.append(E("h3","Expanded app directory"),E("p","Discover apps through the configured integration provider. Discovery is not account access; listed apps cannot run until their action adapters are reviewed."));
        if(!data.catalog){content.append(E("p","Owner setup required. No external catalog requests are made while disabled."));return}
        const field=E("input");field.value=catalogSearch;field.placeholder="Search apps";field.oninput=()=>catalogSearch=field.value;
        content.append(L("Find integrations",field),button("Search directory",async()=>{catalog=await api("/catalog?search="+encodeURIComponent(catalogSearch));render()}));
        if(catalog){content.append(E("p",catalog.total==null?"Page results":catalog.total+" provider catalog entries"));
          for(const a of catalog.items){const card=E("article",undefined,"automation-card");card.append(E("strong",a.name),E("p",a.description),E("small","Discovered only"));content.append(card)}
          if(catalog.next_cursor)content.append(button("Next page",async()=>{catalog=await api("/catalog?search="+encodeURIComponent(catalogSearch)+"&cursor="+encodeURIComponent(catalog.next_cursor));render()}));
        }
        return;
      }
      if(view==="connections"){
        content.append(E("h3","Connect your apps"),E("p","Google grants expire after up to one hour in this version. Use the Google consent screen, never paste a key into chat. Disconnect removes AIRA access."));
        const apps=E("div",undefined,"automation-grid");content.append(apps);
        for(const x of data.connectors){
          const labels={gmail:"Gmail drafts",drive:"Google Drive metadata",calendar:"Google Calendar",docs:"Google Docs",sheets:"Google Sheets"};
          const card=E("article",undefined,"automation-card automation-connector");
          const icons={gmail:"M",drive:"△",calendar:"31",docs:"≡",sheets:"▦"};
          cardHeading(card,labels[x.id]||x.id,icons[x.id]||"↗",x.id);
          card.append(badge(x.status.replaceAll("_"," "),x.status));
          if(x.status==="connect"||x.status==="reconnect")card.append(button("Connect Google account",async()=>{const r=await api("/google/"+x.id+"/connect",{});const url=new URL(r.url);if(url.origin!=="https://accounts.google.com")throw Error("Invalid connection destination.");location.assign(url.href)}));
          if(x.status==="connected"||x.status==="reconnect")card.append(button("Disconnect",async()=>{if(!confirm("Remove AIRA's access to this Google connection?"))return;await api("/google/"+x.id+"/disconnect",{});await reload()}));
          apps.append(card);
        }
        if(data.managed?.length){
          content.append(E("h3","Managed app connections"),E("p","Connect only an app with a reviewed authorization configuration. App actions remain disabled until separately verified."));
          for(const x of data.managed){
            const card=E("article",undefined,"automation-card");card.append(E("strong",x.toolkit),E("p",(x.status==="verified"?"Previously verified":x.status)+" · Actions not enabled"));
            if(x.status!=="verified"){
              card.append(button("Authorize managed app",async()=>{
                if(!confirm("Open the configured integration provider consent flow? It will manage the connection credentials."))return;
                const r=await api("/managed/"+x.toolkit+"/connect",{}),u=new URL(r.url);
                if(u.origin!=="https://connect.composio.dev"||!u.pathname.startsWith("/link/"))throw Error("Invalid connection destination.");
                location.assign(u.href)
              }));
            }else card.append(button("Verify connection",async()=>{await api("/managed/"+x.toolkit+"/refresh",{});status.textContent="Connection verified. No app action performed."}));
            if(x.status!=="connect")card.append(button("Remove AIRA mapping",async()=>{
              if(!confirm("Remove only AIRA's mapping? Revoke the grant separately at the connected provider."))return;
              await api("/managed/"+x.toolkit+"/disconnect",{});await reload()
            }));
            content.append(card)
          }
        }
        content.append(E("h3","Planned connectors"),E("p",data.planned_integrations.join(", ")+" · Actions require reviewed adapters."));
        return;
      }
      const hero=E("section",undefined,"automation-hero");
      hero.append(E("small","ONE CHAT · MANY APPS"),E("h3","Voice or text instructions"),E("p","Describe a job. AIRA prepares the steps; you approve what runs."));
      content.append(hero);
      const g=E("textarea");g.value=command;g.rows=3;g.maxLength=2000;g.placeholder="Create a task: Revise Engineering Maths";
      g.oninput=()=>command=g.value;content.append(L("What should AIRA do?",g));
      content.append(E("p","Simple commands such as ‘Create a task: …’, ‘List my tasks’, ‘List my files’ and ‘Show my calendar’ can be drafted locally. Other natural-language requests need explicit AI planning or the editor."));
      const actions=E("div",undefined,"automation-row");
      actions.append(button("Draft simple command",async()=>{run=await api("/plans",{goal:command});render()}));
      const ai=button("Draft with configured AI",async()=>{if(!confirm("Send this instruction only to the configured AI provider to draft a plan? Its normal quota applies. Nothing will execute."))return;run=await api("/plans",{goal:command,ai:true});render()});
      ai.disabled=!data.planner;actions.append(ai);content.append(actions);
      content.append(E("h3","Workflow templates"));
      const presets=E("div",undefined,"automation-grid automation-templates");
      presets.append(button("Research → save",async()=>{editor=[{action:"aira.web_research",params:{query:command||""}},{action:"aira.note_create",params:{title:"Research findings",content:"@result:1"}}];render()}),
        button("Meeting preparation",async()=>{editor=[{action:"aira.calendar_list",params:{days:7}},{action:"aira.task_create",params:{title:"Prepare meeting agenda"}}];render()}),
        button("Google document + draft",async()=>{editor=[{action:"google.docs_create",params:{}},{action:"google.gmail_draft",params:{}}];render()}));
      content.append(presets,E("p","Review template fields before starting. @result:1 copies the exact stored evidence from step 1 into a note, Doc or Gmail draft and shows it for approval."));
      content.append(E("h3","Or build actions manually"));
      for(let i=0;i<editor.length;i++){
        const step=editor[i],card=E("article",undefined,"automation-card");
        const select=E("select");select.setAttribute("aria-label","Action "+(i+1));
        for(const act of data.actions)select.add(new Option(act.id+" · "+connectorState(act.connection),act.id));
        select.value=step.action;
        select.onchange=()=>{editor[i]={action:select.value,params:{}};render()};
        card.append(L("Step "+(i+1),select));
        const act=data.actions.find(a=>a.id===step.action);
        for(const [k,v] of Object.entries(act.fields)){
          const field=E(v.startsWith("CSV")||["content","body"].includes(k)?"textarea":"input");
          field.value=step.params[k]??"";field.placeholder=v;field.setAttribute("aria-label",k+" step "+(i+1));
          field.oninput=()=>{if(k==="days")step.params[k]=Number(field.value);else step.params[k]=field.value};
          card.append(L(k+" · "+v,field))
        }
        card.append(button("Remove step",async()=>{editor.splice(i,1);render()}));content.append(card);
      }
      const edit=E("div",undefined,"automation-row");
      const add=button("+ Add action",async()=>{editor.push({action:"aira.task_create",params:{}});render()});add.disabled=editor.length>=8;
      const save=button("Review workflow",async()=>{run=await api("/plans",{goal:command||"Manual workflow",steps:editor});render()},"automation-primary");save.disabled=!editor.length;
      edit.append(add,save);content.append(edit);
    }
    function renderRun(){
      const summary=E("section",undefined,"automation-hero automation-summary");
      summary.append(E("small","WORKFLOW RUN"),E("h3",run.goal),badge(run.state,run.state),E("p",run.state+" · "+run.cursor+" of "+run.steps.length+" steps verified"));
      const progress=E("progress");progress.max=run.steps.length;progress.value=run.cursor;progress.setAttribute("aria-label","Verified workflow steps");summary.append(progress);content.append(summary);
      for(const [i,s] of run.steps.entries()){
        const card=E("article",undefined,"automation-card automation-step");
        card.dataset.stepState=i<run.cursor?"verified":i===run.cursor?"current":"pending";
        const service=data.actions.find(x=>x.id===s.action)?.service||"AIRA";
        cardHeading(card,(i+1)+". "+service+(s.action.includes(".")?" · "+s.action.split(".")[1].replaceAll("_"," "):""),i<run.cursor?"✓":String(i+1),"step");
        card.append(E("pre",JSON.stringify(s.params,null,2)));
        const result=run.results.find((r,j)=>j===i);
        if(result){
          card.append(E("p",result.state),E("pre",JSON.stringify(result.result||result.error,null,2)));
          if(result.state==="completed"&&result.result&&(result.result.sources||result.result.excerpt)){
            card.append(button("Use reviewed result in a new note",async()=>{
              const v=result.result;
              const text=v.excerpt??JSON.stringify(v,null,2);
              if(text.length>12000)throw Error("Evidence exceeds the note limit. Copy a smaller reviewed excerpt.");
              command="Save reviewed result";editor=[{action:"aira.note_create",params:{title:(v.name||v.query||"Reviewed evidence").slice(0,120),content:text}}];
              run=null;view="build";render()
            }))
          }
        }
        if(i===run.cursor&&["review","ready"].includes(run.state)){
          const a=data.actions.find(x=>x.id===s.action),available=a&&["Ready","connected"].includes(connectorState(a.connection))&&(s.action!=="aira.web_research"||data.search);
          if(run.next_step)card.append(E("p","Exact next action to approve"),E("pre",JSON.stringify(run.next_step.params,null,2)));
          if(run.approval_error)card.append(E("p",run.approval_error));
          const approve=button("Approve and execute this step",async()=>{
            run=await api("/plans/"+run.id+"/execute",{digest:run.digest,step_digest:run.approval_digest,cursor:run.cursor,approve:true});
            render();
            const last=run.results.at(-1);
            notify(last?.state==="completed"?(last.result?.message||"Step verified. Results are shown in Automation."):"Step not verified. Review the automation results.");
          },"automation-primary");
          approve.disabled=!available||!run.approval_digest;
          if(!available)card.append(E("p","Configure this capability before executing. No action was sent."));
          card.append(approve);
        }
        content.append(card);
      }
      if(run.state==="uncertain")content.append(E("p","Outcome uncertain. Check the actual destination before any new action; this run will never retry automatically."));
      const row=E("div",undefined,"automation-row");
      if(["review","ready"].includes(run.state))row.append(button("Cancel remaining steps",async()=>{run=await api("/plans/"+run.id+"/cancel",{});render()}));
      if(["completed","cancelled","failed"].includes(run.state))row.append(button("Repeat as new reviewed plan",async()=>{run=await api("/plans/"+run.id+"/repeat",{});render()}));
      if(["review","completed","cancelled","failed"].includes(run.state))row.append(button("Delete activity record",async()=>{if(!confirm("Delete this workflow record? Results already created in apps are not deleted."))return;await api("/plans/"+run.id,undefined,"DELETE");run=null;view="history";await reload()}));
      row.append(button("Refresh status",async()=>{run=await api("/plans/"+run.id);render()}),button("Back to activity",async()=>{run=null;view="history";await reload()}));
      content.append(row);
    }
    try{data=await api();render();if(command&&matches(command)){try{run=await api("/plans",{goal:command});render()}catch(e){status.textContent=e.message}}}
    catch(e){if(valid())status.textContent=e.message}
  }
  window.AiraAutomation={open,matches,close:()=>active?.close()};
})();
