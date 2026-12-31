(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const app = window.AiraApp, popup = $("railPopup"), more = $("railMore");
  if (!app || !popup) return;
  function element(tag, label, cls) {
    const item = document.createElement(tag);
    if(label) item.textContent = label;
    if(cls) item.className = cls;
    return item;
  }
  function icon(id) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns,"svg"), use = document.createElementNS(ns,"use");
    svg.setAttribute("class","ic"); svg.setAttribute("aria-hidden","true");
    use.setAttribute("href","#i-"+id); svg.append(use); return svg;
  }
  const features=window.AiraFeatures, byId=id=>features.find(f=>f.id===id);
  const ids=placement=>features.filter(f=>f.placement===placement).map(f=>f.id);
  const defaults=()=>({layout:4,pinned:ids("pinned"),hidden:ids("hidden"),recent:[]});
  let prefs=defaults(), owner, ready=false, queue=Promise.resolve(), drag;
  const guestKey="aira.guest.rail.v3";
  async function sync(){
    const account=app.state.user;
    if(owner===account)return;
    owner=account; ready=false; prefs=defaults();close();renderTools();
    let value;
    if(account){
      await queue;
      const r=await window.AiraKit.call("/api/more/rail");
      if(owner!==account)return;
      if(!r.ok){window.AiraKit.toast("Sidebar settings unavailable. Reload to retry.",true);return}
      value=r.data.value;
    }else try{value=JSON.parse(localStorage.getItem(guestKey))}catch{}
    if(value&&["pinned","hidden","recent"].every(k=>Array.isArray(value[k]))){
      prefs.recent=value.recent.filter(byId);
      if(value.layout>=2){
        prefs.pinned=value.pinned.filter(byId);
        prefs.hidden=value.hidden.filter(byId);
        if(value.layout===2 && !prefs.hidden.includes("agents") && !prefs.pinned.includes("agents"))prefs.pinned.push("agents");
        if(value.layout<4 && !prefs.hidden.includes("plugins") && !prefs.pinned.includes("plugins"))prefs.pinned.push("plugins");
      }else{
        // Replace the former defaults once. Keep other deliberate pins and hides.
        const former=["image","library","apps","dot","team","business","agents"];
        prefs.pinned.push(...value.pinned.filter(id=>byId(id)&&!former.includes(id)));
        prefs.hidden=value.hidden.filter(id=>byId(id)&&!["team","business","dot","plugins","builder","reminders","maps"].includes(id));
      }
    }
    ready=true;renderTools();
  }
  function save(){
    if(!ready)return;
    if(!owner){try{localStorage.setItem(guestKey,JSON.stringify(prefs))}catch{}return}
    const account=owner,value=JSON.parse(JSON.stringify(prefs));
    queue=queue.then(async()=>{
      if(app.state.user!==account)return;
      const r=await window.AiraKit.call("/api/more/rail","PUT",{value});
      if(!r.ok)window.AiraKit.toast("Sidebar changes could not be saved.",true);
    });
  }
  function markCurrent(){
    const current=(location.hash||"#/chat").split("/").slice(0,2).join("/");
    more.classList.toggle("has-current",Array.from($("railExtra").querySelectorAll("a")).some(a=>a.hash===current));
    for(const a of $("sidebar").querySelectorAll("a[href]")){
      if(a.hash && (a.hash===location.hash || a.hash===current))a.setAttribute("aria-current","page");
      else a.removeAttribute("aria-current");
    }
  }
  function change(id,action,index){
    if(!ready)return;
    if(action==="reset")prefs=defaults();
    else{
      prefs.pinned=prefs.pinned.filter(x=>x!==id);
      prefs.hidden=prefs.hidden.filter(x=>x!==id);
      if(action==="pin")prefs.pinned.splice(index??prefs.pinned.length,0,id);
      if(action==="hide")prefs.hidden.push(id);
    }
    save();renderTools();if(opened())position();
  }
  function control(text,title,fn){
    const b=element("button",text,"railControl");
    b.type="button";b.title=title;b.setAttribute("aria-label",title);b.onclick=fn;b.disabled=!ready;return b;
  }
  function renderTools(){
    const main=$("railMain"),extra=$("railExtra"),panel=$("railPrefs");
    main.replaceChildren();extra.replaceChildren();panel.replaceChildren();
    const group=!prefs.hidden.includes("projects")&&!prefs.pinned.includes("projects");
    $("railProjects").closest("section").hidden=!group;
    for(const id of [...prefs.pinned,...features.map(f=>f.id).filter(id=>!prefs.pinned.includes(id))]){
      if(prefs.hidden.includes(id)||id==="projects"&&group)continue;
      const f=byId(id),pinned=prefs.pinned.includes(id),row=element("div",null,"railTool");
      if(id==="personalization"&&!pinned&&extra.childElementCount)row.classList.add("railDivider");
      const a=element("a",null,"railRow");
      a.href=f.href;a.title=f.label;a.setAttribute("aria-label",f.label);
      a.append(icon(f.symbol),element("span",f.label));
      if(f.account&&!owner)a.title+=" · Sign in";
      if(f.provider&&window.AiraKit.features()?.[f.provider]===false)a.title+=" · Requires configuration";
      row.append(a);
      if(pinned){
        a.draggable=true;
        a.ondragstart=e=>{drag=id;e.dataTransfer.setData("text/plain",id)};
        a.ondragend=()=>drag=null;
        a.ondragover=e=>{if(drag)e.preventDefault()};
        a.ondrop=e=>{e.preventDefault();if(drag)change(drag,"pin",prefs.pinned.indexOf(id));drag=null};
      }else{
        const b=control("", "Pin "+f.label,()=>{change(id,"pin");more.focus()});
        b.append(icon("pin"));row.append(b);
      }
      (pinned?main:extra).append(row);
    }
    if(prefs.recent.length){
      panel.append(element("p","Recently used","railEmpty"));
      for(const id of prefs.recent){
        if(prefs.hidden.includes(id))continue;
        const a=element("a",byId(id).label,"railRow");a.href=byId(id).href;panel.append(a);
      }
    }
    panel.append(element("p","Pin, reorder or hide","railEmpty"));
    for(const id of [...prefs.pinned,...features.map(f=>f.id).filter(id=>!prefs.pinned.includes(id))]){
      const f=byId(id),idx=prefs.pinned.indexOf(id),hidden=prefs.hidden.includes(id);
      const row=element("div",null,"railTool"),label=element("label",null,"railRow"),check=element("input");
      check.type="checkbox";check.checked=idx>=0;check.disabled=!ready;
      check.onchange=()=>change(id,check.checked?"pin":"show");
      label.append(check,document.createTextNode(f.label));row.append(label);
      if(idx>0)row.append(control("↑","Move up "+f.label,()=>change(id,"pin",idx-1)));
      if(idx>=0&&idx<prefs.pinned.length-1)row.append(control("↓","Move down "+f.label,()=>change(id,"pin",idx+1)));
      row.append(control(hidden?"+":"−",(hidden?"Show ":"Hide ")+f.label,()=>change(id,hidden?"show":"hide")));
      panel.append(row);
    }
    panel.append(control("Restore defaults","Restore defaults",()=>change(null,"reset")));
    markCurrent();
  }
  function position(){
    if(innerWidth<900){popup.style.removeProperty("top");popup.style.removeProperty("left");return}
    const r=more.getBoundingClientRect(),edge=$("sidebar").getBoundingClientRect().right;
    const x=innerWidth>=edge+popup.offsetWidth+12 ? edge+6 : innerWidth-popup.offsetWidth-10;
    popup.style.setProperty("left",Math.max(8,x)+"px","important");
    popup.style.setProperty("top",Math.max(8,Math.min(r.top-8,innerHeight-popup.offsetHeight-12))+"px","important");
  }
  const native=typeof popup.showPopover==="function";
  if(!native)popup.hidden=true;
  function opened(){return native?popup.matches(":popover-open"):!popup.hidden}
  function close(){
    if(opened()){if(native)popup.hidePopover();else popup.hidden=true}
    more.setAttribute("aria-expanded","false");
    $("railPrefs").hidden=true;
    $("railExtra").hidden=false;
    $("railCustomize").setAttribute("aria-expanded","false");
  }
  function dismiss(){
    close();
    if($("shell").classList.contains("side-open"))$("sideScrim").click();
  }
  more.onclick=()=>{
    if(opened()){close();return}
    if(native)popup.showPopover();else popup.hidden=false;
    more.setAttribute("aria-expanded","true");position();
    popup.querySelector("a,button")?.focus({preventScroll:true});
  };
  popup.addEventListener("toggle",()=>more.setAttribute("aria-expanded",String(opened())));
  document.addEventListener("pointerdown",e=>{if(!popup.contains(e.target)&&!more.contains(e.target))close()});
  document.addEventListener("keydown",e=>{
    if(opened()&&["ArrowDown","ArrowUp","Home","End"].includes(e.key)&&!e.target.matches("input")){
      const items=Array.from(popup.querySelectorAll("a,button:not(.railControl)")).filter(a=>a.offsetHeight);
      const i=items.indexOf(document.activeElement);
      e.preventDefault();e.stopPropagation();
      items[e.key==="Home"?0:e.key==="End"?items.length-1:(i+(e.key==="ArrowDown"?1:-1)+items.length)%items.length]?.focus();
    }
    if(e.key==="Escape"&&opened()){e.stopPropagation();close();more.focus()}
  },true);
  window.addEventListener("resize",()=>{if(opened())position()});
  $("railCustomize").onclick=()=>{
    renderTools();
    const prefs=$("railPrefs");
    prefs.hidden=!prefs.hidden;
    $("railExtra").hidden=!prefs.hidden;popup.scrollTop=0;
    $("railCustomize").setAttribute("aria-expanded",String(!prefs.hidden));
    position();if(!prefs.hidden)prefs.querySelector("input").focus();
  };
  document.addEventListener("focusin",e=>{
    if(opened()&&!popup.contains(e.target)&&!more.contains(e.target))close();
  });
  $("sidebar").addEventListener("click",e=>{
    const a=e.target.closest("a");
    if(!a||e.metaKey||e.ctrlKey||e.shiftKey)return;
    const feature=features.find(f=>f.href===a.getAttribute("href"));
    if(feature&&ready){
      prefs.recent=[feature.id,...prefs.recent.filter(id=>id!==feature.id)].slice(0,4);
      save();
    }
    dismiss();
    // Keep the current conversation in memory when switching between tools.
    if(a.hash.startsWith("#/")){
      e.preventDefault();e.stopPropagation();location.hash=a.hash;
    }
  });
  $("newChat").addEventListener("click",()=>{dismiss();location.hash="#/chat"});
  const accountTrigger=$("railAccount"),accountMenu=$("railAccountMenu");
  const accountNative=typeof accountMenu?.showPopover==="function";
  if(accountMenu&&!accountNative)accountMenu.hidden=true;
  const accountOpen=()=>accountMenu&&(accountNative?accountMenu.matches(":popover-open"):!accountMenu.hidden);
  function closeAccount(restore=false){
    if(!accountOpen())return;
    if(accountNative)accountMenu.hidePopover();else accountMenu.hidden=true;
    accountTrigger.setAttribute("aria-expanded","false");
    if(restore)accountTrigger.focus({preventScroll:true});
  }
  function openAccount(){
    if(!accountMenu||!app.state.user){dismiss();$("accountBtn").click();return}
    if(accountOpen()){closeAccount(true);return}
    close();
    $("railMenuName").textContent=(app.state.profile.name||"Your")+" workspace";
    $("railMenuInitial").textContent=Array.from(app.state.profile.name||"A")[0].toUpperCase();
    if(accountNative)accountMenu.showPopover();else accountMenu.hidden=false;
    const b=accountTrigger.getBoundingClientRect();
    accountMenu.style.left=Math.max(8,Math.min(b.left,window.innerWidth-accountMenu.offsetWidth-8))+"px";
    accountMenu.style.top=Math.max(8,b.top-accountMenu.offsetHeight-8)+"px";
    accountTrigger.setAttribute("aria-expanded","true");
    accountMenu.querySelector("a,button")?.focus({preventScroll:true});
  }
  $("railAccount").onclick=openAccount;
  accountMenu?.addEventListener("click",e=>{if(e.target.closest("a")){closeAccount();dismiss()}});
  $("railProfileAction")?.addEventListener("click",()=>{closeAccount();dismiss();$("accountBtn").click()});
  $("railLogoutAction")?.addEventListener("click",()=>{closeAccount();dismiss();$("accountBtn").click();$("logoutBtn").click()});
  document.addEventListener("pointerdown",e=>{if(accountOpen()&&!accountMenu.contains(e.target)&&!accountTrigger.contains(e.target))closeAccount()});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&accountOpen()){e.preventDefault();closeAccount(true)}});
  window.addEventListener("resize",()=>closeAccount());
  $("railAdd").onclick=()=>{dismiss();$(app.state.user?"projNew":"accountBtn").click()};
  $("railAll").onclick=()=>{dismiss();location.hash="#/chat";$("menuBtn").click()};
  $("railSearch").onclick=()=>{
    if($("shell").classList.contains("collapsed"))$("collapseBtn").click();
    const filter=$("railFilter");filter.hidden=!filter.hidden;
    $("railSearch").setAttribute("aria-expanded",String(!filter.hidden));
    if(filter.hidden)filter.value="";else filter.focus();
    historyList();
  };
  $("railFilter").oninput=historyList;
  $("railFilter").onkeydown=e=>{
    if(e.key==="Escape"){$("railSearch").click();$("railSearch").focus()}
    if(e.key==="Enter")$("railHistory").querySelector("button")?.click();
  };
  function historyList(){
    const s=app.state, list=$("railHistory"), q=$("railFilter").value.trim().toLowerCase();
    const chats=s.user ? s.savedChats : !s.temporary && s.hasMessages ? [{id:s.currentChatId,title:s.currentChatTitle}] : [];
    list.replaceChildren();
    let group="";
    const day=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;
    for(const c of chats){
      const title=c.title||"New chat";
      if(!title.toLowerCase().includes(q))continue;
      const b=element("button",null,"railRow");
      b.type="button";b.title=title;
      if(c.updated){
        const days=day(new Date())-day(new Date(c.updated*1000));
        const label=c.pinned?"Pinned":days<=0?"Today":days===1?"Yesterday":days<7?"Previous 7 days":days<30?"Previous 30 days":"Older";
        if(group!==label)list.append(element("p",group=label,"talkDate"));
      }
      if(c.pinned)b.append(icon("star"));
      b.append(element("span",title));
      if(c.id===s.currentChatId && (!location.hash||location.hash==="#/chat"))b.setAttribute("aria-current","page");
      b.onclick=async ()=>{
        if(s.user!==app.state.user)return;
        if(!$("railFilter").hidden)$("railSearch").click();
        dismiss();
        if(c.id!==app.state.currentChatId)await app.openSaved(c.id);
        if(s.user===app.state.user)location.hash="#/chat";
      };
      list.append(b);
    }
    if(!list.childElementCount)list.append(element("p",q?"No matching chats":s.user?"No chats yet":"Sign in to sync chat history","railEmpty"));
    $("railAll").hidden=!s.user || !chats.length;
  }
  function projectList(){
    const list=$("railProjects");list.replaceChildren();
    if(app.state.user)for(const opt of $("projectSel").options){
      if(!/^[a-f0-9]{16}$/.test(opt.value))continue;
      const a=element("a",null,"railRow");
      a.href="#/projects/"+opt.value;a.title=opt.textContent;
      a.append(icon("folder"),element("span",opt.textContent));list.append(a);
    }
    if(!list.childElementCount)list.append(element("p",app.state.user?"No projects":"Sign in to view projects","railEmpty"));
    markCurrent();
  }
  function refresh(){
    sync();
    const s=app.state, name=s.profile.name||"Guest";
    if(!s.user)closeAccount();
    $("railName").textContent=name;$("railInitial").textContent=Array.from(name)[0].toUpperCase();
    $("railAccount").title=s.user?"Account settings":"Log in";
    historyList();projectList();
  }
  new MutationObserver(projectList).observe($("projectSel"),{childList:true});
  document.addEventListener("aira:update",refresh);
  window.addEventListener("hashchange",refresh);
  renderTools();refresh();
})();