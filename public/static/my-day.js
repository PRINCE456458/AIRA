// My day uses the signed-in user's existing organizer. No chat transcript or model request.
(() => {
  "use strict";
  const {day,clock,shift,range,calendarFile,categories}=window.AiraDayIntent;
  const state=()=>window.AiraApp.state, today=()=>day(new Date());
  const label={task:"Task",reminder:"Reminder",event:"Event",expense:"Expense"};
  const periods={today:"Today",yesterday:"Yesterday",week:"This week",month:"This month"};
  const dateLabel=date=>new Date(date+"T12:00").toLocaleDateString("en-IN",{weekday:"short",day:"numeric",month:"short",year:"numeric"});
  const money=paise=>(paise/100).toLocaleString("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:0,maximumFractionDigits:2});
  const node=(tag,text="",cls="")=>{
    const el=document.createElement(tag);
    if(text!=="")el.textContent=text;
    if(cls)el.className=cls;
    return el;
  };
  const button=(text,fn,cls="")=>{
    const b=node("button",text,cls);
    b.type="button";b.onclick=fn;return b;
  };
  const dialog=node("dialog"), heading=node("h2"), body=node("div","","dayBody");
  const close=button("×",()=>dialog.close(),"dayClose");
  close.setAttribute("aria-label","Close My day");
  dialog.id="airaDay";heading.id="dayTitle";dialog.setAttribute("aria-labelledby",heading.id);
  const bar=node("div","","dayBar");
  bar.append(heading,close);dialog.append(bar,body);document.body.append(dialog);
  let owner,chat,original,view=0,download="",writing=false,temporary;
  function current(token){
    return dialog.open && token===view && owner===state().accountId &&
      chat===state().currentChatId && temporary===state().temporary;
  }
  function clearDownload(){
    if(download)URL.revokeObjectURL(download);
    download="";
  }
  function clearInput(){
    const input=document.getElementById("input");
    if(original && input.value===original){
      input.value="";
      input.dispatchEvent(new Event("input",{bubbles:true}));
    }
    original="";
  }
  function reset(title){
    ++view;clearDownload();heading.textContent=title;body.replaceChildren();
    writing=false;close.disabled=false;dialog.scrollTop=0;
    if(!dialog.open)dialog.showModal();
    return view;
  }
  dialog.addEventListener("cancel",event=>{if(writing)event.preventDefault()});
  dialog.addEventListener("close",()=>{
    if(dialog.open)return;
    ++view;clearDownload();body.replaceChildren();owner=null;original="";
  });
  document.addEventListener("aira:update",()=>{if(dialog.open&&!current(view))dialog.close()});
  window.addEventListener("hashchange",()=>{if(dialog.open)dialog.close()});
  window.addEventListener("pagehide",()=>{if(dialog.open)dialog.close()});
  async function api(path,method="GET",payload){
    const signal=AbortSignal.timeout(18000);
    const response=await fetch("/api/"+path,{method,cache:"no-store",credentials:"same-origin",signal,
      headers:{"X-Aira-Owner":String(owner),...(payload?{"Content-Type":"application/json"}:{})},
      body:payload?JSON.stringify(payload):undefined});
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||"Unavailable");
    return data;
  }
  const hint=text=>node("p",text,"dayHint");
  function status(){
    const el=node("p","","dayStatus");
    el.setAttribute("role","status");return el;
  }
  function row(title,detail,amount){
    const line=node("div","","dayRow"), copy=node("div");
    copy.append(node("strong",title),node("small",detail));
    line.append(copy);
    if(amount!==undefined)line.append(node("strong",money(amount)));
    return line;
  }
  function tabs(options,active,onClick){
    const group=node("div","","dayTabs");
    for(const [key,title] of Object.entries(options)){
      const b=button(title,()=>onClick(key));
      b.setAttribute("aria-pressed",String(active===key));group.append(b);
    }
    return group;
  }
  function addControls(date){
    const actions=node("div","","dayActions");
    for(const [kind,name] of Object.entries(label)){
      actions.append(button("+ "+name,()=>edit({kind,date:kind==="expense"?today():date})));
    }
    return actions;
  }
  async function agenda(date){
    const token=reset("My day"), now=today();
    const options={[now]:"Today",[shift(now,1)]:"Tomorrow"};
    if(!options[date])options[date]=date;
    const tasks=node("section"),events=node("section"),notice=status();
    notice.textContent="Reading your schedule…";
    const nav=tabs(options,date,agenda);
    nav.append(button("Spending",()=>ledger("month")));
    body.append(nav,node("p",dateLabel(date),"dayDate"),addControls(date),notice,events,tasks,
      hint("Try “Kal shaam 7 baje maths ki yaad dilana” or “Aaj lunch pe ₹120 kharch hue” in chat."));
    const [t,e]=await Promise.allSettled([api("tasks"),api("calendar/events?from="+date+"&to="+date)]);
    if(!current(token))return;
    notice.textContent="";
    events.append(node("h3","Calendar"));
    const list=e.value?.events;
    if(!Array.isArray(list))events.append(hint("Couldn’t load your calendar. Refresh and try again."));
    else if(!list.length)events.append(hint("No events planned."));
    else for(const item of list){
      const start=item.start_at.startsWith(date)?item.start_at.slice(11):"Earlier";
      const end=item.end_at.startsWith(date)?item.end_at.slice(11):"Next day";
      events.append(row(item.title,item.all_day?"All day":start+" – "+end));
    }
    tasks.append(node("h3","Tasks & reminders"));
    if(!Array.isArray(t.value?.tasks))tasks.append(hint("Couldn’t load your tasks. Refresh and try again."));
    else {
      const items=t.value.tasks.filter(item=>item.done?item.due.startsWith(date):(!item.due||item.due.slice(0,10)===date||(date===now&&item.due.slice(0,10)<now)));
      if(!items.length)tasks.append(hint("No tasks due. Add a task or reminder above."));
      for(const item of items){
        const due=item.due||"";
        const when=!due?"No deadline":due.startsWith(date)?(due.slice(11)||"Any time"):"Overdue · "+due.replace("T"," ");
        const line=row(item.title,label[item.kind]+" · "+when);
        const mark=node("input");mark.type="checkbox";mark.checked=item.done;
        mark.setAttribute("aria-label",item.title);
        line.prepend(mark);line.classList.toggle("dayDone",item.done);
        mark.onchange=async()=>{
          const done=mark.checked;
          mark.disabled=true;notice.textContent="";
          try{
            const result=await api("tasks/"+encodeURIComponent(item.id),"PATCH",{done});
            if(!result.ok)throw Error();
            if(current(token)){item.done=done;line.classList.toggle("dayDone",done)}
          }catch{
            mark.checked=item.done;notice.textContent="Couldn’t confirm this change. Refresh to check the task.";
          }finally{mark.disabled=false}
        };
        tasks.append(line);
      }
    }
    if(t.value?.tasks&&list)clearInput();
  }
  async function ledger(period,specific){
    const token=reset("Spending"),[start,end]=specific?[specific,specific]:range(period,today());
    const notice=status();
    body.append(tabs(periods,specific?null:period,ledger),notice);
    notice.textContent="Adding up your expenses…";
    try{
      const months=[...new Set([start.slice(0,7),end.slice(0,7)])];
      const data=await Promise.all(months.map(m=>api("expenses?month="+m)));
      if(!current(token))return;
      const entries=data.flatMap(x=>x.expenses).filter(x=>x.day>=start&&x.day<=end).sort((a,b)=>b.day.localeCompare(a.day));
      const totals=new Map();let total=0;
      for(const x of entries){
        const amount=Math.round(x.amount*100);
        total+=amount;totals.set(x.category,(totals.get(x.category)||0)+amount);
      }
      notice.textContent="";
      body.append(node("strong",money(total),"dayTotal"),hint(start===end?dateLabel(start):dateLabel(start)+" – "+dateLabel(end)));
      const actions=node("div","","dayActions");
      actions.append(button("+ Expense",()=>edit({kind:"expense",date:end})),button("My day",()=>agenda(today())));
      body.append(actions);
      if(!entries.length)body.append(hint("No expenses logged for this period."));
      else {
        body.append(node("h3","By category"));
        for(const [key,value] of [...totals].sort((a,b)=>b[1]-a[1]))body.append(row(key,"",value));
        body.append(node("h3","Recent entries"));
        for(const x of entries.slice(0,10))body.append(row(x.note||x.category,x.day+" · "+x.category,Math.round(x.amount*100)));
      }
      clearInput();
    }catch{
      if(current(token)){
        notice.textContent="Couldn’t load the full period. No total shown.";
        body.append(button("Try again",()=>ledger(period,specific)));
      }
    }
  }
  function field(host,name,title,type,value,props={}){
    const wrap=node("label",title);
    const el=node(Array.isArray(type)?"select":"input");
    if(Array.isArray(type))for(const option of type)el.append(new Option(option,option));
    else el.type=type;
    Object.assign(el,{name,required:true,...props});el.value=value??"";
    wrap.append(el);host.append(wrap);return el;
  }
  const alertNote="AIRA checks reminders while the tab is open and visible. For phone alerts, import the calendar file and enable calendar notifications.";
  function edit(command){
    const {kind,title,date,time,amount,category}=command;
    const token=reset("New "+kind), expense=kind==="expense", timed=kind==="reminder"||kind==="event";
    const form=node("form"), notice=status(), fields=node("div","","dayGrid");
    const name=field(form,"title",expense?"Note (optional)":"What’s planned?","text",title,{maxLength:expense?100:120,required:!expense});
    const when=field(fields,"day",kind==="task"?"Due date (optional)":"Date","date",date,{required:kind!=="task",min:"1900-01-01",max:expense?today():"9999-12-31"});
    const at=expense?null:field(fields,"time",kind==="task"?"Time (optional)":"Time","time",time,{required:timed});
    const length=kind==="event"?field(fields,"length","Minutes","number",60,{min:1,max:1440}):null;
    const cost=expense?field(fields,"amount","Amount (₹)","number",amount,{min:"0.01",max:10000000,step:"0.01"}):null;
    const type=expense?field(fields,"category","Category",categories,category||"Other"):null;
    form.append(fields);
    if(command.unclearTime)form.append(hint("Please confirm the time for “"+command.unclearTime+"”."));
    if(timed)form.append(hint("Local time · "+Intl.DateTimeFormat().resolvedOptions().timeZone+" · One time only"));
    if(kind==="reminder")form.append(hint(alertNote));
    if(kind==="event")form.append(hint("Saved to your AIRA calendar. No invitations will be sent."));
    if(expense)form.append(hint("This logs an expense in AIRA. No payment will be made."));
    const actions=node("div","","dayActions"),save=node("button","Save "+kind,"dayPrimary");
    save.type="submit";actions.append(button("Cancel",()=>dialog.close()),save);
    form.append(notice,actions);body.append(form);
    form.onsubmit=async e=>{
      e.preventDefault();
      if(!current(token)||writing)return;
      const text=name.value.trim(),d=when.value,t=at?.value;
      if((!expense&&!text)||text.length>name.maxLength){notice.textContent="Check the title length and try again.";return}
      if(t&&!d){notice.textContent="Choose a date for this time.";return}
      const due=d+(t?"T"+t:""),start=t?new Date(due):null;
      if(t&&(!Number.isFinite(+start)||day(start)!==d||clock(start)!==t)){notice.textContent="Choose a valid local time.";return}
      if(kind==="reminder"&&start<=new Date()){notice.textContent="Choose a future date and time.";return}
      const end=timed?new Date(start.getTime()+Number(length?.value||10)*60000):null;
      const path=expense?"expenses":kind==="event"?"calendar/events":"tasks";
      const payload=expense?{amount:cost.valueAsNumber,category:type.value,note:text,day:d}:
        kind==="event"?{title:text,start_at:due,end_at:day(end)+"T"+clock(end),category:"personal",all_day:false}:
        {title:text,kind,due,priority:1};
      writing=true;close.disabled=true;notice.textContent="Saving…";
      for(const el of form.elements)el.disabled=true;
      try{
        const data=await api(path,"POST",payload);
        if(!current(token))return;
        const id=expense?data.id:kind==="event"?data.event?.id:data.task?.id;
        if(!id)throw Error();
        clearInput();
        reset(label[kind]+" saved");
        body.append(row(text||payload.category,due.replace("T"," ")||"No deadline",expense?Math.round(payload.amount*100):undefined));
        if(timed){
          const file=calendarFile(kind+"-"+id,text,start,end,kind==="reminder");
          download=URL.createObjectURL(new Blob([file],{type:"text/calendar;charset=utf-8"}));
          const a=node("a","Download calendar file (.ics)");
          a.href=download;a.download="aira-"+kind+".ics";body.append(a);
          if(kind==="reminder")body.append(hint(alertNote));
        }
        const next=node("div","","dayActions");
        next.append(button(expense?"Spending":"View day",()=>expense?ledger("today",d===today()?null:d):agenda(d||today())),
          button("Done",()=>dialog.close(),"dayPrimary"));
        body.append(next);close.focus();
      }catch{
        if(!current(token))return;
        writing=false;close.disabled=false;
        for(const el of form.elements)el.disabled=false;
        notice.textContent="Save unconfirmed. Check your account and saved entries before retrying.";
      }
    };
  }
  function open(command={kind:"day",date:today()},draft=""){
    if(dialog.open)return;
    const s=state();
    owner=s.accountId;chat=s.currentChatId;original=draft;temporary=s.temporary;
    if(!owner||temporary){
      reset("My day");
      body.append(hint(temporary?"Leave temporary chat to use your organizer.":"Sign in to manage your private tasks, calendar and spending."));
      if(!temporary){const a=node("a","Log in");a.href="/login";body.append(a)}
    }else if(command.kind==="day")agenda(command.date);
    else if(command.kind==="ledger")ledger(command.period);
    else if(Object.hasOwn(label,command.kind))edit(command);
  }
  window.AiraDay={open};
})();
