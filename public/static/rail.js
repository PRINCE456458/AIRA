(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const app = window.AiraApp, popup = $("railPopup"), more = $("railMore");
  if (!app || !popup) return;
  const tools = [
    ["hologram","AIRA Avatar","star"], ["team","Team space","folder"],
    ["toolbox","Toolbox","plug"], ["opportunities","Opportunities","wallet"],
    ["image","Images","image"], ["builder","Website builder","home"],
    ["reminders","Scheduled reminders","bell"], ["maps","Maps ↗","search"],
    ["agents","Agents","brain"], ["research","Research","book"],
    ["codelab","Code Lab","pen"], ["memory","Memory","book"],
    ["library","Library","doc"], ["download","Download apps","plug"]
  ];
  const key = "aira.sidebar.v1";
  let chosen = tools.slice(0,4).map(t=>t[0]);
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if(Array.isArray(saved)) chosen = saved;
  } catch {}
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
  function markCurrent() {
    const current = location.hash || "#/chat";
    for(const a of $("sidebar").querySelectorAll(".railRow[href]")) {
      if(a.getAttribute("href")===current) a.setAttribute("aria-current","page");
      else a.removeAttribute("aria-current");
    }
  }
  function renderTools() {
    $("railMain").replaceChildren(); $("railExtra").replaceChildren();
    for(const [id,label,symbol] of tools) {
      const a = element("a",null,"railRow");
      a.href = id==="maps" ? "https://maps.google.com/" : id==="download" ? "/download" : "#/"+id;
      if(id==="maps"){a.target="_blank";a.rel="noopener noreferrer"}
      a.title=label; a.append(icon(symbol),element("span",label));
      $(chosen.includes(id)?"railMain":"railExtra").append(a);
    }
    markCurrent();
  }
  for(const [id,name] of tools) {
    const label=element("label",null,"railRow"), check=element("input");
    check.type="checkbox";check.checked=chosen.includes(id);
    check.onchange=()=>{
      chosen=chosen.filter(x=>x!==id);
      if(check.checked)chosen.push(id);
      try{localStorage.setItem(key,JSON.stringify(chosen))}catch{}
      renderTools();position();
    };
    label.append(check,document.createTextNode(name));$("railPrefs").append(label);
  }
  function position(){
    const r=more.getBoundingClientRect(),edge=$("sidebar").getBoundingClientRect().right;
    const x=innerWidth>=edge+popup.offsetWidth+12 ? edge-5 : innerWidth-popup.offsetWidth-10;
    popup.style.left=Math.max(8,x)+"px";
    popup.style.top=Math.max(8,Math.min(r.top-8,innerHeight-popup.offsetHeight-12))+"px";
  }
  const native=typeof popup.showPopover==="function";
  if(!native)popup.hidden=true;
  function opened(){return native?popup.matches(":popover-open"):!popup.hidden}
  function close(){
    if(opened()){if(native)popup.hidePopover();else popup.hidden=true}
    more.setAttribute("aria-expanded","false");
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
    if(e.key==="Escape"&&opened()){e.stopPropagation();close();more.focus()}
  },true);
  window.addEventListener("resize",()=>{if(opened())position()});
  $("railCustomize").onclick=()=>{
    const prefs=$("railPrefs");
    prefs.hidden=!prefs.hidden;
    $("railCustomize").setAttribute("aria-expanded",String(!prefs.hidden));
    position();if(!prefs.hidden)prefs.querySelector("input").focus();
  };
  document.addEventListener("focusin",e=>{
    if(opened()&&!popup.contains(e.target)&&!more.contains(e.target))close();
  });
  $("sidebar").addEventListener("click",e=>{if(e.target.closest("a"))dismiss()});
  $("newChat").addEventListener("click",()=>{dismiss();location.hash="#/chat"});
  $("railAccount").onclick=()=>{dismiss();$("accountBtn").click()};
  $("railAdd").onclick=()=>{dismiss();$(app.state.user?"projNew":"accountBtn").click()};
  $("railAll").onclick=()=>{dismiss();location.hash="#/chat";$("menuBtn").click()};
  $("railSearch").onclick=()=>{
    const filter=$("railFilter");filter.hidden=!filter.hidden;
    if(filter.hidden)filter.value="";else filter.focus();
    historyList();
  };
  $("railFilter").oninput=historyList;
  function historyList(){
    const s=app.state, list=$("railHistory"), q=$("railFilter").value.trim().toLowerCase();
    const chats=s.user ? s.savedChats : s.hasMessages ? [{id:s.currentChatId,title:s.currentChatTitle}] : [];
    list.replaceChildren();
    for(const c of chats){
      const title=c.title||"New chat";
      if(!title.toLowerCase().includes(q))continue;
      const b=element("button",null,"railRow");
      b.type="button";b.title=title;
      if(c.pinned)b.append(icon("star"));
      b.append(element("span",title));
      if(c.id===s.currentChatId && (!location.hash||location.hash==="#/chat"))b.setAttribute("aria-current","page");
      b.onclick=async ()=>{
        if(s.user!==app.state.user)return;
        dismiss();
        if(c.id!==app.state.currentChatId)await app.openSaved(c.id);
        if(s.user===app.state.user)location.hash="#/chat";
      };
      list.append(b);
    }
    if(!list.childElementCount)list.append(element("p",q?"No matching chats":s.user?"No chats yet":"Sign in to sync chat history","railEmpty"));
    $("railAll").hidden=!s.user;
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
    const s=app.state, name=s.profile.name||"Guest";
    $("railName").textContent=name;$("railInitial").textContent=name.slice(0,1).toUpperCase();
    $("railAccount").title=s.user?"Account settings":"Log in";
    historyList();projectList();
  }
  new MutationObserver(projectList).observe($("projectSel"),{childList:true});
  document.addEventListener("aira:update",refresh);
  window.addEventListener("hashchange",refresh);
  renderTools();refresh();
})();