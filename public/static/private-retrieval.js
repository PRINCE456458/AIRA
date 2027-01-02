// Owner-scoped saved-file lexical + sparse-vector retrieval. No model or network until explicit Chat Send.
(() => {
  "use strict";
  const K=window.AiraKit, {el,input,button,field,status,say}=K;
  const app=()=>window.AiraApp;
  const account=()=>{const s=app()?.state;return s?.user&&s?.accountId!=null&&!s.temporary?String(s.accountId):null};
  let openDialog=null;
  function open(){
    const owner=account();
    if(!owner)return K.toast("Sign in to a regular chat to search private saved documents.",true);
    openDialog?.dismiss();
    const dialog=el("dialog","v3-library-dialog private-retrieval-dialog");
    const heading=el("h2","","Search saved documents");heading.id="privateRetrievalHeading";
    dialog.setAttribute("aria-labelledby",heading.id);
    const head=el("div","v3-library-row v3-library-head");
    const close=button("Close","ghost",()=>dismiss());head.append(heading,close);
    const desc=el("p","v3-library-muted","Find relevant passages in your saved extracted text (newest ten files unless selected). Local keyword + sparse term-vector ranking; no semantic embeddings, external vector database, web search, AI request or document changes. Select files before opening a private evidence-only chat draft.");
    const query=input("search",{maxlength:400,placeholder:"Find a topic, phrase or detail", "aria-label":"Search saved document text"});
    const scope=el("fieldset","private-retrieval-scope");scope.append(el("legend","","Choose files (optional for search)"));
    const list=el("div","private-retrieval-list"),msg=status(),out=el("div","v3-library-list");scope.append(list);
    const form=el("form","v3-library-body"),actions=el("div","v3-library-row");
    const find=button("Search full saved text","primary");find.type="submit";find.disabled=true;
    const chat=button("Open selected files in Chat","ghost",()=>prepareChat());chat.disabled=true;
    const docsLink=el("a","ghost linkbtn","Manage saved documents");docsLink.href="#/files";docsLink.onclick=()=>dismiss();
    actions.append(find,chat,docsLink);form.append(field("Search phrase / question",query),scope,actions,msg,out);
    dialog.append(head,desc,form);
    let disposed=false, revision=0, docs=[], ready=false,selected=new Set(), pending=null;
    const alive=()=>!disposed&&dialog.open&&account()===owner;
    function sync(){find.disabled=!ready||!docs.length||!!pending;chat.disabled=!ready||!selected.size||selected.size>5||!query.value.trim()}
    function dismiss(){
      if(disposed)return;disposed=true;revision++;pending?.abort();pending=null;
      document.removeEventListener("aira:update",guard);
      if(dialog.open)dialog.close();dialog.remove();if(openDialog?.dialog===dialog)openDialog=null;
    }
    function guard(){if(!alive())dismiss()}
    dialog.addEventListener("close",dismiss,{once:true});dialog.addEventListener("cancel",e=>{e.preventDefault();dismiss()});
    document.addEventListener("aira:update",guard);
    document.body.append(dialog);openDialog={dialog,dismiss};dialog.showModal();
    async function request(path,body,signal){
      const response=await fetch(path,{method:body?"POST":"GET",credentials:"same-origin",cache:"no-store",signal,
        headers:{"Accept":"application/json","X-Aira-Owner":owner,...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined});
      const data=await response.json().catch(()=>({}));
      if(response.status===401)void app()?.sessionIssue?.();
      if(!response.ok)throw Error(data.error||"Could not search private files.");return data;
    }
    function changed(){revision++;pending?.abort();pending=null;out.replaceChildren();say(msg,"");sync()}
    query.addEventListener("input",changed);
    function renderDocs(){
      list.replaceChildren();
      for(const doc of docs){
        const label=el("label","private-retrieval-choice"),check=input("checkbox",{"aria-label":"Select "+doc.name});
        check.checked=selected.has(doc.id);
        check.addEventListener("change",()=>{check.checked?selected.add(doc.id):selected.delete(doc.id);changed()});
        label.append(check,el("span","",doc.name));list.append(label);
      }
      if(!docs.length)list.append(el("p","v3-library-muted","No saved documents yet. Upload a file before searching."));sync();
    }
    async function load(){
      try{const data=await request("/api/docs",null,AbortSignal.timeout(20000));if(!alive())return;
        docs=Array.isArray(data.docs)?data.docs:[];ready=true;renderDocs();
      }catch(error){if(alive())say(msg,error.message,true)}
    }
    form.onsubmit=async event=>{
      event.preventDefault();if(!alive()||!ready||pending)return;
      const value=query.value.trim();if(!value)return say(msg,"Enter a search phrase.",true);
      const ticket=++revision,controller=new AbortController();pending=controller;sync();
      const timer=setTimeout(()=>controller.abort(),20000);out.replaceChildren();say(msg,"Searching private saved text…");
      try{
        const data=await request("/api/docs/retrieve",{query:value,...(selected.size?{document_ids:[...selected]}:{})},controller.signal);
        if(!alive()||ticket!==revision)return;
        say(msg,`${data.documents_searched} saved files searched · ${data.matching_passages} matching passages · no AI request`);
        if(!data.results?.length)out.append(el("p","v3-library-muted","No matching saved passage found. Try another word or phrase."));
        for(const r of data.results||[]){
          const card=el("article","v3-library-card private-retrieval-result");
          card.append(el("h3","",`[${r.label}] ${r.name}`),el("p","v3-library-muted",`Saved text: characters ${r.saved_text_start}–${r.saved_text_end_exclusive} (end exclusive), lines ${r.saved_text_line_start}–${r.saved_text_line_end}.`),el("pre","",r.text));
          const select=button(selected.has(r.document_id)?"Already selected":"Select this file","ghost",()=>{
            selected.add(r.document_id);renderDocs();sync();select.textContent="Selected";select.disabled=true;
          });
          select.disabled=selected.has(r.document_id);card.append(select);out.append(card);
        }
        out.append(el("p","v3-library-muted",data.coverage||"Saved extracted text only."));
      }catch(error){if(alive()&&ticket===revision)say(msg,error.name==="AbortError"?"Search timed out. Try again.":error.message,true)}
      finally{clearTimeout(timer);if(pending===controller){pending=null;sync()}}
    };
    function prepareChat(){
      if(!alive()||app().state.busy||selected.size<1||selected.size>5||!query.value.trim())return say(msg,"Choose one to five files and finish the current chat first.",true);
      if(document.getElementById("input")?.value?.trim()&&!confirm("Replace the unsent chat draft with this selected-file question?"))return;
      const files=docs.filter(d=>selected.has(d.id));if(files.length!==selected.size)return say(msg,"Reload the saved-file list and choose again.",true);
      const question=query.value.trim();dismiss();app().startChat("aira");
      if(!app().referenceSelected(files))return K.toast("Could not attach the selected saved files.",true);
      location.hash="#/chat";app().prefillInput("Use only my selected files.\n"+question);
      K.toast("Selected-file draft ready. Send it when you are ready; no web or memory will be used.");
    }
    load();
  }
  function addEntry(root){
    if(root?.firstElementChild&&!root.querySelector(".private-retrieval-entry")&&app()?.state?.user){
      const entry=el("div","private-retrieval-entry");entry.append(button("Search saved documents","ghost",open),el("span","muted small","Private retrieval · keyword + local vector ranking · no provider needed"));
      root.firstElementChild.after(entry);
    }
  }
  const routes=["files","docs","research","plugins"];
  for(const key of routes){
    const view=window.AiraViews?.[key];if(!view?.show)continue;
    const previous=view.show;
    view.show=function(root,...args){
      const result=previous.call(this,root,...args);
      if(result?.then)return result.then(value=>{addEntry(root);return value});addEntry(root);return result;
    };
  }
  // Initial route may have rendered before this deferred script loads; add to
  // the existing view as well, including when authentication is established.
  function scan(){for(const route of routes)addEntry(document.getElementById("view-"+route))}
  document.addEventListener("aira:update",scan);scan();
  window.AiraPrivateRetrieval={open};
})();
