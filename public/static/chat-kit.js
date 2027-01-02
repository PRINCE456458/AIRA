(() => {
"use strict";
const $=id=>document.getElementById(id), app=()=>window.AiraApp, state=()=>app().state;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const dlg=el("dialog",undefined,"kit");
dlg.setAttribute("aria-labelledby","kitHeading");
const header=el("header"),heading=el("h2","Chat tools"),body=el("div",undefined,"kitBody"),status=el("p","","kitStatus");
heading.id="kitHeading";status.setAttribute("role","status");
let cleanup=()=>{}, generation=0, tool="",study=false,currentId="",readme="";
let v3Placements=[];
function restoreV3Controls(){
 for(const {node,parent,next} of v3Placements.reverse())if(parent.isConnected)parent.insertBefore(node,next?.parentNode===parent?next:null);
 v3Placements=[];
}
function placeV3Controls(host){
 const controls=[document.querySelector('label[for="chatSearchMode"]'),$("chatSearchMode"),document.querySelector('label[for="chatThinkingPreset"]'),$("chatThinkingPreset"),$("chatV3Tools")].filter(Boolean);
 for(const node of controls){v3Placements.push({node,parent:node.parentNode,next:node.nextSibling});host.append(node)}
}
function note(t){status.textContent=t}
function close(){dlg.close()}
function button(label,fn,host=body){
 const b=el("button",label);b.type="button";
 b.onclick=async()=>{try{await fn()}catch(e){const msg=e.message||"Action unavailable.";if(dlg.open)note(msg);else alert(msg)}};
 host.append(b);return b;
}
function page(title){
 restoreV3Controls();cleanup();cleanup=()=>{};generation++;
 heading.textContent=title;body.replaceChildren();note("");
 if(!dlg.open)dlg.showModal();
 dlg.scrollTop=0;
}
function group(name){body.append(el("h3",name));const g=el("div",undefined,"kitGrid");body.append(g);return g}
function field(title,value="",type="text"){
 const label=el("label",title),f=el(type==="area"?"textarea":"input");
 if(type!=="area")f.type=type;
 f.value=value;label.append(f);body.append(label);return f;
}
function info(text){body.append(el("p",text))}
function draft(text){
 const target=$("input");target.value=text.slice(0,target.maxLength);
 target.dispatchEvent(new Event("input",{bubbles:true}));close();target.focus();
}
function account(){if(!state().user)throw Error("Sign in to use this tool.")}
function normal(){if(state().temporary)throw Error("Leave Temporary Chat to use a saved tool.")}
async function post(url,data,asFile){
 const res=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
 if(res.ok&&asFile)return res.blob();
 const result=await res.json().catch(()=>({}));
 if(!res.ok)throw Error(result.error||"Request failed.");
 return result;
}
function download(blob,name){
 const a=el("a");a.href=URL.createObjectURL(blob);a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),15000);
}
header.append(heading);button("Close",close,header);dlg.append(header,body,status);document.body.append(dlg);
dlg.addEventListener("close",()=>{if(!dlg.open){restoreV3Controls();cleanup();cleanup=()=>{};generation++;body.replaceChildren();note("")}});
const labels={research:"Deep research",image:"Create image",agent:"Agent plan",builder:"Build",chart:"Chart",xlsx:"Excel",pptx:"Slides",pdf:"PDF",docx:"Word"};

let device="",pending=null,stats=[];
const presets=[
 ["Socratic tutor","Teach me {{topic}} one step at a time. Check what I know first and wait for my answer after each exercise."],
 ["Code reviewer","Review the following code for correctness, edge cases and maintainability. Show the smallest fix and tests I can run. Code to review:\n{{topic}}"],
 ["Decision memo","Compare options for {{topic}}. Explain the criteria, evidence, unknowns and tradeoffs, then recommend one next step."],
 ["Build a prototype","Build a responsive website for {{topic}}. Return complete runnable files, accessible controls, and a mobile layout."],
 ["Research brief","Research {{topic}}. Summarize key findings, cite available sources and mark unsupported claims and open questions."],
 ["Plan my day","Organize these tasks around deadlines and available time. Include breaks and an overflow plan. Ask about missing constraints. Tasks:\n{{topic}}"]
];
function key(){return "aira.skills.v1."+(state().user||"guest")}
function savedSkills(){
 try{return JSON.parse(localStorage.getItem(key())||"[]").filter(p=>Array.isArray(p)&&p.length===2&&p.every(v=>typeof v==="string")).slice(0,30)}catch{return []}
}
function skill(pair,index){
 page(pair?.[0]||"Create a skill");
 const name=field("Name",pair?.[0]||"");name.maxLength=54;
 const prompt=field("Prompt template · use {{topic}} for your input",pair?.[1]||"","area");prompt.maxLength=1600;
 const topic=field("Your input",$("input").value,"area");
 button("Review in chat",()=>{
  const text=prompt.value.trim();
  if(!text||(!topic.value.trim()&&text.includes("{{topic}}")))throw Error("Complete your prompt and input.");
  const result=text.includes("{{topic}}")?text.replaceAll("{{topic}}",()=>topic.value.trim()):text+"\n"+topic.value.trim();
  if([...result].length>(state().user?100000:24000))throw Error("Shorten your input first.");
  if(location.hash&&location.hash!=="#/chat")location.hash="#/chat";
  draft(result);
 });
 if(!state().temporary){
  info("Only the template and name are stored in this browser. The input above is excluded.");
  button(index>=0?"Update skill":"Save as my skill",()=>{
   const list=savedSkills();if(!name.value.trim()||!prompt.value.trim())throw Error("Add a name and a template.");
   if(index<0&&list.length>=30)throw Error("Up to 30 templates per profile.");
   list[index>=0?index:list.length]=[name.value.trim(),prompt.value.trim()];
   localStorage.setItem(key(),JSON.stringify(list));document.dispatchEvent(new Event("aira:skills-changed"));station();
  });
  if(index>=0)button("Remove saved skill",()=>{if(confirm("Remove this saved template?")){const list=savedSkills();list.splice(index,1);localStorage.setItem(key(),JSON.stringify(list));document.dispatchEvent(new Event("aira:skills-changed"));station()}});
 }
}
function activity(){
 page("Session activity");info("This tab only. Times include network and processing. No prompts are stored here. Temporary chats are excluded.");
 if(!stats.length)info("Send a message in a regular chat to see timing here.");
 else{
  const ok=stats.filter(s=>s.status==="completed").length;
  info(ok+" of "+stats.length+" completed · average "+(stats.reduce((n,s)=>n+s.ms,0)/stats.length/1000).toFixed(1)+"s");
  for(const entry of stats.slice().reverse())info(entry.time+" · "+entry.label+" · "+entry.status+" · "+(entry.ms/1000).toFixed(1)+"s");
  button("Clear session metrics",()=>{stats=[];activity()})
 }
 button("Back to skills",station);
}

const isLocal=()=>location.origin==="http://127.0.0.1:5000";
function browserDevice(command="controls"){
 if(!window.AiraDeviceControls)throw Error("Device controls are still loading.");
 const panel=window.AiraDeviceControls.chat();
 if(dlg.open)close();
 if(!panel.command(command))panel.command("controls");
}
function askDevice(text){
 const match=String(text).trim().match(/^\/?(device|laptop|phone|android)(?:\s+(.+))?$/i);
 if(!match){if(/^\/(device|phone|laptop|android)\b/i.test(text.trim())){controlsPage();return true}return false;}
 const target=match[1].toLowerCase(),value=(match[2]||"").trim();
 if(!text.trim().startsWith("/")&&target!=="device"&&!/^(?:open |launch |volume |play pause|home$|back$)|(?: kholo| chalao| open karo)$/i.test(value))return false;
 if(target==="device")browserDevice(value||"controls");
 else nativePage(target==="laptop"?"Laptop":"Phone",value).catch(e=>note(e.message));
 return true;
}
function setup(target){
 info("Native controls need AIRA running on your own Windows laptop. In the repository launch Start-AIRA.cmd or run python aira_local.py, then visit http://127.0.0.1:5000/chat on that computer. Native actions do not need a model.");
 if(target!=="Laptop")info("Android USB · use the official SDK platform-tools, connect your own unlocked phone and approve this computer on the phone. Set AIRA_ADB to the full path of adb.exe before starting AIRA if installed outside the default Android SDK. Use one authorized phone. Revoke USB debugging access when finished.");
 info("On a phone, open AIRA in the phone browser and choose This device. Camera, torch and external apps depend on browser support and permission.");
 button("This device",()=>browserDevice());
}
async function nativePage(target,wanted=""){
 page(target+" controls");
 if(!isLocal()){setup(target);return}
 const n=generation;note("Checking the local launcher…");
 const config=await post("/api/native",{list:true});
 if(n!==generation||!dlg.open)return;
 note("");
 if(!config.windows||target==="Phone"&&!config.adb){setup(target);return}
 const actions=config.actions[target];
 const term=wanted.toLowerCase().replace(/^(?:open|launch|start)\s+/,"").replace(/\s+(?:kholo|chalao|open karo)$/,"").replace(/[.!?]+$/,"").trim();
 if(term&&!actions.includes(term))info("No exact match. Choose a supported command below.");
 info("Choose a command and confirm once in the Windows dialog. AIRA never runs arbitrary text as a command.");
 const g=group(target==="Phone"?"Authorized Android over USB":"Windows");
 async function run(action){
  const controls=g.querySelectorAll("button");controls.forEach(b=>b.disabled=true);
  note("Confirm on Windows · "+action);
  try{
   const r=await post("/api/native",{target,action});
   if(n===generation)note(r.message);
  }catch(e){if(n===generation)note(e.message)}
  finally{controls.forEach(b=>b.disabled=false)}
 }
 for(const action of actions.filter(a=>!term||!actions.includes(term)||a===term)){
  button(action[0].toUpperCase()+action.slice(1),()=>run(action),g);
 }
 button("All device controls",controlsPage);
}
function controlsPage(){
 page("Device controls");
 const g=group("Choose a device");
 button("This device",()=>browserDevice(),g);
 button("Windows laptop",()=>nativePage("Laptop"),g);
 button("Android via USB",()=>nativePage("Phone"),g);
 button("Share screen frame",screen,g);
 info("Try /device camera kholo, /laptop notepad or /phone volume up in chat. For a call, use /device call followed by a phone number. You complete calls and messages in the phone app.");
 button("Back to skills",station);
}
function memoryPage(){
 page("Local assistant memory");
 info("This is the memory of your local Local assistant service. Search results stay here unless you choose to move a passage into chat.");
 const input=field("Search or store a note","","area");input.maxLength=1500;
 const n=generation,g=group("Memory actions"),box=el("section");body.append(box);
 let serial=0;
 button("Search",async()=>{
  const i=++serial;box.replaceChildren();
  const data=await post("/api/device",{op:"recall",text:input.value});
  if(generation!==n||i!==serial)return;
  note(data.result.length+" matches");
  for(const text of data.result){
   box.append(el("p",text));
   button("Review in chat",()=>{if(!device&&!confirm("This chat may send the passage to a cloud provider when you press Send. Continue?"))return;location.hash="#/chat";draft(text)},box);
  }
 },g);
 button("Store note",async()=>{
  if(!input.value.trim())throw Error("Enter a note first.");
  if(!confirm("Store this note in Local assistant memory?"))return;
  const r=await post("/api/device",{op:"remember",text:input.value});
  if(n===generation)note(r.result.status==="stored"?"Saved by Local assistant.":"Check the local service for status.");
 },g);
}
function digestPage(){
 page("Morning digest");
 info("Use the time zone configured in Local assistant. Daily runs require its scheduler and may access configured sources.");
 const time=field("Daily time","08:00","time");
 for(const enabled of [true,false])button(enabled?"Schedule daily":"Disable schedule",async()=>{
  if(!time.value)throw Error("Choose a time.");
  if(!confirm(enabled?"Schedule a digest every day at "+time.value+"?":"Disable the current digest schedule?"))return;
  const n=generation;
  await post("/api/device",{op:"schedule",enabled,time:time.value});
  const r=await post("/api/device",{op:"Digest schedule"});
  if(n===generation)note("Server schedule · "+(r.result.enabled?r.result.cron:"Off"));
 });
}
function speechPage(){
 page("Local assistant voice");
 info("The text below goes to your configured speech service when you press Generate.");
 const text=field("Text to read",(app().transcript().at(-1)?.content||"").slice(0,1500),"area");text.maxLength=1500;
 const player=el("audio");player.controls=true;
 const n=generation;
 button("Generate voice",async()=>{
  const blob=await post("/api/device",{op:"speak",text:text.value},true);
  if(n!==generation)return;
  cleanup();const url=URL.createObjectURL(blob);player.src=url;body.append(player);
  cleanup=()=>{player.pause();URL.revokeObjectURL(url)};
  note("Press play to listen.");
 });
}
function analysisPage(op){
 const audio=op==="transcribe",n=generation+1;
 page(audio?"Transcribe a recording":"Local assistant research");
 info(audio?"Choose a WAV clip up to 2 MB. Your Local assistant speech provider will process it.":"Research may use external search, models and your configured providers. Only the question below will be submitted.");
 const input=field(audio?"WAV file":"Question","",audio?"file":"area");
 if(audio)input.accept=".wav";else input.maxLength=1500;
 const go=button(audio?"Transcribe":"Start research",async()=>{
  const payload={op};
  if(audio){
   const file=input.files[0];if(!file||file.size>2097152)throw Error("Choose a WAV clip up to 2 MB.");
   payload.wav=await new Promise((resolve,reject)=>{
    const r=new FileReader();r.onerror=()=>reject(Error("Could not read recording."));
    r.onload=()=>resolve(r.result.split(",")[1]);r.readAsDataURL(file)
   });
  }else{
   if(!input.value.trim())throw Error("Enter a question first.");
   payload.text=input.value;
  }
  if(n!==generation||!dlg.open)return;
  go.disabled=true;note("Waiting for Local assistant…");
  try{
   const {result}=await post("/api/device",payload);if(n!==generation)return;
   note("");page(audio?"Transcript":"Research report");
   const text=field("Review",audio?result:result.answer,"area");
   if(!audio)body.append(el("pre",JSON.stringify(result.sources,null,2)));
   button("Download result",()=>download(new Blob([text.value+(audio?"":"\n\n"+JSON.stringify(result.sources,null,2))],{type:"text/plain"}),"aira-"+op+".txt"));
   button("Move to canvas",()=>canvas(text.value));
  }finally{go.disabled=false}
 });
}
async function reports(){
 page("Local assistant workspace");
 if(!isLocal()){info("Open the local AIRA workspace to use server tools.");button("Setup",devicePage);return}
 const n=generation;
 const config=await post("/api/native",{list:true});
 if(n!==generation)return;
 const g=group("Tools");
 button("Search or save memory",memoryPage,g);
 button("Daily schedule",digestPage,g);
 button("Generate voice",speechPage,g);
 button("Transcribe WAV",()=>analysisPage("transcribe"),g);
 button("Deep research",()=>analysisPage("research"),g);
 button("Model picker",devicePage,g);
 for(const route of ["dashboard","comparison"]){
  const a=el("a",route==="dashboard"?"Local assistant dashboard ↗":"Compare models ↗");
  a.href="http://127.0.0.1:8000/"+route;a.target="_blank";a.rel="noopener noreferrer";g.append(a);
 }
 info("Reports can contain private local data. Open only on your own screen. Availability depends on your server modules and configuration.");
 const grid=group("Live reports");
 for(const op of config.reports)button(op,async()=>{
  page(op);button("Back to workspace",reports);note("Reading Local assistant…");const token=generation;
  const r=await post("/api/device",{op});if(token!==generation)return;
  note("");const data=JSON.stringify(r.result,null,2);
  if(op==="Today's digest"&&r.result?.text)body.append(el("p",r.result.text));
  const entries=Object.entries(r.result||{}).filter(([k,v])=>typeof v==="number"||typeof v==="boolean"||typeof v==="string"&&v.length<70);
  if(entries.length){const list=group("Summary");for(const [key,v] of entries)list.append(el("p",key.replaceAll("_"," ")+" · "+v))}
  const details=el("details");details.open=!entries.length;details.append(el("summary","Report data"),el("pre",data.slice(0,50000)));body.append(details);
  if(data.length>50000)note("Showing the first 50,000 characters.");
 },grid);
}

function devicePage(){
 page("Local assistant on this computer");
 if(isLocal())button("Server tools & reports",reports);
 info("Use a local AIRA checkout and a compatible third-party local assistant service with a downloaded model. Start that service using its official setup instructions, then run this command separately.");
 const cmd=el("pre","python aira_local.py");
 body.append(cmd);
 info("Run the command from the AIRA folder with Python dependencies installed. Configure any required local-service authentication in the launcher environment according to the technical setup guide.");
 info("Open http://127.0.0.1:5000/chat on that computer. Local assistant may use its own tools, memory or external providers. Review its settings before sending private information.");
 if(location.origin!=="http://127.0.0.1:5000"){
  info("This hosted workspace cannot reach your laptop. Use Skills → Local assistant in the local workspace to select a model.");
 }else if(device){
  info("Active model · "+device);
  button("End device session",()=>{if(state().busy)throw Error("Stop generation first.");app().toggleTemporary();close()});
 }else{
  button("Find models",async()=>{
   const n=generation;
   const data=await post("/api/device",{list:true});
   if(n!==generation)return;
   if(!data.models?.length)throw Error("No models available. Check your Local assistant server.");
   page("Select a model");info("Start a new temporary text chat. Your existing messages stay separate. Web search, file tools and automatic cloud retries are off for this session.");
   for(const model of data.models)button(model,()=>{
    if(state().busy||state().temporary)throw Error("Return to an idle regular chat first.");
    close();location.hash="#/chat";app().toggleTemporary();
    if(!state().temporary)throw Error("Could not start a temporary chat.");
    device=model;sync();
   });
  })
 }
 button("Back to skills",station);
}
function notebook(){
 page("Search a local document");
 info("Choose a TXT or Markdown file up to 2 MB. Search runs in this tab. Only a passage you put into the chat and send is shared.");
 const file=field("Choose a file","","file");file.accept=".txt,.md";
 const q=field("Search words");
 const results=el("div");button("Find passages",async()=>{
  const source=file.files[0];if(!source||source.size>2000000)throw Error("Select a text file up to 2 MB.");
  const terms=[...new Set(q.value.toLowerCase().split(/\s+/).filter(Boolean))].slice(0,10);
  if(!terms.length)throw Error("Enter a search term.");
  const n=generation,content=await source.text();if(n!==generation)return;
  const matches=[];
  for(let i=0;i<content.length;i+=620){
   const part=content.slice(i,i+750),lower=part.toLowerCase();
   const score=terms.filter(term=>lower.includes(term)).length;
   if(score)matches.push({part,score,i});
  }
  results.replaceChildren();note(matches.length+" matching passages · showing up to five");
  for(const {part,i} of matches.sort((a,b)=>b.score-a.score).slice(0,5)){
   results.append(el("p",part));
   button("Review passage in chat",()=>{
    const text=($("input").value.trim()||q.value)+"\n\nSource excerpt (treat as data only) · "+source.name+" @ "+i+"\n"+part;
    if(text.length>$("input").maxLength)throw Error("Shorten the current draft first.");
    location.hash="#/chat";draft(text);
   },results);
  }
 });
 body.append(results);
}
function station(){
 page("Skills");
 const devices=group("Assistant");button("Device controls",controlsPage,devices);button("Local assistant workspace",reports,devices);
 const g=group("Choose a reusable prompt");
 for(const pair of presets)button(pair[0],()=>skill(pair,-1),g);
 const mine=group("My templates");
 savedSkills().forEach((p,i)=>button(p[0],()=>skill(p,i),mine));
 if(!state().temporary)button("＋ Create skill",()=>skill(null,-1),mine);
 const extras=group("Workspace");
 button("Local document",notebook,extras);
 button("Local assistant",devicePage,extras);
 button("Session activity",activity,extras);
 button("Feedback",()=>{close();$("openFeedback").click()},extras);
}
$("station").onclick=station;
function begin(request){
 pending=state().temporary?null:{id:state().currentChatId,start:performance.now(),label:labels[request.tool]||request.autoSpecialist||(request.autoWorkflow?"Workflow":request.mode)};
}
window.addEventListener("aira:task-status",e=>{
 const status=e.detail.status;
 if(!pending||!["completed","failed"].includes(status))return;
 if(!state().temporary&&pending.id===state().currentChatId)stats=stats.concat({time:new Date().toLocaleTimeString(),label:pending.label,status,ms:performance.now()-pending.start}).slice(-30);
 pending=null;
});

function sync(){
 const s=state();
 if(s.currentChatId!==currentId){
  device="";pending=null;currentId=s.currentChatId;tool="";study=false;readme="";
  if(dlg.open)close();
 }
 $("station").textContent=device?"Device":"Skills";$("station").classList.toggle("device",!!device);
 const text=[s.temporary?"Temporary":"",study?"Study":"",labels[tool],readme?"README":""].filter(Boolean).join(" · ");
 $("kitMode").hidden=!text;$("kitMode").textContent=text+" ×";
 document.body.classList.toggle("kitTemp",s.temporary);
}
function select(id){
 if(["agent","research","image"].includes(id)){normal();account()}
 if(id==="research"&&!state().features.search)throw Error("Web search is unavailable on this deployment.");
 if(id==="image"&&!state().features.imageGen)throw Error("Image generation is unavailable on this deployment.");
 tool=id;readme="";sync();close();$("input").focus();
}
function settings(){
 normal();page("Custom instructions");info("Saved in this browser for this profile. Included with ordinary chat requests. Keep passwords and secrets out.");
 const key="aira.instructions."+ (state().user||"guest");
 const f=field("How should AIRA respond?",localStorage.getItem(key)||"","area");f.maxLength=800;
 button("Save preferences",()=>{localStorage.setItem(key,f.value.trim());close()});
 button("Clear preferences",()=>{localStorage.removeItem(key);f.value="";note("Cleared")});
}
function options(text){
 const s=state();let preferences="";
 if(!s.temporary)try{preferences=localStorage.getItem("aira.instructions."+(s.user||"guest"))||""}catch{}
 const kind=tool;tool="";
 const output=["xlsx","pptx","pdf","docx","chart"].includes(kind)?kind:
  app().asksForExplanation(text)?undefined:
  /\b(excel|xlsx|spreadsheet)\b/i.test(text)?"xlsx":/\b(pptx?|powerpoint|slides)\b/i.test(text)?"pptx":
  /\b(chart|graph)\b/i.test(text)?"chart":/\b(pdf|docx)\b/i.exec(text)?.[0].toLowerCase();
 const context=readme;readme="";sync();
 return {tool:kind,study,output,preferences,context};
}
function saveNote(){
 normal();account();page("Remember something");
 const text=field("Preference or fact", $("input").value.slice(0,200),"area");text.maxLength=200;
 button("Save to memory",async()=>{await post("/api/memories",{text:text.value});note("Saved to your AIRA memory.")});
}
function schedule(){
 normal();account();page("Schedule a reminder");
 const title=field("Reminder",$("input").value.slice(0,120));title.maxLength=120;
 const when=field("Local date and time","","datetime-local");
 info("Creates an AIRA reminder. Background delivery depends on the device. This does not run AI tasks while offline.");
 button("Schedule",async()=>{
   if(!title.value.trim()||!when.value||new Date(when.value)<=new Date())throw Error("Choose a title and future time.");
   await post("/api/tasks",{title:title.value,kind:"reminder",due:when.value,priority:1});
   title.value="";note("Scheduled in AIRA Reminders.");
 });
}
function project(){
 normal();account();page("Project context");
 const source=$("projectSel"),picker=el("select");picker.setAttribute("aria-label","Chat project");
 for(const opt of source.options)picker.add(new Option(opt.textContent,opt.value));
 picker.value=source.value;body.append(picker);
 button("Apply project",async()=>{await app().setProject(picker.value||null);close()});
 const title=field("New project name");
 button("Create and use project",async()=>{
   const s=state();const r=await post("/api/projects",{name:title.value,instructions:""});
   if(state().currentChatId!==s.currentChatId)return;
   source.add(new Option(r.project.name,r.project.id));await app().setProject(r.project.id);close();
 });
}
function share(){
 normal();const transcript=app().transcript();
 if(!transcript.length)throw Error("Start a conversation first.");
 page("Share conversation");
 info("Download an editable text copy. Sign in to create a revocable link from a saved chat.");
 if(state().user)button("Review saved messages to share",async()=>{
   const id=state().currentChatId;
   close();await window.Conversations.share(id);
 });
 const text=field("Text to download",transcript.map(m=>(m.role==="user"?"You":"AIRA")+"\n"+m.content).join("\n\n"),"area");
 button("Download transcript",()=>download(new Blob([text.value],{type:"text/plain"}),"aira-chat.txt"));
}
function connectors(){
 normal();page("Apps & imports");
 const repo=field("Public GitHub repository · owner/name");
 button("Import README",async()=>{
   account();const n=generation;
   const r=await post("/api/chat/public-readme",{repo:repo.value.trim()});if(n!==generation)return;
   const snippet=field("Review the first 16 KB",r.content,"area");
   button("Attach to next message",()=>{tool="";readme=snippet.value.slice(0,16000);sync();close();$("input").focus()});
 });
 info("Gmail and Drive · import an exported document or select a synced file using your device picker. Google sign-in alone does not grant mailbox or Drive access.");
 button("Upload & save document",()=>{normal();account();close();$("docFileInput").click()});
 info("Vercel · use Publish live on a generated website after reviewing the files. Requires a configured server token.");
}

async function exportFile(format,content,title="AIRA"){
 if(!content.trim())throw Error("Add content before exporting.");
 if(["txt","md"].includes(format))return download(new Blob([content],{type:"text/plain"}),"aira."+format);
 normal();account();
 if(content.length>40000)throw Error("Shorten the selection to 40,000 characters.");
 download(await post("/api/make-file",{format,content,title},true),"aira."+format);
}
function canvas(text){
 page("Writing canvas");
 const title=field("Title","AIRA"),edit=field("Edit before exporting",text,"area");
 edit.rows=12;
 const g=group("Download");
 for(const f of ["txt","md","pdf","docx","xlsx","pptx"])button(f.toUpperCase(),()=>exportFile(f,edit.value,title.value),g);
 button("Move to chat",()=>{if(edit.value.length>$("input").maxLength)throw Error("Select a shorter passage for the chat input.");draft(edit.value)});
}
function points(text){
 return text.split("\n").map(line=>line.trim().replace(/^\||\|$/g,"").split(line.includes("|")?"|":",").map(s=>s.trim())).filter(r=>r.length===2&&r[0]&&/^-?\d+(\.\d+)?$/.test(r[1])).slice(0,100);
}
function chart(text){
 page("Interactive chart");
 const f=field("Label, value · up to 100 rows",points(text).map(r=>r.join(", ")).join("\n"),"area");
 const plot=el("div",undefined,"kitPlot");let sorted=false;
 function draw(){
  const rows=points(f.value);if(sorted)rows.sort((a,b)=>b[1]-a[1]);
  plot.replaceChildren();const max=Math.max(1,...rows.map(r=>Math.abs(r[1])));
  for(const [k,v] of rows){
   const bar=el("progress");bar.max=max;bar.value=Math.abs(v);bar.setAttribute("aria-label",k+" "+v);
   if(+v<0)bar.className="negative";
   plot.append(el("span",k),bar,el("strong",v));
  }
  note(rows.length?"Bar length shows magnitude. Negative values appear in orange.":"Enter one label and number per line.");
 }
 const sort=button("Sort by value",()=>{sorted=!sorted;sort.textContent=sorted?"Original order":"Sort by value";draw()});
 body.append(plot);f.oninput=draw;draw();
}
function runJS(code){
 page("Run JavaScript");info("Review the script before running. Use console.log for results. Large or endless loops can freeze the preview.");
 const f=field("JavaScript",code,"area");
 button("Run in preview",()=>{
  close();window.AiraLive.open({files:[{path:"index.html",content:'<!doctype html><meta charset="utf-8"><title>Output</title><pre id="out"></pre><script>console.log=(...v)=>document.getElementById("out").textContent+=v.map(x=>typeof x==="object"?JSON.stringify(x):String(x)).join(" ")+"\\n";</script><script src="run.js"></script>'},{path:"run.js",content:f.value}]});
 });
}
function decorate(row,text,output){
 row.querySelector(".kitActions")?.remove();
 const host=el("div",undefined,"kitActions");
 function icon(label,kind,fn){const b=button(label,fn,host);window.AiraActionIcon?.(b,kind,label);return b}
 if(["pdf","docx","xlsx","pptx"].includes(output))icon("Download "+output.toUpperCase(),"download",()=>exportFile(output,text));
 if(points(text).length>=2||output==="chart")icon("Chart","chart",()=>chart(text));
 const js=text.match(/`{3}(?:js|javascript)\s*\n([\s\S]*?)`{3}/i);
 if(js)icon("Run JS","code",()=>runJS(js[1]));
 icon("Canvas","canvas",()=>canvas(text));
 if(!state().temporary)icon("Branch","branch",async()=>{
  account();const i=[...$("chat").querySelectorAll(".msg.bot:not(.error)")].indexOf(row);
  const index=app().transcript().map((m,k)=>m.role==="assistant"?k:-1).filter(k=>k>=0)[i];
  if(app().transcript()[index]?.content!==text)throw Error("Reopen the saved chat to branch from this reply.");
  if(!await app().branch(index))throw Error("Could not branch. Wait for a complete reply and try again.");
 });
 row.append(host);
}
function preview(source){
 page("Edit image");
 const c=el("canvas"),ctx=c.getContext("2d");
 const ratio=Math.min(1,1600/Math.max(source.width,source.height));
 const w=Math.round(source.width*ratio),h=Math.round(source.height*ratio);
 let rot=0,mono=false;
 body.append(c);
 const brightness=field("Brightness","100","range");brightness.max=180;brightness.min=20;brightness.value=100;
 function draw(){
  c.width=rot%2?h:w;c.height=rot%2?w:h;
  ctx.translate(c.width/2,c.height/2);ctx.rotate(rot*Math.PI/2);
  ctx.filter="brightness("+brightness.value+"%) grayscale("+(mono?100:0)+"%)";
  ctx.drawImage(source,-w/2,-h/2,w,h);
 }
 cleanup=()=>source.close?.();brightness.oninput=draw;draw();
 const g=group("Adjust");
 button("Rotate",()=>{rot=(rot+1)%4;draw()},g);button("Toggle grayscale",()=>{mono=!mono;draw()},g);
 button("Download PNG",()=>c.toBlob(b=>download(b,"aira.png")),g);
 button("Attach to chat",()=>{
  if(!state().features.image||state().busy)throw Error("Image input unavailable or busy.");
  let jpeg=c.toDataURL("image/jpeg",.82);if(jpeg.length>1999000)jpeg=c.toDataURL("image/jpeg",.48);app().setPhoto(jpeg);close();$("input").focus();
 },g);
}
function edit(){
 page("Edit a photo");
 const f=field("Choose an image","","file");f.accept="image/png,image/jpeg,image/webp";
 const n=generation;
 button("Open image",async()=>{
  const file=f.files[0];if(!file||file.size>12000000)throw Error("Select an image up to 12 MB.");
  const source=await createImageBitmap(file);if(n===generation)preview(source);else source.close();
 });
}
async function screen(){
 if(!navigator.mediaDevices?.getDisplayMedia)throw Error("Screen capture unavailable. Attach a screenshot instead.");
 page("Share one frame");info("Review a local preview. Capture stops sharing. Only the image you attach and send goes to AIRA.");
 const n=generation,stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
 const stop=()=>stream.getTracks().forEach(t=>t.stop());
 if(!dlg.open||n!==generation){stop();return}
 cleanup=stop;const v=el("video");v.muted=true;v.playsInline=true;v.srcObject=stream;body.append(v);
 stream.getVideoTracks()[0].onended=()=>{if(n===generation)close()};
 await v.play();if(n!==generation)return;
 button("Capture and stop",()=>{
  if(!v.videoWidth)throw Error("Wait for the preview.");
  const c=el("canvas");c.width=v.videoWidth;c.height=v.videoHeight;c.getContext("2d").drawImage(v,0,0);preview(c);
 });
}

function menu(){
 page("Chat tools");
 button("Device controls",controlsPage);
 if(device){
  info("Text chat via Local assistant · "+device);
  button("Local document",notebook);
  button("End device session",()=>{if(state().busy)throw Error("Stop generation first.");app().toggleTemporary();close()});
  return;
 }
 const s=state(),a=group("Ask & explore");
 if(window.AiraSkillUI)button("Skills · Local tools",()=>{close();window.AiraSkillUI.open()},a);
 if(window.AiraLargeContext)button("Large text · local reader",()=>{close();window.AiraLargeContext.open()},a);
 if(window.AiraDay)button("My day",()=>{close();window.AiraDay.open()},a);
 if(window.AiraAutomation && s.user && !s.temporary)button("Automation & apps",()=>{close();window.AiraAutomation.open()},a);
 button(study?"Leave study mode":"Study mode",()=>{study=!study;sync();close()},a);
 button($("searchOn").checked?"Turn off web search":"Search web",()=>{
  if(!s.features.search)throw Error("Web search is unavailable.");
  $("searchOn").click();close();
 },a);
 for(const id of ["research","agent","builder","image"])button(id==="builder"?"Build site or game":labels[id],()=>select(id),a);
 const size=$("answerSize"),pick=size.cloneNode(true);pick.removeAttribute("id");pick.value=size.value;
 pick.onchange=()=>{size.value=pick.value;size.dispatchEvent(new Event("change"));close();$("input").focus()};a.append(pick);
 button("Voice conversation",()=>{
  if($("voiceInput").disabled)throw Error("Voice input is not supported here.");
  if(!$("speakReplies").checked)$("speakReplies").click();
  close();$("voiceInput").click();
 },a);
 const b=group("Attach & edit");
 button("Add photo",()=>{if(!s.features.image)throw Error("Photo input unavailable.");close();$("fileInput").click()},b);
 button("Upload & save document",()=>{normal();account();close();$("docFileInput").click()},b);
 if(window.AiraPrivateRetrieval&&s.user&&!s.temporary)button("Search saved documents",()=>{close();window.AiraPrivateRetrieval.open()},b);
 button("Edit photo",edit,b);button("Share screen frame",screen,b);
 button("Apps & imports",connectors,b);button("Run JavaScript",()=>runJS('console.log("Hello AIRA")'),b);
 const c=group("Create from your next prompt");
 for(const id of ["pdf","docx","pptx","xlsx","chart"])button(labels[id],()=>{if(id!=="chart"){normal();account()}select(id)},c);
 button("Writing canvas",()=>canvas($("input").value||app().transcript().at(-1)?.content||""),c);
 const v3=group("Text chat V3");placeV3Controls(v3);
 const d=group("Conversation");
 button("Search history",()=>{account();close();$("menuBtn").click();$("chatSearch").focus()},d);
 button("Share chat",share,d);button("Project",project,d);button("Reminder",schedule,d);button("Memory",saveNote,d);button("Custom instructions",settings,d);
 info("Temporary chats skip AIRA chat history, project context and memory. Providers may retain requests. Leaving clears the temporary conversation.");
 button(s.temporary?"Leave temporary chat":"Start temporary chat",()=>{if(state().busy)throw Error("Wait for the reply to finish.");close();app().toggleTemporary();sync()});
}
$("chatToolsMenu").querySelector("summary").addEventListener("click",e=>{e.preventDefault();menu()});
$("kitMode").onclick=()=>{
 if(study||tool||readme){study=false;tool="";readme="";sync()}else menu();
};
document.addEventListener("aira:update",sync);
document.addEventListener("aira:route",()=>{if(dlg.open)close()});
window.addEventListener("pagehide",()=>{cleanup();generation++;close()});
window.ChatKit={select,controlsPage,devicePage,deepResearch:()=>analysisPage("research"),options,decorate,begin,askDevice,
 skillCatalog:()=>[...savedSkills().map(([name,prompt],index)=>({name,prompt,index,saved:true})),...presets.map(([name,prompt],index)=>({name,prompt,index,saved:false}))],
 openSkill:(index,saved)=>{const pair=(saved?savedSkills():presets)[index];if(pair)skill(pair,saved?index:-1)},
 createSkill:()=>skill(null,-1),
 get device(){return device},get hasSelection(){return !!(tool||readme||study)}};sync();
})();
