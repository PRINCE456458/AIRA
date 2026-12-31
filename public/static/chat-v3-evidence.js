// Evidence display and explicit in-memory CSV revisions. No provider call or storage.
(() => {
  "use strict";
  const el = (tag, value, cls) => {
    const n = document.createElement(tag);
    if (value !== undefined) n.textContent = String(value);
    if (cls) n.className = cls;
    return n;
  };
  function button(label, click) {
    const b = el("button", label, "ghost small"); b.type = "button"; b.addEventListener("click", click); return b;
  }
  function validUrl(value) {
    if(typeof value!=="string"||!/^https?:\/\//i.test(value)||/[\x00-\x20]/.test(value))return null;
    try { const url=new URL(value); return url.username||url.password?null:url.href; } catch (_) { return null; }
  }
  function renderLedger(root, evidence) {
    if (!root || !evidence || typeof evidence !== "object") return;
    root.querySelector(":scope > .v3-evidence-ledger")?.remove();
    const docs=Array.isArray(evidence.documents)?evidence.documents.slice(0,5):[];
    const web=Array.isArray(evidence.web)?evidence.web.slice(0,10):[];
    if (!docs.length&&!web.length&&!evidence.table&&!evidence.search_status&&!evidence.vision_status) return;
    const panel=el("details",undefined,"v3-evidence-ledger");
    panel.append(el("summary","Evidence and coverage"));
    const content=el("div",undefined,"v3-evidence-list");
    panel.append(content);
    if(evidence.search_status)content.append(el("p",evidence.search_status,"muted"));
    if(evidence.vision_status) content.append(el("p",evidence.vision_status,"muted"));
    for(const d of docs) {
      const box=el("article",undefined,"v3-evidence-card");
      box.append(el("strong","["+d.label+"] "+d.name));
      box.append(el("p",d.selected_chars+" / "+d.stored_chars+" saved text characters · "+d.coverage,"muted small"));
      if(d.original_coverage)box.append(el("p",d.original_coverage,"muted small"));
      for(const p of Array.isArray(d.passages)?d.passages.slice(0,20):[]) {
        box.append(el("p","Saved text lines "+p.saved_text_line_start+"–"+p.saved_text_line_end+" (original page unavailable)","muted small"),el("pre",p.text));
      }
      content.append(box);
    }
    for(const w of web) {
      const box=el("article",undefined,"v3-evidence-card"),src=validUrl(w.url);
      if(src){const a=el("a","["+w.label+"] "+w.title);a.href=src;a.target="_blank";a.rel="noopener noreferrer";box.append(a);}
      else box.append(el("strong","["+w.label+"] "+w.title));
      box.append(el("p","Reported date: "+(w.reported_date||"not provided")+" · Retrieved: "+(w.retrieved_at||"not recorded"),"muted small"),el("p",w.coverage,"muted small"),el("pre",w.passage));
      content.append(box);
    }
    const t=evidence.table;
    if(t&&typeof t==="object"){
      const box=el("article",undefined,"v3-evidence-card");
      box.append(el("strong","Verified calculation · "+t.name),el("p",t.status),el("p","Column: "+t.column+" · Included: "+t.count+" · Sum: "+(t.sum??"not calculated")+" · Mean: "+(t.mean??"not calculated")));
      if(Array.isArray(t.skipped)&&t.skipped.length){
        const list=el("ul");
        for(const s of t.skipped.slice(0,1000))list.append(el("li","Record "+s.record+": "+s.reason));
        box.append(el("p","Skipped "+t.skipped.length+" record(s)"),list);
      }
      if(t.rounding)box.append(el("p",t.rounding,"muted small"));
      if(t.record_location)box.append(el("p",t.record_location,"muted small"));
      content.append(box);
    }
    root.append(panel);
  }
  function parseCsv(text) {
    if(typeof text!=="string"||!text||text.length>512000||text.includes("\0")) throw Error("Choose a readable UTF-8 CSV under 512 KB.");
    const rows=[], row=[]; let cell="",quoted=false,after=false,started=false;
    function field(){row.push(cell); cell=""; after=false; started=false;if(row.length>64)throw Error("Use up to 64 columns.");}
    function finish(){field();rows.push(row.splice(0));if(rows.length>1001)throw Error("Use up to 1,000 data records.");}
    for(let i=0;i<text.length;i++){
      const c=text[i];
      if(quoted){
        if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;after=true;}}
        else cell+=c;
      }else if(c===','){field();}
      else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;finish();}
      else if(c==='"'&&!started&&!after){quoted=true;started=true;}
      else{
        if(after||c==='"')throw Error("Malformed CSV quoting.");
        cell+=c;started=true;
      }
    }
    if(quoted)throw Error("Malformed CSV quoting.");
    if(started||after||cell||row.length)finish();
    if(!rows.length||!rows[0].length||rows[0].some(c=>!c.trim())||new Set(rows[0]).size!==rows[0].length)throw Error("CSV requires unique nonempty headers.");
    if(rows.some(r=>r.length!==rows[0].length))throw Error("CSV records must have matching column counts.");
    return rows;
  }
  function formula(s) {
    const value=s.trimStart();
    if(/^[+-](?:\d+(?:\.\d+)?|\.\d+)$/.test(value))return false;
    return /^[=+\-@]/.test(value)||/^[\t\r\n]/.test(s);
  }
  const safeCsv = rows => rows.map(row=>row.map(c=>'"'+c.replace(/"/g,'""')+'"').join(",")).join("\r\n")+"\r\n";
  function revise(rows, record, column, value) {
    if(!Array.isArray(rows)||!Number.isInteger(record)||record<2||record>rows.length||
       !Number.isInteger(column)||column<1||column>rows[0].length||typeof value!=="string"||value.length>10000||
       value.includes("\0")||formula(value))throw Error("Choose a valid data record, column and safe replacement value.");
    const copy=rows.map(r=>r.slice());
    if(copy.some(r=>r.some(formula)))throw Error("Formula-like values are present. Remove them in the source before creating a revised CSV.");
    const old=copy[record-1][column-1];
    if(old===value)throw Error("The replacement is identical; no new revision created.");
    copy[record-1][column-1]=value;
    return {rows:copy, text:safeCsv(copy), old, value, record, column};
  }
  function download(bytes,name) {
    if(!(bytes instanceof Uint8Array)||!bytes.length)throw Error("No file bytes available.");
    const blob=new Blob([bytes],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob),a=el("a");
    a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const fileName = name => String(name||"aira.csv").replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,100).replace(/\.csv$/i,"")||"aira";
  function mountFileRevisions(root, options={}) {
    if(!root||root.querySelector(".v3-file-revisions"))return;
    const currentOwner=options.owner||(()=>window.AiraApp?.state?.accountId??null);
    const owner=currentOwner();
    const active=()=>box.isConnected&&currentOwner()===owner;
    const box=el("details",undefined,"v3-csv-revisions v3-file-revisions");
    box.append(el("summary","Local CSV revisions"));
    const intro=el("p","Select a local UTF-8 CSV to preserve its original bytes and create a downloadable one-cell revision. Only this browser session holds the file. No uploads or AI calls. Revised files reserialize CSV quoting/line endings; the logical data changes only in the chosen cell.","muted small");
    const upload=el("input");upload.type="file";upload.accept=".csv,text/csv";upload.setAttribute("aria-label","Choose local CSV");
    const record=el("input");record.type="number";record.min="2";record.step="1";record.setAttribute("aria-label","Data record number (header is 1)");
    const column=el("select");column.setAttribute("aria-label","Column to revise");
    const value=el("textarea");value.setAttribute("aria-label","Replacement cell value");value.maxLength=10000;value.rows=2;
    const message=el("p",undefined,"status");message.setAttribute("role","status");
    const versions=el("div",undefined,"v3-evidence-list");
    const form=el("div",undefined,"v3-csv-grid");
    const label=(text,control)=>{const node=el("label",undefined,"field");node.append(el("span",text),control);return node;};
    form.append(label("Record (header is record 1)",record),label("Column",column),label("Replacement value",value));
    let history=[], baseName="", generation=0;
    function status(s){message.textContent=s;}
    function clear(){
      generation++;history=[];baseName="";upload.value="";record.value="";value.value="";column.replaceChildren();versions.replaceChildren();status("");reviseButton.disabled=true;
    }
    function render() {
      versions.replaceChildren();
      if(!history.length)return;
      for(const [i,v] of history.entries()){
        const line=el("article",undefined,"v3-evidence-card");line.append(el("strong","Version "+(i+1)+" · "+(i?"revised CSV":"original bytes")),el("p",v.bytes.length+" bytes","muted small"));
        if(v.change)line.append(el("p","Record "+v.change.record+" · "+v.rows[0][v.change.column-1]+": "+v.change.old+" → "+v.change.value));
        line.append(button("Download version "+(i+1),()=>{if(active()&&history[i]===v)download(v.bytes,baseName+"-v"+(i+1)+".csv");}));
        versions.append(line);
      }
    }
    const reviseButton=button("Create CSV revision",()=>{
      if(!active()||!history.length)return;
      if(history.length>=10)return status("Up to 10 versions per session. Download existing versions or clear the workspace.");
      try{
        const r=revise(history.at(-1).rows,Number(record.value),Number(column.value),value.value);
        const bytes=new TextEncoder().encode(r.text);
        if(bytes.length>524288)throw Error("Revised CSV exceeds 512 KB.");
        history.push({rows:r.rows,bytes,change:r});render();status("Version "+history.length+" ready to download. Original version unchanged.");
      }catch(error){status(error.message);}
    });
    reviseButton.disabled=true;
    upload.addEventListener("change",async()=>{
      if(!active())return;
      const file=upload.files?.[0];
      clear();
      if(!file)return;
      const ticket=generation;
      if(!/\.csv$/i.test(file.name)||file.size>524288)return status("Choose a UTF-8 CSV under 512 KB.");
      try{
        const bytes=new Uint8Array(await file.arrayBuffer());
        if(!active()||ticket!==generation)return;
        const text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
        const rows=parseCsv(text);
        if(rows.length<2)throw Error("Select a CSV with at least one data record.");
        baseName=fileName(file.name);history=[{rows,bytes}];record.max=String(rows.length);record.value="2";
        rows[0].forEach((h,i)=>{const option=el("option",h);option.value=String(i+1);column.append(option);});
        reviseButton.disabled=false;render();status("Original CSV bytes ready; formula-like values, if present, prevent creating a revised file.");
      }catch(error){status(error.message||"Could not read this CSV.");}
    });
    const clearButton=button("Clear local revisions",clear);
    const useAnswer=button("Use CSV from current answer",()=>{
      if(!active())return;clear();
      try{
        const source=options.source?.();
        if(typeof source!=="string"||!source.trim())throw Error("No current completed answer with a CSV block.");
        const block=source.match(/```csv[ \t]*\r?\n([\s\S]*?)\r?\n```/i);
        if(!block)throw Error("Ask AIRA for a fenced CSV or choose a local CSV file.");
        const bytes=new TextEncoder().encode(block[1]);
        if(bytes.length>524288)throw Error("Answer CSV exceeds 512 KB.");
        const rows=parseCsv(block[1]);if(rows.length<2)throw Error("CSV requires at least one data record.");
        baseName="aira-answer";history=[{rows,bytes}];record.max=String(rows.length);record.value="2";
        rows[0].forEach((h,i)=>{const option=el("option",h);option.value=String(i+1);column.append(option);});
        reviseButton.disabled=false;render();status("Answer CSV original is ready. Review the bytes and revise only the chosen cell.");
      }catch(error){status(error.message||"Could not read the answer CSV.");}
    });
    box.append(intro,label("Local CSV",upload));if(typeof options.source==="function")box.append(useAnswer);
    box.append(form,reviseButton,clearButton,message,versions);root.append(box);
    const checkOwner=()=>{if(!box.isConnected){clear();document.removeEventListener("aira:update",checkOwner);observer.disconnect();}else if(currentOwner()!==owner)clear();};
    const observer=new MutationObserver(()=>{if(!box.isConnected)checkOwner();});
    observer.observe(document.body,{childList:true,subtree:true});
    document.addEventListener("aira:update",checkOwner);
  }
  // Explicit selected-file calculator: read only, no inference, no automatic attachment.
  function mountTableCalculator(root,options={}) {
    if(!root||root.querySelector(".v3-table-calculator"))return;
    const account=options.owner||(()=>window.AiraApp?.state?.accountId??null);
    const temporary=options.temporary||(()=>!!window.AiraApp?.state?.temporary);
    const box=el("details",undefined,"v3-csv-revisions v3-table-calculator");
    box.append(el("summary","Calculate a selected saved CSV"));
    const hints=el("p","Choose one private saved CSV, then enter exact column headers. Arithmetic uses the saved text only; non-numeric records and zero denominators are reported. No AI request.","muted small");
    const files=el("select");files.setAttribute("aria-label","Saved CSV file");
    const operation=el("select");operation.setAttribute("aria-label","Calculation operation");
    for(const [key,title] of [["summary","Sum and mean"],["sum","Sum"],["mean","Mean"],["ratio","Per-record ratio, sum and mean"]]){const o=el("option",title);o.value=key;operation.append(o);}
    const column=el("input");column.type="text";column.maxLength=200;column.setAttribute("aria-label","Exact numeric column header");
    const denom=el("input");denom.type="text";denom.maxLength=200;denom.setAttribute("aria-label","Denominator header");
    const q=el("input");q.type="text";q.maxLength=1000;q.setAttribute("aria-label","Optional selected file question");
    const output=el("div"),message=el("p",undefined,"status");message.setAttribute("role","status");
    const wrap=(text,control)=>{const n=el("label",undefined,"field");n.append(el("span",text),control);return n;};
    const form=el("div",undefined,"v3-csv-grid"),denomField=wrap("Denominator column",denom);
    denomField.hidden=true;operation.addEventListener("change",()=>{denomField.hidden=operation.value!=="ratio";});
    form.append(wrap("Choose saved CSV",files),wrap("Operation",operation),wrap("Numeric column",column),denomField,wrap("Optional question (for relevant excerpts)",q));
    let owner=account(),serial=0;
    const valid=(ticket,who)=>box.isConnected&&ticket===serial&&who!=null&&account()===who&&!temporary();
    const clear=()=>{serial++;files.replaceChildren();column.value="";denom.value="";q.value="";output.replaceChildren();message.textContent="";run.disabled=true;};
    function failed(text){message.textContent=text;}
    async function request(url,who,payload) {
      const response=await fetch(url,{method:payload?"POST":"GET",credentials:"same-origin",cache:"no-store",
        headers:{Accept:"application/json","X-Aira-Owner":String(who),...(payload?{"Content-Type":"application/json"}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw Error(data.error||"Could not load the selected evidence.");
      return data;
    }
    const load=button("Load my saved CSV files",async()=>{
      clear();owner=account();const who=owner,ticket=serial;
      if(who==null||temporary())return failed("Use signed-in regular chat to access saved CSV files.");
      failed("Loading saved CSV files…");
      try{
        const data=await request("/api/docs",who);
        if(!valid(ticket,who))return;
        for(const d of Array.isArray(data.docs)?data.docs:[])if(typeof d.name==="string"&&/\.csv$/i.test(d.name)&&typeof d.id==="string"){
          const o=el("option",d.name);o.value=d.id;files.append(o);
        }
        run.disabled=files.options.length===0;failed(run.disabled?"No readable saved CSV files. Upload a CSV using the existing file attachment tool.":"Select a file and enter an exact column name.");
      }catch(error){if(valid(ticket,who))failed(error.message);}
    });
    const run=button("Calculate selected CSV",async()=>{
      const who=account(),ticket=++serial;
      if(!valid(ticket,who)||who!==owner||!files.value||!column.value.trim()||(operation.value==="ratio"&&!denom.value.trim()))
        return failed("Choose an owned CSV and provide the required exact column headers.");
      run.disabled=true;output.replaceChildren();failed("Calculating selected CSV…");
      try{
        const plan={document_id:files.value,column:column.value,operation:operation.value};
        if(operation.value==="ratio")plan.denominator=denom.value;
        const data=await request("/api/chat/evidence",who,{document_ids:[files.value],question:q.value,table_calc:plan});
        if(!valid(ticket,who))return;
        if(!data.table)throw Error("No calculation result returned.");
        renderLedger(output,data);output.querySelector("details")?.setAttribute("open","");failed("Calculation complete using the selected saved CSV.");
      }catch(error){if(valid(ticket,who))failed(error.message);}
      finally{if(valid(ticket,who))run.disabled=false;}
    });
    run.disabled=true;
    for(const control of [files,operation,column,denom,q])control.addEventListener(control===files||control===operation?"change":"input",()=>{
      serial++;output.replaceChildren();message.textContent="";run.disabled=files.options.length===0;
    });
    box.append(hints,load,form,run,message,output);root.append(box);
    const check=()=>{if(!box.isConnected){clear();document.removeEventListener("aira:update",check);observer.disconnect();}else if(account()!==owner||temporary())clear();};
    const observer=new MutationObserver(()=>{if(!box.isConnected)check();});observer.observe(document.body,{childList:true,subtree:true});
    document.addEventListener("aira:update",check);
  }
  function screenshotHint(root, available) {
    if(!root)return;
    root.querySelector(":scope > .v3-screenshot-hint")?.remove();
    root.append(el("p",available?"Image preview only. The configured vision model may read visible details; crop or paste unreadable text. OCR is not guaranteed.":"Image interpretation is unavailable for this selected model. Use AIRA default only if vision is configured, or paste the visible error text.","muted small v3-screenshot-hint"));
  }
  window.AiraChatEvidence={renderLedger,mountFileRevisions,mountTableCalculator,screenshotHint,parseCsv,revise};
})();
