// Explicit local file revisions from completed answer text. No execution,
// server write, provider call, automatic download or durable Temporary state.
(() => {
 "use strict";
 const types={txt:"text/plain",md:"text/markdown",json:"application/json",csv:"text/csv",js:"text/plain",py:"text/plain",html:"text/plain",css:"text/plain"};
 const aliases={markdown:"md",javascript:"js",python:"py",text:"txt"};
 function extract(content,type){
   if(typeof content!=="string"||!Object.hasOwn(types,type))throw Error("Choose a supported file format.");
   if(type==="txt"||type==="md")return content;
   const pattern=/```([A-Za-z0-9_-]+)[ \t]*\r?\n([\s\S]*?)\r?\n```/g;
   const blocks=[...content.matchAll(pattern)].filter(m=>(aliases[m[1].toLowerCase()]||m[1].toLowerCase())===type);
   if(blocks.length===1)return blocks[0][2];
   if(!blocks.length&&["json","csv"].includes(type))return content;
   throw Error("Use one clearly labelled "+type+" block in the answer, or paste the exact file contents.");
 }
 function validate(text,type){
   if(typeof text!=="string"||!text.trim()||text.includes("\0"))throw Error("Enter nonempty readable file contents.");
   const bytes=new TextEncoder().encode(text);if(bytes.length>524288)throw Error("Local file exceeds 512 KB.");
   if(type==="json")JSON.parse(text);
   if(type==="csv"){
      if(!window.AiraChatEvidence)throw Error("CSV validation unavailable.");
      const rows=window.AiraChatEvidence.parseCsv(text);
      if(rows.length<2)throw Error("CSV needs a header and data.");
      // Do not create spreadsheets containing active formulas from untrusted model cells.
      for(const row of rows)for(const cell of row){const t=cell.trimStart();if(/^[=+\-@]/.test(t)&&!/^[+-]?\d+(?:\.\d+)?$/.test(t))throw Error("CSV contains a formula-like cell. Review and remove it before download.");}
   }
   return bytes;
 }
 function name(raw,type){const stem=String(raw||"aira-answer").replace(/[^A-Za-z0-9._-]/g,"_").replace(/^\.+/,"").replace(/\.[A-Za-z0-9]+$/,"").slice(0,80)||"aira-answer";return stem+"."+type;}
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
 function mount(root,{owner,source}){
   const original=owner(),versions=[];let generation=0,binding=null;
   const type=el("select");type.setAttribute("aria-label","File format");for(const t of Object.keys(types)){const o=el("option",t.toUpperCase());o.value=t;type.append(o);}
   const filename=el("input");filename.value="aira-answer";filename.setAttribute("aria-label","Filename");
   const text=el("textarea");text.rows=10;text.setAttribute("aria-label","File content preview");
   const status=el("p");status.setAttribute("role","status");const list=el("div");
   function button(label,fn){const b=el("button",label);b.type="button";b.onclick=fn;return b}
   function active(){return root.isConnected&&owner()===original}
   function draw(){list.replaceChildren();versions.forEach((v,i)=>{
       const item=el("div");item.append(el("p","Version "+(i+1)+" · "+v.filename+" · "+v.bytes.length+" bytes · source answer "+(v.answerIndex+1)));
       item.append(button("Preview version "+(i+1),()=>{if(active()){text.value=v.text;type.value=v.type;binding={index:v.answerIndex,content:v.sourceContent};}}),
       button("Copy version "+(i+1),async()=>{if(active())try{await navigator.clipboard.writeText(v.text);status.textContent="Copied exact content."}catch{status.textContent="Copy unavailable."}}),
       button("Download version "+(i+1),()=>{if(!active())return;const url=URL.createObjectURL(new Blob([v.bytes],{type:types[v.type]}));const a=el("a");a.href=url;a.download=v.filename.replace(/\.[a-z]+$/i,"-v"+(i+1)+"."+v.type);a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)}));list.append(item);
   })}
   const load=button("Load completed answer",()=>{try{if(!active())return;const src=source();if(!src||!Number.isInteger(src.index))throw Error("No completed answer is available.");text.value=extract(src.content,type.value);binding=src;status.textContent="Review the exact contents before creating a version."}catch(e){status.textContent=e.message}});
   const save=button("Create downloadable version",()=>{try{if(!active()||!binding)throw Error("Load a completed answer first.");if(versions.length>=10)throw Error("Download existing versions and start a new local session.");const bytes=validate(text.value,type.value);versions.push({filename:name(filename.value,type.value),bytes,text:text.value,type:type.value,answerIndex:binding.index,sourceContent:binding.content});draw();status.textContent="Version created locally. Earlier versions unchanged. This is a file, not a runtime test."}catch(e){status.textContent=e.message}});
   root.append(el("p","Create or revise a local file only after reviewing real completed answer text. No code runs, no uploads. Versions are retained only while this panel is open; download before closing."),type,filename,load,text,save,status,list);
   const check=()=>{if(!active()){versions.length=0;binding=null;list.replaceChildren();text.value="";generation++;document.removeEventListener("aira:update",check)}};
   document.addEventListener("aira:update",check);return ()=>{versions.length=0;binding=null;document.removeEventListener("aira:update",check);root.replaceChildren();};
 }
 window.AiraChatV3LocalFiles={mount,extract,validate};
})();
