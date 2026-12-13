(() => {
  "use strict";

  const K = window.AiraKit;
  const V = window.AiraViews = window.AiraViews || {};
  const CATEGORIES = {
    study:{label:"Study",tone:"study"},
    personal:{label:"Personal",tone:"personal"},
    work:{label:"Work",tone:"work"},
    other:{label:"Other",tone:"other"}
  };
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const pad = n => String(n).padStart(2,"0");
  const dayKey = date => date.getFullYear()+"-"+pad(date.getMonth()+1)+"-"+pad(date.getDate());
  const parseDay = value => {
    const [y,m,d]=String(value).slice(0,10).split("-").map(Number);
    return new Date(y,(m||1)-1,d||1,12,0,0,0);
  };
  const addDays = (date, amount) => {
    const next = new Date(date.getFullYear(),date.getMonth(),date.getDate(),12);
    next.setDate(next.getDate()+amount);
    return next;
  };
  const startOfWeek = date => {
    const day = (date.getDay()+6)%7;
    return addDays(date,-day);
  };
  const startOfMonthGrid = date => startOfWeek(new Date(date.getFullYear(),date.getMonth(),1,12));
  const endOfMonth = date => new Date(date.getFullYear(),date.getMonth()+1,0,12);
  const localDateTime = (date,hour,minute) => dayKey(date)+"T"+pad(hour)+":"+pad(minute);
  const nowRounded = () => {
    const now=new Date();
    now.setSeconds(0,0);
    now.setMinutes(Math.ceil(now.getMinutes()/15)*15);
    return now;
  };
  const humanDate = value => parseDay(value).toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  const timeText = value => {
    const m=String(value||"").match(/T(\d{2}):(\d{2})/);
    if(!m)return "";
    const d=new Date(2000,0,1,Number(m[1]),Number(m[2]));
    return d.toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"});
  };
  const escapeIcs = value => String(value||"").replace(/\\/g,"\\\\").replace(/\r?\n/g,"\\n").replace(/,/g,"\\,").replace(/;/g,"\\;");
  const dateIcs = value => String(value).slice(0,10).replace(/-/g,"");
  const dateTimeIcs = value => String(value).slice(0,16).replace(/[-:]/g,"")+ "00";
  const addIsoDay = value => dayKey(addDays(parseDay(value),1));
  async function call(path,method,body){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),25000);
    try{
      const response=await fetch(path,{
        method:method||"GET",credentials:"same-origin",cache:"no-store",signal:controller.signal,
        headers:{Accept:"application/json",...(body!==undefined?{"Content-Type":"application/json"}:{})},
        body:body!==undefined?JSON.stringify(body):undefined
      });
      const data=await response.json().catch(()=>({}));
      return {ok:response.ok,status:response.status,data};
    }catch(error){
      return {ok:false,status:error&&error.name==="AbortError"?408:0,data:{error:error&&error.name==="AbortError"?"Calendar request timed out. Try again.":"Could not reach AIRA. Check your internet connection."}};
    }finally{clearTimeout(timer);}
  }

  V.calendar = {
    mount(){},
    async show(root){
      root.replaceChildren();
      root.className="view page-wrap aira-calendar-view";
      if(!K.user()) return K.needLogin(root,"Log in to use AIRA Calendar");

      let cursor=new Date();cursor=new Date(cursor.getFullYear(),cursor.getMonth(),1,12);
      let selected=dayKey(new Date());
      let mode="month";
      let tasks=[];
      let events=[];
      let editing=null;
      let loading=false;

      const head=el("div","page-head");
      const headTitle=el("h2","","AIRA Calendar");
      const headText=el("p","muted","One calendar for your tasks, reminders, study plans and personal events.");
      head.append(headTitle,headText);
      root.appendChild(head);

      const toolbar=el("section","cal-toolbar");
      const left=el("div","cal-toolbar-left");
      const todayBtn=K.button("Today","ghost cal-today",()=>{const now=new Date();cursor=new Date(now.getFullYear(),now.getMonth(),1,12);selected=dayKey(now);load();});
      const prevBtn=K.button("‹","ghost cal-arrow",()=>move(-1));
      const nextBtn=K.button("›","ghost cal-arrow",()=>move(1));
      const period=el("strong","cal-period","");
      left.append(todayBtn,prevBtn,nextBtn,period);
      const right=el("div","cal-toolbar-right");
      const modeBtn=el("div","cal-view-toggle");
      const monthBtn=K.button("Month","cal-mode is-active",()=>setMode("month"));
      const weekBtn=K.button("Week","cal-mode",()=>setMode("week"));
      modeBtn.append(monthBtn,weekBtn);
      const exportBtn=K.button("↓ Export .ics","ghost cal-export",exportCalendar);
      const addBtn=K.button("+ New event","primary cal-add",()=>openEditor());
      right.append(modeBtn,exportBtn,addBtn);
      toolbar.append(left,right);
      root.appendChild(toolbar);

      const legend=el("div","cal-legend");
      [["task","Tasks"],["reminder","Reminders"],["study","Study"],["personal","Personal"],["work","Work"],["other","Other"]].forEach(([key,label])=>{
        const item=el("span","cal-legend-item");
        item.append(el("i","cal-dot "+key),el("span","",label));
        legend.appendChild(item);
      });
      root.appendChild(legend);

      const main=el("section","cal-main");
      const calendarPanel=el("div","cal-panel");
      const weekdays=el("div","cal-weekdays");
      ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].forEach(name=>weekdays.appendChild(el("span","",name)));
      const grid=el("div","cal-grid");
      calendarPanel.append(weekdays,grid);
      const agenda=el("aside","cal-agenda");
      main.append(calendarPanel,agenda);
      root.appendChild(main);

      const editor=el("section","cal-editor");
      editor.hidden=true;
      const editorTop=el("div","cal-editor-top");
      const editorTitle=el("h3","","New event");
      const closeEditor=K.button("×","ghost cal-close",()=>closeEditorPanel());
      editorTop.append(editorTitle,closeEditor);
      const eventTitle=K.input("text",{maxlength:"120",placeholder:"Event title"});
      const eventDescription=K.textarea(3,{maxlength:"2000",placeholder:"Description or notes (optional)"});
      const dateFields=el("div","cal-date-fields");
      const startField=el("label","cal-field");
      startField.append(el("span","","Starts"));
      const startInput=K.input("datetime-local");
      startField.appendChild(startInput);
      const endField=el("label","cal-field");
      endField.append(el("span","","Ends"));
      const endInput=K.input("datetime-local");
      endField.appendChild(endInput);
      dateFields.append(startField,endField);
      const allDayLabel=el("label","cal-check");
      const allDay=K.input("checkbox");
      allDayLabel.append(allDay,el("span","","All-day event"));
      const categoryField=el("label","cal-field");
      categoryField.append(el("span","","Category"));
      const category=K.select([["personal","Personal"],["study","Study"],["work","Work"],["other","Other"]],"personal");
      categoryField.appendChild(category);
      const editorActions=el("div","cal-editor-actions");
      const cancelBtn=K.button("Cancel","ghost",()=>closeEditorPanel());
      const deleteBtn=K.button("Delete event","ghost cal-delete",()=>deleteEvent());
      const saveBtn=K.button("Save event","primary",saveEvent);
      editorActions.append(deleteBtn,cancelBtn,saveBtn);
      const editorStatus=K.status();
      editor.append(editorTop,eventTitle,eventDescription,dateFields,allDayLabel,categoryField,editorActions,editorStatus);
      root.appendChild(editor);

      const refreshBar=el("div","cal-refreshbar");
      const refreshStatus=el("span","muted small","Tasks and reminders are shown from your AIRA account.");
      const refreshBtn=K.button("↻ Refresh","ghost small",load);
      refreshBar.append(refreshStatus,refreshBtn);
      root.appendChild(refreshBar);

      function move(direction){
        if(mode==="month"){
          cursor=new Date(cursor.getFullYear(),cursor.getMonth()+direction,1,12);
          selected=dayKey(cursor);
        }else{
          selected=dayKey(addDays(parseDay(selected),direction*7));
          cursor=new Date(parseDay(selected).getFullYear(),parseDay(selected).getMonth(),1,12);
        }
        load();
      }
      function setMode(next){
        mode=next;
        monthBtn.classList.toggle("is-active",mode==="month");
        weekBtn.classList.toggle("is-active",mode==="week");
        if(mode==="week")cursor=new Date(parseDay(selected).getFullYear(),parseDay(selected).getMonth(),1,12);
        load();
      }
      function visibleRange(){
        if(mode==="week"){
          const start=startOfWeek(parseDay(selected));
          return {start,end:addDays(start,6)};
        }
        const start=startOfMonthGrid(cursor);
        return {start,end:addDays(start,41)};
      }
      function selectDate(key){
        selected=key;
        const date=parseDay(key);
        if(mode==="month" && date.getMonth()!==cursor.getMonth()){
          cursor=new Date(date.getFullYear(),date.getMonth(),1,12);
          load();
        }else render();
      }
      function dayEntries(key){
        const taskItems=tasks.filter(task=>task.due&&String(task.due).slice(0,10)===key).map(task=>({
          type:task.kind==="reminder"?"reminder":"task",id:task.id,title:task.title,time:task.kind==="reminder"?task.due:"",done:!!task.done,priority:task.priority,tag:task.tag,source:task
        }));
        const eventItems=events.filter(event=>{
          const start=String(event.start_at).slice(0,10), end=String(event.end_at).slice(0,10);
          return start<=key && end>=key;
        }).map(event=>({
          type:event.category,id:event.id,title:event.title,time:event.all_day?"":event.start_at,allDay:!!event.all_day,source:event
        }));
        return [...eventItems,...taskItems].sort((a,b)=>{
          if(a.allDay&&!b.allDay)return -1;if(!a.allDay&&b.allDay)return 1;
          return String(a.time||"").localeCompare(String(b.time||""));
        });
      }
      function render(){
        const selectedDate=parseDay(selected);
        period.textContent=mode==="month"
          ? cursor.toLocaleDateString(undefined,{month:"long",year:"numeric"})
          : startOfWeek(selectedDate).toLocaleDateString(undefined,{day:"numeric",month:"short"})+" – "+addDays(startOfWeek(selectedDate),6).toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"});
        const start=mode==="month"?startOfMonthGrid(cursor):startOfWeek(selectedDate);
        const count=mode==="month"?42:7;
        grid.className="cal-grid "+(mode==="week"?"is-week":"is-month");
        grid.replaceChildren();
        for(let i=0;i<count;i++){
          const date=addDays(start,i), key=dayKey(date);
          const cell=el("div","cal-day"+(date.getMonth()!==cursor.getMonth()&&mode==="month"?" is-outside":"")+(key===dayKey(new Date())?" is-today":"")+(key===selected?" is-selected":""));
          const top=el("div","cal-day-top");
          const dayBtn=K.button(String(date.getDate()),"cal-day-number",()=>selectDate(key));
          top.appendChild(dayBtn);
          if(dayEntries(key).length>0)top.appendChild(el("span","cal-day-count",String(dayEntries(key).length)));
          cell.appendChild(top);
          dayEntries(key).slice(0,3).forEach(item=>{
            const chip=el("button","cal-chip "+item.type,item.title);
            chip.type="button";
            chip.title=item.title+(item.time?" · "+(item.time.includes("T")?timeText(item.time):""):"");
            chip.addEventListener("click",()=>{selectDate(key);if(item.source && item.type!=="task"&&item.type!=="reminder")openEditor(item.source);});
            cell.appendChild(chip);
          });
          const remaining=dayEntries(key).length-3;
          if(remaining>0)cell.appendChild(el("span","cal-more","+"+remaining+" more"));
          grid.appendChild(cell);
        }
        renderAgenda();
      }
      function renderAgenda(){
        const key=selected, list=dayEntries(key);
        agenda.replaceChildren();
        const aHead=el("div","cal-agenda-head");
        aHead.append(el("span","cal-agenda-kicker","DAY AGENDA"),el("h3","",parseDay(key).toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long"})));
        const count=el("span","cal-agenda-total",list.length+" items");
        aHead.appendChild(count);
        agenda.appendChild(aHead);
        const addDay=K.button("+ Add for this day","ghost cal-add-day",()=>openEditor(null,key));
        agenda.appendChild(addDay);
        if(!list.length){agenda.appendChild(el("p","cal-empty","Nothing scheduled. Add an event or create a task for this day."));return;}
        const ul=el("div","cal-agenda-list");
        list.forEach(item=>{
          const row=el("article","cal-agenda-item "+item.type);
          const dot=el("i","cal-dot "+item.type);
          const content=el("div","cal-agenda-content");
          const meta=item.allDay?"All day":item.time?(item.time.includes("T")?timeText(item.time):"Due "+item.time):"Task";
          content.append(el("span","cal-item-meta",meta+(item.tag?" · "+item.tag:"")));
          const title=el("b","",item.title);
          if(item.done)title.classList.add("is-done");
          content.appendChild(title);
          if(item.source && item.source.description)content.appendChild(el("p","",item.source.description));
          if(item.type==="task"||item.type==="reminder"){
            const check=K.input("checkbox");check.checked=item.done;check.setAttribute("aria-label","Mark "+item.title+" complete");
            check.addEventListener("change",async()=>{
              check.disabled=true;
              const r=await call("/api/tasks/"+item.id,"PATCH",{done:check.checked});
              if(!r.ok){K.toast(r.data.error||"Could not update task.",true);check.checked=!check.checked;}
              await load();
            });
            row.append(dot,content,check);
          }else{
            const actions=el("div","cal-item-actions");
            actions.appendChild(K.button("Edit","ghost small",()=>openEditor(item.source)));
            actions.appendChild(K.button("Delete","ghost small",()=>deleteEvent(item.source)));
            row.append(dot,content,actions);
          }
          ul.appendChild(row);
        });
        agenda.appendChild(ul);
      }
      function setEditorDate(key){
        const date=parseDay(key||selected);
        const start=nowRounded();
        start.setFullYear(date.getFullYear(),date.getMonth(),date.getDate());
        const end=new Date(start.getTime()+60*60000);
        startInput.value=localDateTime(date,start.getHours(),start.getMinutes());
        endInput.value=localDateTime(end,end.getHours(),end.getMinutes());
      }
      function switchAllDayFields(value){
        startInput.type=value?"date":"datetime-local";
        endInput.type=value?"date":"datetime-local";
        if(value){
          startInput.value=String(startInput.value).slice(0,10);
          endInput.value=String(endInput.value).slice(0,10);
        }else{
          const date=startInput.value||selected;
          startInput.value=date+"T09:00";
          const parsed=new Date(date+"T09:00");
          parsed.setHours(parsed.getHours()+1);
          endInput.value=localDateTime(parsed,parsed.getHours(),parsed.getMinutes());
        }
      }
      function openEditor(event,key){
        editing=event||null;
        editor.hidden=false;
        editorTitle.textContent=editing?"Edit event":"New event";
        deleteBtn.hidden=!editing;
        eventTitle.value=editing?editing.title:"";
        eventDescription.value=editing?editing.description||"":"";
        category.value=editing?editing.category:"personal";
        allDay.checked=!!(editing&&editing.all_day);
        startInput.type=allDay.checked?"date":"datetime-local";
        endInput.type=allDay.checked?"date":"datetime-local";
        if(editing){
          startInput.value=editing.start_at;
          endInput.value=editing.end_at;
        }else{
          setEditorDate(key||selected);
        }
        K.say(editorStatus,"");
        editor.scrollIntoView({behavior:"smooth",block:"nearest"});
        eventTitle.focus();
      }
      function closeEditorPanel(){
        editor.hidden=true;editing=null;eventTitle.value="";eventDescription.value="";
        K.say(editorStatus,"");
      }
      async function saveEvent(){
        const payload={
          title:eventTitle.value,
          description:eventDescription.value,
          start_at:startInput.value,
          end_at:endInput.value,
          all_day:allDay.checked,
          category:category.value
        };
        saveBtn.disabled=true;saveBtn.textContent="Saving…";
        const response=editing
          ? await call("/api/calendar/events/"+editing.id,"PATCH",payload)
          : await call("/api/calendar/events","POST",payload);
        saveBtn.disabled=false;saveBtn.textContent="Save event";
        if(!response.ok){K.say(editorStatus,response.data.error||"Could not save event.",true);return;}
        const saved=response.data.event;
        const wasEditing=!!editing;
        if(wasEditing)events=events.map(event=>event.id===saved.id?saved:event);
        else events.push(saved);
        selected=saved.start_at.slice(0,10);
        cursor=new Date(parseDay(selected).getFullYear(),parseDay(selected).getMonth(),1,12);
        closeEditorPanel();render();
        K.toast(wasEditing?"Event updated.":"Event added.");
      }
      async function deleteEvent(event){
        const target=event||editing;
        if(!target||!window.confirm("Delete the event "+JSON.stringify(target.title)+"?"))return;
        const response=await call("/api/calendar/events/"+target.id,"DELETE");
        if(!response.ok){K.toast(response.data.error||"Could not delete event.",true);return;}
        events=events.filter(item=>item.id!==target.id);
        if(editing)closeEditorPanel();
        render();K.toast("Event deleted.");
      }
      function icsEvent(lines,{id,title,start,end,allDay,description,category,status,type}){
        lines.push("BEGIN:VEVENT");
        lines.push("UID:"+escapeIcs(id)+"@aira.local");
        lines.push("DTSTAMP:"+new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,""));
        if(allDay){
          lines.push("DTSTART;VALUE=DATE:"+dateIcs(start));
          lines.push("DTEND;VALUE=DATE:"+dateIcs(addIsoDay(end)));
        }else{
          lines.push("DTSTART:"+dateTimeIcs(start));
          lines.push("DTEND:"+dateTimeIcs(end));
        }
        lines.push("SUMMARY:"+escapeIcs(title));
        if(description)lines.push("DESCRIPTION:"+escapeIcs(description));
        if(category)lines.push("CATEGORIES:"+escapeIcs(category));
        if(status)lines.push("STATUS:"+status);
        if(type)lines.push("X-AIRA-TYPE:"+type);
        lines.push("END:VEVENT");
      }
      function exportCalendar(){
        const from=dayKey(new Date(cursor.getFullYear(),cursor.getMonth(),1,12));
        const to=dayKey(endOfMonth(cursor));
        const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//AIRA//Calendar//EN","CALSCALE:GREGORIAN","METHOD:PUBLISH"];
        events.filter(event=>event.start_at.slice(0,10)<=to&&event.end_at.slice(0,10)>=from).forEach(event=>{
          icsEvent(lines,{id:event.id,title:event.title,start:event.start_at,end:event.end_at,allDay:!!event.all_day,description:event.description,category:event.category.toUpperCase(),type:"EVENT"});
        });
        tasks.filter(task=>task.due&&task.due.slice(0,10)>=from&&task.due.slice(0,10)<=to).forEach(task=>{
          const timed=task.kind==="reminder"&&task.due.includes("T");
          const start=task.due;
          const finalEnd=timed?(()=>{const d=new Date(start);d.setMinutes(d.getMinutes()+30);return localDateTime(d,d.getHours(),d.getMinutes());})():start;
          icsEvent(lines,{id:task.id,title:task.title,start, end:timed?finalEnd:start,allDay:!timed,description:task.tag?"Study plan: "+task.tag:"",category:task.kind.toUpperCase(),status:task.done?"CONFIRMED":"TENTATIVE",type:task.kind.toUpperCase()});
        });
        lines.push("END:VCALENDAR");
        K.download("aira-calendar-"+from.slice(0,7)+".ics",lines.join("\r\n")+"\r\n","text/calendar;charset=utf-8");
        K.toast("Calendar exported as .ics");
      }
      async function load(){
        if(loading)return;
        loading=true;refreshBtn.disabled=true;refreshBtn.textContent="Loading…";
        const range=visibleRange(),from=dayKey(range.start),to=dayKey(range.end);
        const [taskResult,eventResult]=await Promise.all([
          call("/api/tasks"),
          call("/api/calendar/events?from="+encodeURIComponent(from)+"&to="+encodeURIComponent(to))
        ]);
        if(!taskResult.ok){
          tasks=[];
          refreshStatus.textContent=taskResult.data.error||"Could not load tasks.";
        }else{
          tasks=taskResult.data.tasks||[];
          refreshStatus.textContent=tasks.length+" tasks/reminders · "+(eventResult.ok?eventResult.data.events.length:0)+" saved events";
        }
        if(eventResult.ok)events=eventResult.data.events||[];
        else {events=[];refreshStatus.textContent=eventResult.data.error||"Could not load calendar events.";}
        loading=false;refreshBtn.disabled=false;refreshBtn.textContent="↻ Refresh";
        render();
      }
      allDay.addEventListener("change",()=>switchAllDayFields(allDay.checked));
      saveBtn.addEventListener("click",saveEvent);
      cancelBtn.addEventListener("click",closeEditorPanel);
      closeEditor.addEventListener("click",closeEditorPanel);
      root.dataset.calendarMounted="true";
      render();
      await load();
    }
  };
})();