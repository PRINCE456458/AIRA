(() => {
  "use strict";
  const K = window.AiraKit;
  const { el, button, card, input, textarea, field, call, download } = K;
  const panel = (title, intro) => {
    const c = card(title, intro);
    c.classList.add("personal");
    return c;
  };
  function strip(...children) {
    const line = el("div", "personal-actions");
    line.append(...children);
    return line;
  }
  // Standalone HTML uses native disclosure controls. No scripts or network.
  function offline(topics) {
    const page = document.implementation.createHTMLDocument("AIRA · Revision");
    const meta = page.createElement("meta");
    meta.httpEquiv = "Content-Security-Policy";
    meta.content = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
    const view=el("meta"); view.name="viewport"; view.content="width=device-width, initial-scale=1";
    page.head.append(meta, view, el("style","", "body{font:17px/1.6 system-ui;max-width:44rem;margin:auto;padding:6vw;color:#30261c;background:#fffaf2;overflow-wrap:anywhere}article{padding:1rem 0;border-top:1px solid #d9cabc}summary{cursor:pointer;color:#734018}p{white-space:pre-wrap}"));
    page.body.append(el("h1","","AIRA · Revision"),el("p","","Recall the answer, then check it. Offline practice stays in this file and doesn’t update your account."));
    for(const t of topics){
      const a=el("article"), reveal=el("details");
      reveal.append(el("summary","","Show answer / Jawab dekho"),el("b","",t.answer),el("p","",t.hint),el("p","",t.notes));
      a.append(el("small","",t.subject+" · "+t.topic+(t.weak?" · Review first":"")),el("p","",t.question),reveal);
      page.body.append(a);
    }
    download("AIRA-revision.html", '<!doctype html><meta charset="utf-8">'+page.documentElement.outerHTML,"text/html;charset=utf-8");
  }

  function study(root, planner) {
    const c=panel("AIRA Study","Add one question per topic. Practise what’s due, then turn your syllabus into a schedule below.");
    c.id="personalStudy";
    const msg=K.status(), body=el("div");
    msg.setAttribute("role","status");
    const retryLoad=button("Refresh syllabus","ghost",()=>sync());
    retryLoad.hidden=true;
    c.append(msg,retryLoad,body);
    root.append(c);
    let editing=null, current, lock=false;
    const guide=el("details");guide.append(el("summary","","How to start"));
    guide.append(el("p","","1. Pick an example or write your own question and short answer.\n2. Check your answer. A miss stays due today. Correct answers move to 1, 3, 7, 14 and 30 day reviews.\n3. Mark a topic complete separately when you finish studying it. Download your notes before going offline."));
    const shortcuts=strip();
    for(const [text,url] of [["Study files","/docs"],["Make notes","/files"],["My tasks","/tasks"],["Reminders","/reminders"],["Privacy","/settings"]]){
      const link=el("a","ghost linkbtn",text);link.href=url;shortcuts.append(link);
    }
    guide.append(shortcuts);c.insertBefore(guide,msg);
    const fields = [
      ["subject","Subject",40],["topic","Topic",100],["question","Practice question",500],
      ["answer","Short answer",1000],["hint","Hinglish explanation (optional)",1000],["notes","Revision notes (optional)",4000]
    ];
    const examples=[
      ["Mathematics","Geometric series","For |r| < 1, what is the infinite sum with first term a?","a/(1-r)","Agar |r| 1 se chhota hai, terms zero ki taraf jaati hain. Pehle convergence check karo.","With a = 3 and r = 1/2, the sum is 6."],
      ["C programming","Loops","How many times does for (int i=0; i<4; i++) run?","4","i ki values 0, 1, 2 aur 3 hongi. 4 par condition false hai.","Trace each iteration before looking at the output."],
      ["Physics","Motion","What is the SI unit of acceleration?","m/s²","Har second velocity kitni badli, ye acceleration hai.","Acceleration is the change in velocity divided by elapsed time."]
    ];
    const report=(s,error=false)=>K.say(msg,s,error);
    async function sync(method="GET", data, id="") {
      if(lock)return;
      lock=true;
      try {
        const r=await call("/api/study/topics"+(id?"/"+id:""),method,data);
        if(!r.ok){
          retryLoad.hidden=method!=="GET";
          report(r.data?.error||"Save unconfirmed. Refresh before trying again.",true);
          return;
        }
        retryLoad.hidden=true;
        current=r.data;editing=null;
        report("matched" in current ? (current.matched?"Correct · Next review "+current.due:"Review again · Expected "+current.expected) : method==="GET"?"":"Saved");
        draw();
      } finally {lock=false;}
    }
    function draw(){
      body.replaceChildren();
      const t=current.topics, form=el("details"), controls={};
      const summary=el("summary","",editing?"Edit topic":"Add a topic");
      form.append(summary);
      form.open=Boolean(editing||!t.length);
      const grid=el("div","personal-grid");
      for (const [k,label,n] of fields){
        const f=n>100?textarea(2,{maxlength:n}):input("text",{maxlength:n});
        f.value=editing?.[k]||""; f.name=k;controls[k]=f;grid.append(field(label,f));
      }
      if(!editing){
        const demo=K.select([["","Try an example"],...examples.map((item,i)=>[String(i),item[1]])]);
        demo.setAttribute("aria-label","Example lesson");
        demo.onchange=()=>{if(demo.value!=="" && (!Object.values(controls).some(i=>i.value)||confirm("Replace the unsaved draft with this example?")))fields.forEach(([k],i)=>controls[k].value=examples[Number(demo.value)][i]);};
        form.append(demo);
      }
      const save=button(editing?"Save changes":"Save topic","primary",()=>{
        const values=Object.fromEntries(fields.map(([k])=>[k,controls[k].value.trim()]));
        if(editing&&(editing.answer!==values.answer||editing.question!==values.question)&&!confirm("Changing the question or answer resets this topic’s results. Continue?"))return;
        return editing?sync("PATCH",{...values,revision:editing.revision},editing.id):sync("POST",values);
      });
      form.append(grid,strip(save,button("Cancel","ghost",()=>{editing=null;draw();body.querySelector("details").open=false;})));
      body.append(form);
      if(!t.length||editing)return;
      const progress=el("progress");progress.max=t.length;progress.value=current.completed;progress.setAttribute("aria-label","Syllabus completed");
      body.append(progress,el("p","study-total",current.completed+"/"+t.length+" complete · "+current.weak+" weak · "+current.review.length+" due · "+current.correct+"/"+current.attempts+" correct"));
      const desk=window.AiraStudyQuiz;
      if(desk)body.append(desk.setup(current, items=>{
        if(lock || !items.length)return;
        if(Object.values(controls).some(i=>i.value.trim())){
          report("Save or cancel your topic draft before starting the quiz.",true);return;
        }
        const round=el("section","personal-review study-round");
        round.setAttribute("aria-label","Practice session");
        body.hidden=pack.hidden=true;retryLoad.hidden=true;
        report("");
        c.insertBefore(round,body);
        desk.session(round,items,async()=>{
          round.remove();
          if(navigator.onLine){report("Refreshing your syllabus…");await sync();}
          else {retryLoad.hidden=false;report("Offline. Refresh your syllabus when you reconnect.");}
          body.hidden=pack.hidden=false;
          body.querySelector(".study-setup button")?.focus();
        });
      }));
      const practice=el("div","personal-review");
      function quiz(item){
        const response=input("text",{maxlength:1000,autocomplete:"off"});
        const help=el("details");help.append(el("summary","","Explain / Samjhao"),el("p","",item.hint||"No Hinglish note yet."),el("p","",item.notes));
        const check=button("Check answer","primary",()=>sync("PATCH",{revision:item.revision,response:response.value},item.id));
        response.onkeydown=e=>{if(e.key==="Enter")check.click();};
        const why=button("Ask bilingual tutor","ghost",async()=>{
          if(!confirm("Send this subject, topic, question and answer key to your configured API for English and Hinglish tutoring? This uses your allowance."))return;
          why.disabled=true;
          const result=await call("/api/study/topics/"+item.id+"/explain","POST",{revision:item.revision,confirm:true});
          why.disabled=false;
          explanation.textContent=result.ok?"AI explanation · Check the working\n"+result.data.explanation:result.data.error||"Tutor unavailable.";
        });
        const explanation=el("p");explanation.setAttribute("role","status");
        help.append(why,explanation);
        practice.replaceChildren(el("small","",item.topic+" · Short answer, exact match except case and spacing"),field(item.question,response),strip(check),help);
      }
      if(current.review.length)quiz(t.find(x=>x.id===current.review[0]));
      else practice.append(el("b","","All caught up. Pick a topic for extra practice."));
      body.append(practice);
      const schedule=button("Use in study plan","ghost",()=>{
        const subjects=[...new Set([...t].sort((a,b)=>Number(b.weak)-Number(a.weak)).map(x=>x.subject))];
        if(subjects.length>8||subjects.join(", ").length>300||subjects.some(v=>v.includes(",")))return report("Enter up to 8 subjects manually below.",true);
        planner.subjects.value=subjects.join(", ");planner.local.checked=true;planner.exam.focus();
      });
      body.append(strip(schedule,button("Download offline revision","ghost",()=>{
        if(confirm("Save an unencrypted copy of your questions, answers and notes on this device?"))offline([...t].sort((a,b)=>Number(b.weak)-Number(a.weak)));
      }),button("Export cards","ghost",()=>download("AIRA-flashcards.json",JSON.stringify(t.map(x=>({id:x.id,front:x.question,back:x.answer}))),"application/json"))));
      for(const item of t) {
        const row=el("details"), update=(method,body)=>sync(method,{revision:item.revision,...body},item.id);
        row.append(el("summary","",(item.done?"✓ ":"")+item.subject+" · "+item.topic+(item.weak?" · Review first":"")),
          el("p","",item.question+"\n"+item.answer+"\n"+item.hint+"\n"+item.notes),
          el("small","",item.correct+"/"+item.attempts+" correct · Review "+item.due),
          strip(button(item.done?"Reopen":"Mark complete","ghost",()=>update("PATCH",{done:!item.done})),
          button("Practise","ghost",()=>{quiz(item);practice.querySelector("input").focus();}),
          button("Edit","ghost",()=>{editing=item;draw();body.querySelector("input").focus();}),
          button("Remove","ghost",()=>{if(confirm("Remove this topic and its practice history?"))update("DELETE",{});})));
        body.append(row);
      }
    }
    const pack=el("details"), batch=textarea(4,{maxlength:64000}), subject=input("text",{maxlength:40});
    pack.append(el("summary","","Import Flashcard Studio cards"),el("p","muted small","Paste up to 30 cards from your own exported JSON. Batch import needs an eligible plan."),
      field("Deck subject",subject),field("Cards JSON",batch),button("Import cards","ghost",async()=>{
        let cards;
        try{cards=JSON.parse(batch.value);}catch{return report("Paste valid JSON.",true);}
        if(!Array.isArray(cards)||!cards.length||cards.length>30)return report("Paste 1–30 cards.",true);
        if(!confirm("Add "+cards.length+" cards to your private syllabus?"))return;
        if(lock)return;
        lock=true;
        let r;
        try { r=await call("/api/study/import","POST",{subject:subject.value,cards:cards.map(x=>({front:x?.front,back:x?.back}))}); } finally {lock=false;}
        if(!r.ok)return report(r.data.error||"Import failed.",true);
        current=r.data;editing=null;batch.value="";pack.open=false;draw();report("Cards saved.");
      }));
    const plans=el("a","ghost linkbtn","Usage & plans");plans.href="/pro";c.append(pack,strip(plans));
    sync();
  }
  async function usage(root){
    const shell=panel("Usage & plans","Experimental monthly prices in INR. No payments are collected here.");
    shell.id="personalUsage";root.append(shell);
    const msg=K.status(), content=el("div");shell.append(msg,content);
    let pending=false;
    async function refresh(path="/api/personal",data){
      if(pending)return;
      pending=true;
      try{
        const r=await call(path,data?"POST":"GET",data);
        if(!r.ok){K.say(msg,r.data.error||"Unable to load. Please refresh.",true);return;}
        const s=r.data, plan=s.plans[s.plan], items=s.meter;

        const count=items.reduce((n,x)=>n+x.calls,0);
        const label=k=>k.charAt(0).toUpperCase()+k.slice(1);
        const when=ts=>new Date(ts*1000).toLocaleDateString();
        const money=v=>v===null?"Price pending":"₹"+(v/100).toLocaleString("en-IN");
        const meter=el("progress");meter.max=plan.daily_calls;meter.value=count;meter.setAttribute("aria-label","API calls used");
        content.replaceChildren(el("h3","",label(s.plan)+" · "+s.day),
          el("p","",s.messages+" / "+s.limit+" messages · "+count+" / "+plan.daily_calls+" API calls"),
          meter,el("p","muted small","A message can use more than one call. Device-only revision uses none. Server safety limits also apply."));
        if(!count)content.append(el("p","muted small","No API calls today. Usage and cost will appear after a connected request."));
        for(const x of items){
          const row=el("div","personal-review");
          row.append(el("b","",x.feature+" · "+(x.kind==="mock"?"Development mock":"Custom API")),
            el("p","",x.calls+" calls · "+x.attempts+" network attempts · "+x.errors+" errors · "+x.cancelled+" stopped · "+(x.calls-x.finished)+" pending"),
            el("p","",x.input_est+" in / "+x.output_est+" out (estimated tokens) · "+(x.finished?Math.round(x.elapsed_ms/x.finished)+" ms average":"Time pending")),
            el("p","",x.inr===null?"Cost unavailable":"Estimated compute ₹"+x.inr.toFixed(6)));
          content.append(row);
        }
        content.append(el("p","muted small","Text estimates use about four characters per token. Cost needs server rates and complete text calls. These estimates are never billed."));
        const state=s.subscription;
        async function change(action,plan){
          if(!confirm("Simulate "+action+" for "+label(plan)+"? Test data only. No charge."))return;
          await refresh("/api/billing/simulate",{action,plan,confirm:true,version:state?.started??null});
        }
        if(s.testing){
          content.append(el("b","","Test billing · No automatic charges"));
          if(state&&state.status!=="expired"){
            const cancelled=state.status==="test_cancelled";
            content.append(el("p","",(cancelled?"Cancellation scheduled · Access until ":"Test period ends ")+when(state.end)),
              button(cancelled?"Resume test plan":"Cancel at period end","ghost",()=>change(cancelled?"resume":"cancel",s.plan)));
          }
        }else content.append(el("b","","Preview only · Checkout disabled"));
        const grid=el("div","personal-grid");
        for(const [k,v] of Object.entries(s.plans)){
          const option=el("div","personal-review");
          option.append(el("b","",label(k)+(k===s.plan?" · Current":"")),el("h3","",money(v.monthly_paise)+(v.monthly_paise?"/month":"")),
          el("p","",v.daily_messages+" messages a day\n"+v.daily_calls+" API calls a day\n"+v.topics+" study topics"+(v.batch_cards?"\nBatch card import":"")));
          if(s.testing&&k!==s.plan&&v.monthly_paise)option.append(button("Test "+label(k),"ghost",()=>change("subscribe",k)));
          grid.append(option);
        }
        content.append(grid,el("p","","Every plan includes account security, privacy controls and data export."));
        const history=await call("/api/billing");
        const records=el("details");records.append(el("summary","","Billing history"));
        if(!history.ok)records.append(el("p","","History unavailable."));
        else {
          const rows=history.data.subscriptions.flatMap(t=>t.invoices);
          if(!rows.length)records.append(el("p","","No invoices."));
          for(const i of rows)records.append(el("p","",when(i.created)+" · "+i.id+" · "+(i.currency==="inr"?money(i.amount):i.amount/100+" "+i.currency)+" · "+i.status));
        }
        content.append(records);
        const toggle=input("checkbox");toggle.checked=s.analytics;
        toggle.onchange=()=>refresh("/api/personal",{analytics:toggle.checked});
        const line=el("label","switch");line.append(toggle,document.createTextNode(" Share feature counts"));
        content.append(line,el("p","muted small","Optional. Counts only study, tasks, documents, agents, workflows and expenses by day. Turning it off erases these counts. Account limits and billing history remain separate."));
        if(s.analytics)content.append(el("p","","Active on "+s.active_days+" of the last 28 days."));
        const feedback=textarea(3,{maxlength:1000,placeholder:"What made studying easier? Leave personal details out."});
        content.append(field("Optional feedback",feedback),button("Send feedback","ghost",async()=>{
          if(!confirm("Send this feedback with your account identity to the AIRA team?"))return;
          const result=await call("/api/feedback","POST",{type:"Idea",text:feedback.value});
          if(result.ok)feedback.value="";K.toast(result.ok?"Feedback sent":result.data.error||"Could not send feedback.",!result.ok);
        }));
        K.say(msg,"");
      }finally{pending=false;}
    }
    await refresh();
  }
  window.AiraPersonal={study,panel,strip,usage};
})();
