(() => {
"use strict";
const $=id=>document.getElementById(id), app=()=>window.AiraApp, state=()=>app().state;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const dlg=el("dialog",undefined,"kit");
dlg.setAttribute("aria-labelledby","kitHeading");
const header=el("header"),heading=el("h2","Chat tools"),body=el("div",undefined,"kitBody"),status=el("p","","kitStatus");
heading.id="kitHeading";status.setAttribute("role","status");
let cleanup=()=>{}, generation=0, tool="",study=false,currentId="",readme="";
function note(t){status.textContent=t}
function close(){dlg.close()}
function button(label,fn,host=body){
 const b=el("button",label);b.type="button";
 b.onclick=async()=>{try{await fn()}catch(e){const msg=e.message||"Action unavailable.";if(dlg.open)note(msg);else alert(msg)}};
 host.append(b);return b;
}
function page(title){
 cleanup();cleanup=()=>{};generation++;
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
dlg.addEventListener("close",()=>{if(!dlg.open){cleanup();cleanup=()=>{};generation++;body.replaceChildren();note("")}});
const labels={research:"Deep research",image:"Create image",agent:"Agent plan",builder:"Build",chart:"Chart",xlsx:"Excel",pptx:"Slides",pdf:"PDF",docx:"Word"};
function sync(){
 const s=state();
 if(s.currentChatId!==currentId){
  currentId=s.currentChatId;tool="";study=false;readme="";
  if(dlg.open)close();
 }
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
 page("Share a text snapshot");info("Anyone with this link can read this copy. It cannot be revoked. Review or remove private information before copying. No files or images are included.");
 const text=field("Text to share",transcript.map(m=>(m.role==="user"?"You":"AIRA")+"\n"+m.content).join("\n\n"),"area");
 button("Copy snapshot link",async()=>{
  const url=location.origin+"/static/chat-copy.html#"+encodeURIComponent(text.value);
  if(url.length>28000)throw Error("Shorten the selection or download the transcript.");
  await navigator.clipboard.writeText(url);note("Link copied.");
 });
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
 button("Choose document",()=>{account();close();$("docFileInput").click()});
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
 if(["pdf","docx","xlsx","pptx"].includes(output))button("Download "+output.toUpperCase(),()=>exportFile(output,text),host);
 if(points(text).length>=2||output==="chart")button("Chart",()=>chart(text),host);
 const js=text.match(/\x60{3}(?:js|javascript)\s*\n([\s\S]*?)\x60{3}/i);
 if(js)button("Run JS",()=>runJS(js[1]),host);
 button("Canvas",()=>canvas(text),host);
 if(!state().temporary)button("Branch",async()=>{
  account();const i=[...$("chat").querySelectorAll(".msg.bot:not(.error)")].indexOf(row);
  const index=app().transcript().map((m,k)=>m.role==="assistant"?k:-1).filter(k=>k>=0)[i];
  if(app().transcript()[index]?.content!==text)throw Error("Reopen the saved chat to branch from this reply.");
  if(!await app().branch(index))throw Error("Could not branch. Wait for a complete reply and try again.");
 },host);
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
 const s=state(),a=group("Ask & explore");
 button(study?"Leave study mode":"Study mode",()=>{study=!study;sync();close()},a);
 button($("searchOn").checked?"Turn off web search":"Search web",()=>{
  if(!s.features.search)throw Error("Web search is unavailable.");
  $("searchOn").click();close();
 },a);
 for(const id of ["research","agent","builder","image"])button(id==="builder"?"Build site or game":labels[id],()=>select(id),a);
 const size=$("answerSize"),pick=size.cloneNode(true);pick.removeAttribute("id");pick.value=size.value;
 pick.onchange=()=>{size.value=pick.value;size.dispatchEvent(new Event("change"))};a.append(pick);
 button("Voice conversation",()=>{
  if($("voiceInput").disabled)throw Error("Voice input is not supported here.");
  if(!$("speakReplies").checked)$("speakReplies").click();
  close();$("voiceInput").click();
 },a);
 const b=group("Attach & edit");
 button("Add photo",()=>{if(!s.features.image)throw Error("Photo input unavailable.");close();$("fileInput").click()},b);
 button("Upload document",()=>{normal();account();close();$("docFileInput").click()},b);
 button("Edit photo",edit,b);button("Share screen frame",screen,b);
 button("Apps & imports",connectors,b);button("Run JavaScript",()=>runJS('console.log("Hello AIRA")'),b);
 const c=group("Create from your next prompt");
 for(const id of ["pdf","docx","pptx","xlsx","chart"])button(labels[id],()=>{if(id!=="chart"){normal();account()}select(id)},c);
 button("Writing canvas",()=>canvas($("input").value||app().transcript().at(-1)?.content||""),c);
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
window.ChatKit={options,decorate};sync();
})();
