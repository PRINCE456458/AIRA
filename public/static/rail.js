(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const app = window.AiraApp, popup = $("railPopup"), more = $("railMore");
  if (!app || !popup) return;
  const tools = [
    ["dot","Dot","dot"], ["team","Space","space"],
    ["plugins","Plugins","plug"], ["business","Business","shop"],
    ["image","Images","image"], ["builder","Sites","grid"],
    ["reminders","Scheduled","check"], ["maps","Maps","map"],
    ["agents","Agents","agent"], ["research","Deep research","scope"],
    ["codelab","Codex","code"]
  ];
  const key = "aira.sidebar.v2";
  let chosen = tools.slice(0,4).map(t=>t[0]);
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if(Array.isArray(saved)) chosen = saved.filter(id=>tools.some(t=>t[0]===id));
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
    more.classList.toggle("has-current",Array.from($("railExtra").querySelectorAll("a")).some(a=>a.hash===current));
    for(const a of $("sidebar").querySelectorAll(".railRow[href]")) {
      if(a.getAttribute("href")===current) a.setAttribute("aria-current","page");
      else a.removeAttribute("aria-current");
    }
  }
  function renderTools() {
    $("railMain").replaceChildren(); $("railExtra").replaceChildren();
    for(const [id,label,symbol] of tools) {
      const a = element("a",null,"railRow");
      a.href = id==="team" ? "/spaces" : id==="business" ? "/tracker" : "#/"+id;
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
  $("sidebar").addEventListener("click",e=>{
    const a=e.target.closest("a");
    if(!a)return;
    dismiss();
    // Keep the current conversation in memory when switching between tools.
    if(a.hash.startsWith("#/")){
      e.preventDefault();e.stopPropagation();location.hash=a.hash;
    }
  });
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
    const s=app.state, name=s.profile.name||"Guest";
    $("railName").textContent=name;$("railInitial").textContent=Array.from(name)[0].toUpperCase();
    $("railAccount").title=s.user?"Account settings":"Log in";
    historyList();projectList();
  }
  new MutationObserver(projectList).observe($("projectSel"),{childList:true});
  document.addEventListener("aira:update",refresh);
  window.addEventListener("hashchange",refresh);
  renderTools();refresh();
})();