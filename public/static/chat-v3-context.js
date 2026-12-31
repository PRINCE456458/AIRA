/* Optional branch-specific context UI; no raw records in local storage. */
(() => {
  "use strict";
  const K=window.AiraKit,{el,button,input,textarea,status,say,field,call,select}=K;
  let adapter=null,control=null,dialog=null,owner=null,current=null,view=null,receipt=null,loadSeq=0;
  const fallback={getState:()=>window.AiraApp?.state,openSaved:id=>window.AiraApp.openSaved(id),refreshChats:()=>window.AiraApp.refreshChats()};
  function state(){return (adapter||fallback).getState()}
  function usable(s=state()){return !!s?.user&&!s.temporary&&!!s.currentChatId}
  function key(s){return "aira.v3.context.enabled."+s.accountId+"."+s.currentChatId}
  function enabled(s=state()){
    if(!usable(s))return false;
    try{return localStorage.getItem(key(s))==="1"}catch{return false}
  }
  function setEnabled(flag,s=state()){
    if(!usable(s))return;
    try{if(flag)localStorage.setItem(key(s),"1");else localStorage.removeItem(key(s))}catch{K.toast("Local opt-in could not be saved.",true)}
    syncButton();
  }
  function live(){const s=state();return !!dialog?.open&&usable(s)&&s.accountId===owner&&s.currentChatId===current}
  function syncButton(){
    const s=state();
    if(!control)return;
    control.hidden=!usable(s);control.disabled=!!s?.busy;
    control.setAttribute("aria-pressed",String(enabled(s)));
    control.textContent=enabled(s)?"Context on":"Context";
    if(dialog?.open&&!live())dialog.close();
  }
  function setReceipt(value,chatId=state()?.currentChatId){
    const s=state();
    if(!usable(s)||s.currentChatId!==chatId)return;
    receipt={owner:s.accountId,chat:chatId,value};if(live()&&view)drawReceipt(view.receipt);
  }
  function drawReceipt(box){
    box.replaceChildren();
    box.append(el("h3","","Last supplied context"));
    if(!receipt||receipt.owner!==owner||receipt.chat!==current){box.append(el("p","muted","No context receipt for this chat yet."));return}
    const val=receipt.value||{};
    for(const r of Array.isArray(val.records)?val.records:[]){
      const desc=[r.kind,r.index==null?"":"message "+(r.index+1),r.id?String(r.id).slice(0,10):"",typeof r.characters==="number"?r.characters+" characters":""].filter(Boolean).join(" · ");
      box.append(el("p","",desc));
    }
    for(const r of Array.isArray(val.omitted)?val.omitted:[]){
      box.append(el("p","muted",String(r.kind||"Context")+" not supplied: "+String(r.reason||"unavailable").replaceAll("_"," ")));
    }
    if(!(val.records?.length||val.omitted?.length))box.append(el("p","muted","No records supplied."));
  }
  function originalOffset(raw,offset){
    let displayed=0,points=0;
    const chars=[...raw];
    for(let i=0;i<chars.length;i++){
      if(displayed===offset)return points;
      const c=chars[i];let width=c.length;
      if(c==="\r"&&chars[i+1]==="\n"){i++;points++;width=1}
      displayed+=width;points++;
      if(displayed>offset)return null;
    }
    return displayed===offset?points:null;
  }
  function open(){
    const s=state();if(!usable(s)||s.busy)return;
    if(!dialog){
      dialog=el("dialog","chat-v3-context-dialog");dialog.setAttribute("aria-label","Branch context");
      document.body.append(dialog);dialog.addEventListener("close",()=>{loadSeq++;view=null;dialog.replaceChildren()});
    }
    owner=s.accountId;current=s.currentChatId;dialog.replaceChildren();dialog.showModal();
    const title=el("header","ctx-heading");title.append(el("h2","","Branch context"),button("Close","ghost",()=>dialog.close()));
    const checkbox=input("checkbox"),opt=el("label","ctx-opt");checkbox.checked=enabled(s);opt.append(checkbox,document.createTextNode(" Use saved branch context when sending"));
    checkbox.onchange=()=>setEnabled(checkbox.checked,s);
    const msg=status(),body=el("section","ctx-body"),receiptBox=el("section","ctx-receipt");
    dialog.append(title,opt,el("p","muted","Pins and quotes are private to the selected saved conversation. Latest explicit corrections override conflicting pins. Temporary chats never use this context."),msg,body,receiptBox);
    view={msg,body,receipt:receiptBox,checkbox};drawReceipt(receiptBox);refresh();
  }
  async function refresh(){
    if(!live())return;
    const seq=++loadSeq;say(view.msg,"Loading context…");
    const r=await call("/api/chat-v3/context/"+current);
    if(!live()||seq!==loadSeq)return;
    if(!r.ok){view.body.replaceChildren();say(view.msg,r.data.error||"Save this conversation and refresh before using branch context.",true);view.body.append(button("Retry","ghost",refresh));return}
    say(view.msg,"");render(r.data);
  }
  function render(model){
    if(!live())return;
    const body=view.body,msg=view.msg;body.replaceChildren();let pending=false;
    const actions=[];
    function action(label,fn,cls="ghost"){const b=button(label,cls,fn);actions.push(b);return b}
    async function update(actionName,extra={},enable=false){
      if(!live()||pending)return;
      pending=true;actions.forEach(b=>b.disabled=true);say(msg,"Saving context…");
      const r=await call("/api/chat-v3/context/"+current,"POST",{version:model.version,action:actionName,...extra});
      if(!live())return;
      pending=false;actions.forEach(b=>b.disabled=false);
      if(!r.ok){say(msg,r.data.error||"Could not save. Refresh before trying again.",true);return}
      if(enable){setEnabled(true);view.checkbox.checked=true}
      say(msg,"Saved.");render(r.data);
    }
    async function switchTo(id){
      if(!live()||state()?.busy)return;
      const draft=document.querySelector("#input")?.value;
      if(draft&&!confirm("Switching chats may clear the current unsent draft. Continue?"))return;
      dialog.close();await (adapter||fallback).openSaved(id);(adapter||fallback).refreshChats?.();
    }
    const branch=el("section","ctx-section");
    branch.append(el("h3","","Branches"),el("p","muted",model.branch?"Forked at message "+(model.branch.index+1):"This is the original branch."));
    for(const b of model.related||[])branch.append(action((b.relation==="parent"?"Parent: ":"Branch: ")+b.title,()=>switchTo(b.chat_id)));
    body.append(branch);
    const pins=el("section","ctx-section");pins.append(el("h3","","Pinned context"));
    for(const p of model.pins||[]){const line=el("div","ctx-record");line.append(el("p","",p.text),action("Remove pin",()=>update("remove_pin",{id:p.id})));pins.append(line)}
    const text=textarea(3,{maxlength:1200,placeholder:"A constraint, preference or exact fact", "aria-label":"Pin text"});
    pins.append(field("Pin an instruction or fact",text),action("Pin & use in chat",()=>{if(!text.value.trim())return say(msg,"Enter pin text.",true);update("pin",{text:text.value},true)},"primary"));
    body.append(pins);
    const quotes=el("section","ctx-section");quotes.append(el("h3","","Revision-bound quotes"));
    for(const q of model.quotes||[]){
      const line=el("div","ctx-record");line.append(el("p","",q.available?"Message "+(q.index+1)+" · "+(q.end-q.start)+" characters":"Stale quote, will not be supplied"),
        action("Jump to message",()=>jump(q.index)),action("Remove quote",()=>update("remove_quote",{id:q.id})));quotes.append(line)
    }
    const messages=Array.isArray(model.messages)?model.messages:[];
    const choice=select(messages.map(m=>[String(m.index),"Message "+(m.index+1)+" · "+m.role]),messages.length?String(messages.length-1):undefined);
    const preview=textarea(5,{"aria-label":"Exact message preview"});preview.readOnly=true;
    let selected=null,requestSeq=0;
    async function loadMessage(){
      if(!live()||!messages.length)return;
      const m=messages.find(x=>x.index===Number(choice.value));selected=null;preview.value="";const seq=++requestSeq;
      const r=await call("/api/chat-v3/context/"+current+"/message?index="+m.index+"&revision="+encodeURIComponent(m.revision));
      if(!live()||seq!==requestSeq)return;
      if(!r.ok){say(msg,r.data.error||"Message changed. Refresh.",true);return}
      selected=r.data;preview.value=r.data.content;say(msg,"Choose text, or quote the full message if it fits.");
    }
    choice.onchange=loadMessage;
    quotes.append(field("Select a saved message",choice),action("Preview exact revision",loadMessage),preview,action("Quote selected text",()=>{
      if(!selected)return say(msg,"Preview a saved message first.",true);
      const a=preview.selectionStart,b=preview.selectionEnd;
      const raw=selected.content;
      const start=a===b?0:originalOffset(raw,a),end=a===b?[...raw].length:originalOffset(raw,b);
      if(start===null||end===null)return say(msg,"Choose full characters, not part of a Unicode character.",true);
      update("quote",{index:selected.index,revision:selected.revision,start,end},true)
    },"primary"),action("Fork from selected message",async()=>{
      if(!selected||pending||!live())return say(msg,"Preview the message to fork first.",true);
      if(document.querySelector("#input")?.value&&!confirm("Create and switch to a new branch? The unsent draft may be cleared."))return;
      pending=true;actions.forEach(b=>b.disabled=true);
      const old=state(),wasEnabled=enabled(old);
      const r=await call("/api/chat-v3/context/"+current+"/fork","POST",{version:model.version,index:selected.index,revision:selected.revision});
      if(!live())return;
      pending=false;actions.forEach(b=>b.disabled=false);
      if(!r.ok)return say(msg,r.data.error||"Could not create branch.",true);
      if(wasEnabled)setEnabled(true,{...old,currentChatId:r.data.chat_id});
      dialog.close();await (adapter||fallback).openSaved(r.data.chat_id);(adapter||fallback).refreshChats?.();
    }));
    function jump(index){if(!live())return;dialog.close();document.querySelectorAll("#chat .msg:not([data-unsent]), #view-chat .msg:not([data-unsent])")[index]?.scrollIntoView({behavior:"smooth",block:"center"})}
    body.append(quotes);
    const task=el("section","ctx-section"),goal=input("text",{maxlength:320,placeholder:"What is the active task?"}),next=input("text",{maxlength:320,placeholder:"Next action to take"}),guided=input("checkbox");
    task.append(el("h3","","Active task / guided learning"));
    if(model.task){goal.value=model.task.goal;next.value=model.task.next_step;guided.checked=model.task.guided}
    const gl=el("label","ctx-opt");gl.append(guided,document.createTextNode("Give one step at a time"));
    task.append(field("Active task",goal),field("Next step",next),gl,action("Save active task",()=>update("task",{goal:goal.value,next_step:next.value,guided:guided.checked},true),"primary"));
    if(model.task)task.append(action("Clear active task",()=>update("clear_task")));
    body.append(task);
    const pendingChoice=el("section","ctx-section");pendingChoice.append(el("h3","","Pending two-way choice"),el("p","muted","Select and preview an assistant message containing the two exact options above, then enter its labels here."));
    const first=input("text",{maxlength:100,placeholder:"Option A"}),second=input("text",{maxlength:100,placeholder:"Option B"});
    if(model.choice){first.value=model.choice.options[0];second.value=model.choice.options[1]}
    pendingChoice.append(field("Option A",first),field("Option B",second),action("Save pending choice",()=>{
      if(!selected)return say(msg,"Preview the assistant message first.",true);
      update("choice",{index:selected.index,revision:selected.revision,options:[first.value,second.value]},true)
    },"primary"));
    if(model.choice)pendingChoice.append(action("Clear pending choice",()=>update("clear_choice")));
    body.append(pendingChoice,action("Refresh context",refresh),action("Clear all context records",()=>{if(confirm("Remove all pins, quotes, task and pending choice from this branch?"))update("clear")}));
  }
  function mount(host,adaptor=fallback){
    adapter=adaptor;
    if(!host||control)return control;
    control=button("Context","ghost",open);control.classList.add("chat-v3-context-button");control.setAttribute("aria-label","Manage branch context");host.append(control);syncButton();
    document.addEventListener("aira:update",syncButton);
    return control;
  }
  window.AiraV3Context={mount,enabled,setReceipt,open};
})();
