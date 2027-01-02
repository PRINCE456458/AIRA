(() => {
  "use strict";

  const V = window.AiraViews = window.AiraViews || {};
  const LOCAL = {
    "code-lab": { key:"aira_code_lab_projects_v1", label:"Code Lab", singular:"projects" },
    "data-studio": { key:"aira_data_studio_v1", label:"Data Studio", singular:"dataset" }
  };
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const bytes = value => new TextEncoder().encode(value).length;
  const formatBytes = value => {
    const n = Number(value) || 0;
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / (1024 * 1024)).toFixed(2) + " MB";
  };
  const formatDate = value => {
    const time = Number(value);
    if (!Number.isFinite(time) || time <= 0) return "Not synced yet";
    try { return new Date(time * 1000).toLocaleString(); } catch (_) { return "Date unavailable"; }
  };
  const localKey=tool=>tool==="code-lab"?window.AiraCodeLab?.storageKey():LOCAL[tool].key;
  const readLocal = tool => {
    try {
      const key=localKey(tool);if(!key)return null;
      const value = localStorage.getItem(key);
      return value === null ? null : JSON.parse(value);
    } catch (_) {
      throw new Error("Local " + LOCAL[tool].label + " data could not be read. Check this browser's storage.");
    }
  };
  const localSummary = (tool, payload) => {
    if (tool === "code-lab") {
      if (!Array.isArray(payload)) return { ok:false, detail:"Local project storage is not a valid list." };
      const languages = [...new Set(payload.map(item => item && item.language).filter(Boolean))];
      return {
        ok:true,
        empty:payload.length === 0,
        detail:payload.length + " saved " + (payload.length === 1 ? "project" : "projects") + (languages.length ? " · " + languages.join(", ") : ""),
        size:bytes(JSON.stringify(payload))
      };
    }
    if (!payload || typeof payload !== "object" || !Array.isArray(payload.headers) || !Array.isArray(payload.rows)) {
      return { ok:false, detail:"No saved dataset found. Save a dataset in Data Studio first." };
    }
    return {
      ok:true,
      empty:false,
      detail:(payload.name || "Untitled dataset") + " · " + payload.rows.length.toLocaleString() + " rows · " + payload.headers.length + " columns",
      size:bytes(JSON.stringify(payload))
    };
  };
  async function api(path, method, body) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 35000);
    try {
      const response = await fetch(path, {
        method:method || "GET",
        credentials:"same-origin",
        cache:"no-store",
        signal:controller.signal,
        headers:{Accept:"application/json",...(body !== undefined ? {"Content-Type":"application/json"} : {})},
        body:body !== undefined ? JSON.stringify(body) : undefined
      });
      const data = await response.json().catch(() => ({}));
      return {ok:response.ok,status:response.status,data};
    } catch (error) {
      return {ok:false,status:error && error.name === "AbortError" ? 408 : 0,data:{error:error && error.name === "AbortError" ? "Cloud sync timed out. Your local data is unchanged." : "Could not reach AIRA cloud. Check your connection."}};
    } finally {
      window.clearTimeout(timeout);
    }
  }

  V.cloudsync = {
    mount() {},
    async show(root) {
      root.replaceChildren();
      root.className = "view page-wrap aira-cloudsync-view";
      const head=el("div","page-head");
      head.append(el("h2","","AIRA Cloud Sync"));
      head.append(el("p","muted","Move your Code Lab projects and Data Studio datasets between devices using your AIRA account."));
      root.appendChild(head);

      const summary=el("section","cs-summary");
      const accountCard=el("article","cs-summary-card");
      accountCard.append(el("span","cs-eyebrow","ACCOUNT"));
      const accountValue=el("strong","cs-summary-value","Checking account…");
      const accountDetail=el("p","muted","Sync data is private to your signed-in account.");
      accountCard.append(accountValue,accountDetail);
      const statusCard=el("article","cs-summary-card");
      statusCard.append(el("span","cs-eyebrow","CLOUD STATUS"));
      const statusValue=el("strong","cs-summary-value","Checking…");
      const statusDetail=el("p","muted","Reading cloud revision metadata.");
      statusCard.append(statusValue,statusDetail);
      summary.append(accountCard,statusCard);
      root.appendChild(summary);

      const loginGate=el("section","cs-login card");
      loginGate.append(el("h3","","Sign in to enable Cloud Sync"));
      loginGate.append(el("p","muted","Cloud Sync uses your AIRA account. Your local projects stay on this device until you explicitly upload them."));
      const loginButton=el("button","primary","Log in or create account");
      loginButton.type="button";
      loginButton.addEventListener("click",()=>{const button=document.querySelector("#accountBtn");if(button)button.click();else location.href="/login";});
      loginGate.appendChild(loginButton);
      root.appendChild(loginGate);

      const toolbar=el("div","cs-toolbar");
      const refresh=el("button","ghost cs-refresh","↻ Refresh status");
      refresh.type="button";
      const refreshLabel=el("span","cs-refresh-label","Manual sync keeps you in control of what leaves this browser.");
      toolbar.append(refresh,refreshLabel);
      root.appendChild(toolbar);

      const cards=el("section","cs-workspaces");
      const cardParts={};
      for (const tool of Object.keys(LOCAL)) {
        const cfg=LOCAL[tool];
        const card=el("article","cs-workspace-card");
        const top=el("div","cs-card-top");
        const title=el("div","cs-card-title");
        title.append(el("span","cs-tool-tag",tool==="code-lab"?"CREATE":"ANALYSE"));
        title.append(el("h3","",cfg.label));
        title.append(el("p","muted",tool==="code-lab"?"Saved code projects and their source files.":"Your saved dataset, column names and cleaned rows."));
        top.append(title);
        const pill=el("span","cs-state-pill","Checking");
        top.append(pill);
        const localBox=el("div","cs-state-row");
        localBox.append(el("span","cs-state-label","THIS DEVICE"));
        const localValue=el("b","cs-state-value","Checking local data…");
        const localMeta=el("small","cs-state-meta","");
        localBox.append(localValue,localMeta);
        const cloudBox=el("div","cs-state-row");
        cloudBox.append(el("span","cs-state-label","YOUR CLOUD COPY"));
        const cloudValue=el("b","cs-state-value","Checking cloud…");
        const cloudMeta=el("small","cs-state-meta","Only you can access this account's copy.");
        cloudBox.append(cloudValue,cloudMeta);
        const actions=el("div","cs-card-actions");
        const upload=el("button","primary cs-action","Upload local");
        upload.type="button";
        const download=el("button","ghost cs-action","Download cloud");
        download.type="button";
        actions.append(upload,download);
        const note=el("p","cs-card-note","Local data is never uploaded automatically.");
        const cardStatus=el("p","cs-card-status");
        cardStatus.setAttribute("role","status");
        cardStatus.setAttribute("aria-live","polite");
        card.append(top,localBox,cloudBox,actions,note,cardStatus);
        cards.appendChild(card);
        cardParts[tool]={card,pill,localValue,localMeta,cloudValue,cloudMeta,upload,download,note,cardStatus};
      }
      root.appendChild(cards);

      const safety=el("section","cs-safety");
      safety.append(el("h3","","How sync protects your work"));
      const safetyList=el("ul","");
      [
        "Each cloud copy belongs to the signed-in AIRA user. Another account cannot read it.",
        "Revision checks prevent an older device from silently overwriting a newer cloud copy.",
        "Uploading is manual. Downloading asks before replacing the matching local tool data.",
        "AIRA validates the project or dataset structure and applies size limits before saving.",
        "Cloud Sync stores tool data on AIRA's database. Do not sync passwords, API keys or private credentials inside source files."
      ].forEach(item=>safetyList.appendChild(el("li","",item)));
      safety.appendChild(safetyList);
      safety.append(el("p","cs-privacy-warning","Privacy note: Cloud Sync sends workspace contents to AIRA's database and scopes them to your account, but it is not end-to-end encrypted. Do not sync API keys, passwords or private credentials. Use the encrypted Backup & Restore feature for password-protected backup files."));
      root.appendChild(safety);

      let cloudItems={};
      let signedIn=!!(window.AiraApp && window.AiraApp.state && window.AiraApp.state.user);
      if (!signedIn) {
        accountValue.textContent="Not signed in";
        accountDetail.textContent="Sign in to your AIRA account to access private cloud storage.";
        statusValue.textContent="Unavailable";
        statusDetail.textContent="Guest data stays on this browser.";
        loginGate.hidden=false;toolbar.hidden=true;cards.hidden=true;
        safety.hidden=true;
        return;
      }

      loginGate.hidden=true;
      accountValue.textContent=window.AiraApp.state.user;
      accountDetail.textContent="Cloud copies are isolated to this account.";
      const setBusy=(tool,busy)=>{
        const p=cardParts[tool];
        p.upload.disabled=busy;
        p.download.disabled=busy || !cloudItems[tool];
      };
      const renderCard=(tool)=>{
        const p=cardParts[tool], cfg=LOCAL[tool], cloud=cloudItems[tool];
        let local, payload;
        try { payload=readLocal(tool); local=payload===null ? (tool==="code-lab"?{ok:true,empty:true,detail:"No local projects saved.",size:0}:{ok:false,detail:"No saved dataset found."}) : localSummary(tool,payload); }
        catch(error){local={ok:false,detail:error.message};}
        p.localValue.textContent=local.detail;
        p.localMeta.textContent=local.ok ? formatBytes(local.size||0)+" on this device" : "Local data needs attention.";
        p.pill.textContent=local.ok && !local.empty ? "LOCAL READY" : "LOCAL EMPTY";
        p.pill.classList.toggle("is-empty",!local.ok||local.empty);
        if(cloud){
          p.cloudValue.textContent="Revision "+cloud.revision;
          p.cloudMeta.textContent=formatDate(cloud.updated)+" · "+formatBytes(cloud.bytes);
        } else {
          p.cloudValue.textContent="No cloud copy yet";
          p.cloudMeta.textContent="Upload this device's local data to create the first copy.";
        }
        p.upload.disabled=!local.ok||local.empty;
        p.download.disabled=!cloud;
        p.note.textContent=cloud ? "Upload uses revision "+cloud.revision+" as its conflict check." : "First upload creates revision 1 in your private cloud storage.";
      };
      const renderAll=()=>{
        const slots=Object.keys(LOCAL);
        const active=slots.filter(tool=>!!cloudItems[tool]).length;
        statusValue.textContent=active+" / "+slots.length+" synced";
        statusDetail.textContent="Cloud copies are stored separately for each workspace.";
        slots.forEach(renderCard);
      };
      const refreshStatus=async()=>{
        refresh.disabled=true;refresh.textContent="Checking…";
        const r=await api("/api/workspace-sync");
        if(!r.ok){
          statusValue.textContent=r.status===401?"Session expired":"Unavailable";
          statusDetail.textContent=r.data.error||"Could not load cloud sync status.";
          Object.values(cardParts).forEach(p=>{p.upload.disabled=true;p.download.disabled=true;p.cardStatus.textContent=r.data.error||"Cloud status could not be loaded.";});
          refresh.disabled=false;refresh.textContent="↻ Refresh status";
          return false;
        }
        cloudItems=r.data.items||{};
        renderAll();
        refresh.disabled=false;refresh.textContent="↻ Refresh status";
        return true;
      };
      const uploadTool=async(tool)=>{
        const initialKey=localKey(tool),initialAccount=window.AiraApp?.state?.accountId;
        if(!initialKey)return;
        const p=cardParts[tool];
        p.cardStatus.textContent="";
        let payload;
        try { payload=readLocal(tool); } catch(error){p.cardStatus.textContent=error.message;return;}
        if(tool==="code-lab" && Array.isArray(payload)) {
          payload=payload.map(project=>{
            if(!project || typeof project!=="object" || project.language) return project;
            const legacyCode=project.files && Object.prototype.hasOwnProperty.call(project.files,"code");
            return Object.assign({},project,{language:legacyCode?"python":"web"});
          });
        }
        const local=localSummary(tool,payload);
        if(!local.ok||local.empty){p.cardStatus.textContent=local.detail;return;}
        const existing=cloudItems[tool];
        if(existing && p.upload.dataset.conflict==="1") {
          const date=formatDate(existing.updated);
          if(!window.confirm("A newer cloud revision exists ("+date+"). Replace it with this device's local data?"))return;
        }
        p.upload.disabled=true;p.download.disabled=true;p.upload.textContent="Uploading…";
        if(initialKey!==localKey(tool)||initialAccount!==window.AiraApp?.state?.accountId)return;
        const response=await api("/api/workspace-sync/"+tool,"PUT",{
          revision:existing?existing.revision:0,
          payload
        });
        p.upload.textContent="Upload local";
        delete p.upload.dataset.conflict;
        if(response.ok){
          cloudItems[tool]={revision:response.data.revision,updated:response.data.updated,bytes:response.data.bytes};
          p.upload.textContent="Upload local";
          p.cardStatus.textContent="Uploaded successfully · cloud revision "+response.data.revision+". Your local copy was kept.";
          renderAll();
        }else if(response.status===409){
          p.cardStatus.textContent="Conflict detected. Cloud copy has changed. Review its updated date, then press Replace cloud copy to confirm.";
          p.upload.dataset.conflict="1";
          await refreshStatus();
          p.upload.textContent="Replace cloud copy";
        }else{
          p.cardStatus.textContent=response.data.error||"Upload failed. Your local copy is unchanged.";
          renderCard(tool);
        }
        p.upload.disabled=false;
        p.download.disabled=!cloudItems[tool];
      };
      const downloadTool=async(tool)=>{
        const initialKey=localKey(tool),initialAccount=window.AiraApp?.state?.accountId;
        if(!initialKey)return;
        const p=cardParts[tool],cfg=LOCAL[tool],existing=cloudItems[tool];
        p.cardStatus.textContent="";
        if(!existing)return;
        const description=tool==="code-lab"?"the saved Code Lab projects":"the saved Data Studio dataset";
        if(!window.confirm("Download "+description+" from your AIRA account and replace the matching local copy on this device? Your cloud copy will not be deleted."))return;
        p.upload.disabled=true;p.download.disabled=true;p.download.textContent="Downloading…";
        const response=await api("/api/workspace-sync/"+tool);
        p.download.textContent="Download cloud";
        if(!response.ok){
          p.cardStatus.textContent=response.data.error||"Download failed.";
          await refreshStatus();
          return;
        }
        try {
          const payload=response.data.payload;
          const verified=localSummary(tool,payload);
          if(!verified.ok)throw new Error("The cloud copy did not pass local structure checks.");
          if(tool==="code-lab" && !Array.isArray(payload))throw new Error("Invalid Code Lab project list.");
          if(tool==="data-studio" && (!payload || !Array.isArray(payload.headers)||!Array.isArray(payload.rows)))throw new Error("Invalid Data Studio dataset.");
          if(initialKey!==localKey(tool)||initialAccount!==window.AiraApp?.state?.accountId)throw new Error("Account changed; local data was not modified.");
          localStorage.setItem(initialKey,JSON.stringify(payload));
          cloudItems[tool]={revision:response.data.revision,updated:response.data.updated,bytes:bytes(JSON.stringify(payload))};
          p.cardStatus.textContent="Downloaded cloud revision "+response.data.revision+". Reopen "+cfg.label+" to use this copy.";
        } catch(error) {
          p.cardStatus.textContent=error.message||"Could not restore this cloud copy. Local data was not changed.";
        }
        renderAll();
      };
      Object.keys(LOCAL).forEach(tool=>{
        cardParts[tool].upload.addEventListener("click",()=>uploadTool(tool));
        cardParts[tool].download.addEventListener("click",()=>downloadTool(tool));
      });
      refresh.addEventListener("click",refreshStatus);
      await refreshStatus();
    }
  };
})();