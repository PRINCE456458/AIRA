/* V3 comparison: two explicit verified free requests, one optional history selection. */
(() => {
  "use strict";
  const styles=[["auto","Automatic"],["concise","Concise"],["detailed","Detailed"],["beginner","Beginner-friendly"],["professional","Professional"],["technical","Technical"]];
  let style="auto", styleSelect;
  const node=(tag,content,cls)=>{const e=document.createElement(tag);if(content!==undefined)e.textContent=content;if(cls)e.className=cls;return e;};
  const button=(label,handler,cls="ghost")=>{const e=node("button",label,cls);e.type="button";e.addEventListener("click",handler);return e;};
  const option=(label,value)=>{const o=node("option",label);o.value=value;return o;};
  const verified=row=>row&&row.enabled===true&&row.free===true&&typeof row.id==="string"&&row.id.endsWith(":free")&&!row.id.startsWith("openrouter/");
  const normalizedStyle=value=>styles.some(([id])=>id===value)?value:"auto";
  function mountPreferences(container){
    if(!container)return;
    const label=node("label",undefined,"aira-v3-style");label.append(node("span","Answer style for next message"));
    const s=node("select");s.setAttribute("aria-label","Answer style for next message");for(const [id,desc] of styles)s.append(option(desc,id));s.value=style;
    s.addEventListener("change",()=>{style=normalizedStyle(s.value);});label.append(s);container.append(label);styleSelect=s;return label;
  }
  function resetStyle(){style="auto";if(styleSelect)styleSelect.value=style;}
  function freezeSnapshot(raw){
    if(!raw||typeof raw.owner!=="string"||!raw.owner||raw.owner==="guest"||raw.owner==="unknown")throw Error("Sign in before comparing models.");
    if(raw.unsupported)throw Error(String(raw.unsupported));
    if(typeof raw.prompt!=="string"||!raw.prompt.trim())throw Error("Type a draft message before comparing models.");
    if([...raw.prompt].length>100000)throw Error("The draft exceeds the 100,000-character limit. Shorten it before comparing.");
    if(!Array.isArray(raw.messages))throw Error("Could not capture chat context.");
    if(raw.messages.length+1>24)throw Error("This chat has too many turns for an exact shared comparison. Start a shorter chat or branch.");
    const messages=raw.messages.map(m=>{
      if(!m||!["user","assistant"].includes(m.role)||typeof m.content!=="string")throw Error("This chat has unsupported context. Compare a text-only chat instead.");
      return Object.freeze({role:m.role,content:m.content});
    });
    if(messages.reduce((sum,m)=>sum+[...m.content].length,0)+[...raw.prompt].length>104000)throw Error("The shared text context is too long to compare intact. Start a shorter chat or branch.");
    return Object.freeze({owner:raw.owner,chatId:String(raw.chatId),temporary:raw.temporary===true,prompt:raw.prompt,messages:Object.freeze(messages),style:normalizedStyle(raw.style||style),thinking:["quick","deep","auto"].includes(raw.thinking)?raw.thinking:"auto",answerSize:typeof raw.answerSize==="string"?raw.answerSize:"auto"});
  }
  const wireSnapshot=(snap,model)=>({messages:snap.messages.concat([{role:"user",content:snap.prompt}]),hub_model:model,mode:"aira",temporary:true,use_history:false,use_memory:false,use_preferences:false,search:false,numeric_tools:false,document_ids:[],thinking:snap.thinking,answer_size:snap.answerSize,answer_style:snap.style});
  function mount(container,config={}){
    if(!container||typeof config.getSnapshot!=="function"||typeof config.accept!=="function")return;
    const active=typeof config.active==="function"?config.active:()=>container.isConnected;
    let candidate=null,run=0,closed=false,catalog=[],jobs=[],lowestQuota=Infinity;
    const root=node("section",undefined,"aira-v3-compare"),head=node("div",undefined,"aira-v3-compare-head");
    const close=button("Close comparison",()=>{closed=true;run++;jobs.forEach(j=>j.ctrl?.abort());root.remove();});
    head.append(node("h3","Compare two free models"),close);
    const warning=node("p","Two independent model calls use up to two AIRA chat requests and provider free-tier limits. Only your explicit chosen completed reply enters regular chat history. Both use the same draft, visible text history and style. Private memory, project instructions, attachments and live tools are excluded. Provider retention may differ. Stopping a response does not guarantee its server-side quota is refunded.","aira-v3-compare-note");
    const selects=node("div",undefined,"aira-v3-compare-grid"),selectA=node("select"),selectB=node("select");
    function label(text,s){s.setAttribute("aria-label",text);const l=node("label",undefined,"aira-v3-compare-label");l.append(node("span",text),s);return l;}
    selects.append(label("Model A",selectA),label("Model B",selectB));const state=node("p","Loading verified model catalog…","aira-v3-compare-status");state.setAttribute("aria-live","polite");
    const columns=node("div",undefined,"aira-v3-compare-grid aira-v3-compare-output");
    const go=button("Compare · uses up to 2 requests",start,"primary");go.disabled=true;
    root.append(head,warning,selects,go,state,columns);container.append(root);
    function live(token){return !closed&&token===run&&active();}
    async function load(){
      try{
        const res=await fetch("/api/model-hub",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
        if(closed||!active())return;
        if(!res.ok)throw Error(res.status===401?"Sign in before comparing models.":"Could not verify the free model catalog.");
        const data=await res.json();catalog=[...new Map((Array.isArray(data.models)?data.models:[]).filter(verified).map(row=>[row.id,row])).values()];
        for(const sel of [selectA,selectB]){sel.replaceChildren(option("Choose verified free model",""));for(const row of catalog)sel.append(option(String(row.label||row.id),row.id));}
        state.textContent=catalog.length<2?"Two distinct verified free models are required.":"Choose two different verified free models. No paid fallback.";go.disabled=catalog.length<2;
      }catch(e){if(!closed&&active())state.textContent=e.message||"Could not verify model catalog.";}
    }
    async function start(){
      if(closed||!active()||go.disabled)return;
      let snap;try{snap=freezeSnapshot(config.getSnapshot());}catch(e){state.textContent=e.message;return;}
      const models=[selectA.value,selectB.value];if(models[0]===models[1]||models.some(id=>!catalog.some(row=>row.id===id))){state.textContent="Choose two different verified free models.";return;}
      if(!window.confirm("Compare these two free models? This sends the same draft and visible text context to each model and may consume two AIRA chat requests and provider free quota. No paid fallback.\n\n"+models.join("\n")))return;
      if(!window.AiraChatEvents){state.textContent="Structured chat streaming is unavailable. Comparison did not send.";return;}
      const token=++run;lowestQuota=Infinity;go.disabled=true;selectA.disabled=selectB.disabled=true;candidate=snap;columns.replaceChildren();state.textContent="Running both independent requests…";jobs=[];
      for(const model of models){
        const card=node("article",undefined,"aira-v3-compare-card"),name=catalog.find(x=>x.id===model).label||model;
        const status=node("p","Waiting for model…","aira-v3-compare-status");status.setAttribute("aria-live","polite");const body=node("div","","aira-v3-compare-body");
        const job={model,ctrl:new AbortController(),status,body,answer:"",complete:false,ended:false,token};
        const stop=button("Stop "+name,()=>{if(!job.ended){job.ctrl.abort();stop.disabled=true;job.complete=false;job.ended=true;status.textContent="Stopped; partial text may be visible. Not eligible for history selection.";}});
        const pick=button("Use "+name+" answer",async()=>{
          if(!live(token)||!job.complete||candidate!==snap||jobs.some(x=>!x.ended))return;
          for(const j of jobs)j.pick.disabled=true;go.disabled=true;
          let accepted=false;try{accepted=await config.accept({snapshot:snap,model,answer:job.answer})===true;}catch(_){}
          if(!live(token))return;
          if(accepted){state.textContent="Selected reply applied to chat. No other reply was added.";closed=true;root.remove();}
          else{go.disabled=false;state.textContent="Chat or draft changed. Nothing was added. Start a new comparison.";}
        },"primary");pick.disabled=true;job.pick=pick;job.stop=stop;card.append(node("h4",name),status,body,stop,pick);columns.append(card);jobs.push(job);
      }
      await Promise.allSettled(jobs.map(j=>perform(j,snap)));
      if(!live(token))return;
      selectA.disabled=selectB.disabled=false;go.disabled=false;
      for(const j of jobs)j.pick.disabled=!j.complete;
      state.textContent=jobs.some(j=>j.complete)?"Choose one completed reply to add to your chat, or close without adding either.":"No complete comparable response. Nothing was added to chat.";
    }
    async function perform(job,snap){
      const {model,token,ctrl}=job;const deadline=setTimeout(()=>{if(!job.ended){job.ended=true;job.status.textContent="Comparison request timed out. Partial text is not eligible.";ctrl.abort();}},65000);
      try{
        const res=await fetch("/api/chat",{method:"POST",cache:"no-store",credentials:"same-origin",signal:ctrl.signal,headers:{"Content-Type":"application/json",Accept:"text/event-stream","X-Aira-Owner":snap.owner},body:JSON.stringify(wireSnapshot(snap,model))});
        if(!live(token)||ctrl.signal.aborted)return;
        const quota=res.headers.get("X-Messages-Left");if(quota!==null&&/^\d+$/.test(quota)&&Number(quota)<=lowestQuota){lowestQuota=Number(quota);if(config.onQuota)config.onQuota(quota);}
        if(!res.ok){let detail="Model request failed ("+res.status+").";try{const body=await res.json();if(typeof body.error==="string")detail=body.error;}catch(_){}throw Error(detail);}
        if(res.headers.get("X-AIRA-Selected-Model")!==model)throw Error("Selected model could not be confirmed.");
        if(Number(res.headers.get("X-AIRA-History-Omitted")||0)>0)throw Error("This model omitted context. Shorten your chat and retry for an equal comparison.");
        if(!res.headers.get("Content-Type")?.includes("text/event-stream")||!res.body)throw Error("Structured response unavailable. Cannot confirm completion.");
        const reader=res.body.getReader(),decoder=new TextDecoder();const parser=new window.AiraChatEvents(piece=>{
          if(!live(token)||ctrl.signal.aborted)return;
          if(job.answer.length+piece.length>65000)throw Error("Response exceeds safe history limits.");
          job.answer+=piece;job.body.textContent=job.answer;job.status.textContent="Receiving reply…";
        });
        try{while(true){const {value,done}=await reader.read();if(!live(token)||ctrl.signal.aborted){await reader.cancel();return;}if(done)break;parser.push(decoder.decode(value,{stream:true}));}parser.push(decoder.decode());const terminal=parser.finish();
          if(!live(token)||ctrl.signal.aborted)return;
          if(Number(terminal.context_omitted||0)>0)throw Error("This model omitted context. Shorten your chat and retry.");
          if(terminal.status!=="completed"||!job.answer.trim())throw Error("Reply "+terminal.status+". Only completed nonempty replies can be selected.");
          job.complete=true;job.status.textContent="Completed · ready for selection when both requests finish.";
        }finally{try{await reader.cancel();}catch(_){}}
      }catch(e){if(live(token)&&!ctrl.signal.aborted)job.status.textContent=e.message||"Model request failed.";}
      finally{clearTimeout(deadline);job.ended=true;job.stop.disabled=true;}
    }
    load();return {close:()=>close.click(),element:root};
  }
  window.AiraChatV3Compare=Object.freeze({mount,mountPreferences,getStyle:()=>style,resetStyle,freezeSnapshot,wireSnapshot});
})();
