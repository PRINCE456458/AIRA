// These private commands never enter the model, call transcript or speech service.
(() => {
  "use strict";
  function parse(value){
    const text=value.trim().replace(/[?!।.]+$/u,"").trim();
    if(/^(?:what do you remember about me|show (?:my )?(?:saved )?memor(?:y|ies)|meri memory dikhao|mere baare? me(?:in)? kya yaad hai|मेरी मेमोरी दिखाओ)$/iu.test(text))return {op:"list"};
    if(/^(?:clear (?:all )?(?:my )?memor(?:y|ies)|forget everything|meri memory clear karo|sab bhool jao|सब भूल जाओ)$/iu.test(text))return {op:"clear"};
    if(/[?？]$/.test(value.trim()))return;
    const m=text.match(/^(?:please\s+)?(remember(?: this| that)?|yaad rakho|yaad rakhna|याद रखो|forget(?: this)?|bhool jao|भूल जाओ)(?:$|[,:\s-]+(.+)$)/isu);
    if(m)return {op:/^(forget|bhool|भूल)/iu.test(m[1])?"remove":"save",value:m[2]?.trim()||""};
  }
  const dialog=document.createElement("dialog");
  dialog.className="dotMemory";
  dialog.setAttribute("aria-label","Private DOT memory");
  document.body.append(dialog);
  let account,session;
  const close=()=>{session?.abort();dialog.close();dialog.replaceChildren()};
  dialog.addEventListener("cancel",e=>{e.preventDefault();close()});
  document.addEventListener("aira:update",()=>{if(dialog.open && account!==AiraApp.state.user)close()});
  window.addEventListener("hashchange",close);
  function add(tag,text,parent=dialog){
    const el=document.createElement(tag);
    if(text)el.textContent=text;
    parent.append(el);return el;
  }
  async function open(command,previous=""){
    const parsed=parse(command);
    if(!parsed||dialog.open)return;
    account=AiraApp.state.user;
    const request=session=new AbortController();
    const active=()=>session===request&&dialog.open&&account===AiraApp.state.user;
    add("button","Close").onclick=close;
    add("h2","Private memory");
    add("p","Saved notes belong to this account. These controls do not change your chats, shared Spaces or files.");
    const status=add("p");status.setAttribute("role","status");
    const body=add("section");
    dialog.showModal();
    if(!account){status.textContent="Sign in to manage saved notes.";return}
    async function api(url,data){
      const r=await fetch(url,{method:data?"POST":"GET",cache:"no-store",signal:AbortSignal.any([request.signal,AbortSignal.timeout(15000)]),
        headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
      const result=await r.json();
      if(!r.ok)throw Error(result.error||"Could not confirm the change.");
      return result;
    }
    function submit(label,fn){
      const button=add("button",label,body);
      button.onclick=async()=>{
        if(!active())return;
        button.disabled=true;
        try{
          const result=await fn();
          if(active()){body.replaceChildren();status.textContent=result}
        }catch(e){if(active()){status.textContent=e.message;button.disabled=false}}
      };
    }
    if(parsed.op==="save"){
      const note=add("textarea","",body);
      note.setAttribute("aria-label","Note to save");note.maxLength=200;
      note.value=parsed.value||previous;
      status.textContent="Review before saving. Use 3–200 characters. Keep secrets out.";
      submit("Save note",async()=>{
        const text=note.value.trim();
        if(text.length<3||text.length>200)throw Error("Enter 3–200 characters.");
        if(!(await api("/api/memories",{text})).id)throw Error("Save could not be verified.");
        return "Note saved to your account.";
      });
      note.focus();return;
    }
    status.textContent="Loading your notes…";
    try{
      const {memories}=await api("/api/memories");
      if(!active())return;
      if(!memories.length){status.textContent="No saved notes.";return}
      const removing=parsed.op!=="list";
      status.textContent=removing?"Review the checked notes. Removal is permanent.":"Your saved notes";
      const marked=[];
      for(const note of memories){
        const row=add("label","",body);
        if(removing){
          const check=add("input","",row);check.type="checkbox";
          check.checked=parsed.op==="clear" || (parsed.value||previous).toLowerCase()===note.text.toLowerCase();
          marked.push({check,note});
        }
        add("span",note.text,row);
      }
      if(removing)submit("Remove selected notes",async()=>{
        const notes=marked.filter(x=>x.check.checked).map(x=>({id:x.note.id,text:x.note.text}));
        if(!notes.length)throw Error("Select a note first.");
        if(!confirm("Permanently remove "+notes.length+" saved note(s)?"))throw Error("Cancelled. Nothing removed.");
        const result=await api("/api/dot/memory/remove",{notes,confirmed:true});
        if(result.removed!==notes.length)throw Error("Removal could not be verified.");
        return "Removed "+result.removed+" saved note(s).";
      });
    }catch(e){if(active())status.textContent=e.message}
  }
  window.DotMemory={matches:text=>!!parse(text),open};
})();
