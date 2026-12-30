(() => {
  "use strict";
  const K=window.AiraKit,V=window.AiraViews, app=window.AiraApp;
  const {el,card,input,textarea,field,button,select,call,toast}=K;
  const row=(...children)=>{const box=el("div","moreActions");box.append(...children);return box};
  const link=(label,href)=>{const a=el("a","ghost linkbtn",label);a.href=href;return a};
  const action=(label,fn,cls="ghost")=>button(label,cls,fn);
  const text=(label,max=100)=>input("text",{placeholder:label,maxlength:max,"aria-label":label});
  function page(id,description,section,build){
    const feature=window.AiraFeatures.find(f=>f.id===id);
    V[id]={async show(root){
      const user=K.user(), ticket=Symbol();
      root.moreTicket=ticket;root.replaceChildren();
      if(feature.account&&!user)return K.needLogin(root,"Sign in to use "+feature.label);
      K.pageHead(root,feature.label,description);
      const box=card(), loading=K.spinner("Loading…");
      root.append(box);box.append(loading);
      const active=()=>root.moreTicket===ticket&&K.user()===user;
      const result=section?await call("/api/more/"+section):{ok:true,data:{}};
      if(!active())return;
      box.replaceChildren();
      if(!result.ok){box.append(K.empty(result.data.error||"Could not load."),action("Retry",()=>V[id].show(root)));return}
      let saving=false;
      async function save(value){
        if(!active()||saving)return false;
        saving=true;
        const r=await call("/api/more/"+section,"PUT",{value});
        saving=false;
        if(!active())return false;
        toast(r.ok?"Saved":r.data.error||"Save failed",!r.ok);
        return r.ok;
      }
      build(box,result.data.value,save,active);
    }};
  }
  page("personalization","Choose how AIRA responds in your regular chats.","profile",(box,data,save)=>{
    const controls={nickname:text("Nickname",80),occupation:text("Occupation",120),about:textarea(3,{maxlength:800}),
      language:text("Auto, English, Hindi, Hinglish…",50),
      personality:select(["Default","Friendly","Professional","Creative","Direct","Socratic","Technical","Candid","Efficient","Teacher"]),
      style:select(["Adaptive","Concise","Detailed","Step by step"]),
      instructions:textarea(4,{maxlength:2000})};
    const names=["Nickname","Occupation","About you","Language","Personality","Response style","Custom instructions"];
    Object.entries(controls).forEach(([key,c],i)=>{if(data?.[key])c.value=data[key];box.append(field(names[i],c))});
    box.append(row(action("Save preferences",()=>save(Object.fromEntries(Object.entries(controls).map(([k,c])=>[k,c.value.trim()]))),"primary"),
      link("Manage memory","#/memory"),action("Reset",async()=>{if(await save({}))V.personalization.show(box.parentElement)})));
  });

  const sessionKey=id=>"aira.gpt."+K.user()+"."+id;
  function assistant(id){try{return sessionStorage.getItem(sessionKey(id))}catch{return null}}
  function start(prompt,custom){
    app.startChat("aira");
    if(custom)try{sessionStorage.setItem(sessionKey(app.state.currentChatId),custom.id)}
    catch{return toast("Enable session storage to start a custom assistant.",true)}
    location.hash="#/chat";app.prefillInput(prompt||"");
    if(custom)toast("Using "+custom.name+" in this tab");
  }
  page("gpts","Choose a specialist or build a private assistant for this tab.","assistants",(box,data,save)=>{
    let list=data||[];
    const search=text("Search assistants"),editor=el("div"),cards=el("div","moreCards");
    const templates=[["Writing coach","Revise a draft while preserving my voice. Ask for the draft."],
      ["Code reviewer","Review code for bugs and suggest tests. Ask for my code."],
      ["Exam tutor","Teach one idea at a time and check my attempt. Ask for my topic."]];
    async function update(next){if(await save(next)){list=next;editor.replaceChildren();search.value="";render()}}
    function edit(item={}){
      const name=text("Name",80),description=text("Description",300),instructions=textarea(5,{maxlength:4000}),starter=text("Starter message",300);
      Object.entries({name,description,instructions,starter}).forEach(([k,c])=>c.value=item[k]||"");
      editor.replaceChildren(field("Name",name),field("Description",description),field("Instructions",instructions),field("Conversation starter",starter),
        row(action("Save assistant",()=>{
          if(!name.value.trim()||!instructions.value.trim())return toast("Enter a name and instructions.",true);
          const next={id:item.id||crypto.randomUUID(),name:name.value.trim(),description:description.value,instructions:instructions.value,starter:starter.value};
          update([next,...list.filter(x=>x.id!==next.id)]);
        },"primary"),action("Cancel",()=>editor.replaceChildren())));
      name.focus();
    }
    function render(){
      cards.replaceChildren();
      for(const a of [...list,...templates.map(([name,description])=>({name,description}))]){
        if(!(a.name+" "+a.description).toLowerCase().includes(search.value.toLowerCase()))continue;
        const c=card(a.name,a.description),buttons=row(action("Start chat",()=>start(a.id?a.starter:a.description,a.id?a:null),"primary"));
        if(a.id)buttons.append(action("Edit",()=>edit(a)),action("Duplicate",()=>edit({...a,id:null,name:a.name.slice(0,72)+" copy"})),
          action("Delete",()=>{if(confirm("Delete this assistant?"))update(list.filter(v=>v.id!==a.id))}));
        else buttons.append(action("Customize",()=>edit({...a,instructions:a.description})));
        c.append(buttons);cards.append(c);
      }
      if(!cards.childElementCount)cards.append(K.empty("No matching assistants."));
    }
    search.oninput=render;box.append(row(search,action("Create GPT",()=>edit(),"primary")),editor,cards);render();
  });

  async function model(prompt,study,signal){
    const current=app.state;
    if(current.chatRequiresSignIn&&!current.user)throw Error("Sign in free to use this feature. Your input has not been cleared.");
    const r=await fetch("/api/chat",{method:"POST",signal,headers:{"Content-Type":"application/json","X-Aira-Owner":current.user?String(current.accountId):"guest"},
      body:JSON.stringify({messages:[{role:"user",content:prompt}],temporary:true,study,mode:study?"study":"aira"})});
    if(!r.ok){if(r.status===401||r.status===409)void app.sessionIssue?.();throw Error((await r.json()).error||"Request failed");}
    const answer=await r.text();
    if(!answer.trim())throw Error("The model returned no text.");
    return answer;
  }
  function generate(label,prompt,deliver,study=false){
    let controller;
    const status=K.status(),go=action(label,async()=>{
      const q=prompt();if(!q)return;
      if(app.state.chatRequiresSignIn&&!app.state.user){K.say(status,"Sign in free using the account button. Your prompt is intact.",true);return;}
      controller=new AbortController();stop.hidden=false;
      await K.busy(go,"Generating…",async()=>{
        K.say(status,"");
        try{deliver(await model(q,study,controller.signal))}
        catch(e){K.say(status,e.name==="AbortError"?"Stopped":e.message,true)}
        finally{stop.hidden=true}
      });
    },"primary"),stop=action("Stop",()=>controller.abort());
    stop.hidden=true;return row(go,stop,status);
  }
  page("canvas","Write alongside a live preview. Select a passage to revise it.","canvas",(box,data,save)=>{
    const title=text("Untitled",160),mode=select(["Markdown","HTML","Plain text"],data?.mode||"Markdown");
    const body=textarea(18,{maxlength:100000,"aria-label":"Draft"}),preview=el("div","morePreview"),proposal=el("div"),instruction=text("How should AIRA revise it?",300);
    title.value=data?.title||"";body.value=data?.body||"";
    function render(){
      preview.replaceChildren();
      if(mode.value==="HTML"){
        const iframe=el("iframe");iframe.title="Static HTML preview";iframe.setAttribute("sandbox","");
        iframe.srcdoc="<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none';style-src 'unsafe-inline';img-src data:;base-uri 'none';form-action 'none'\">"+body.value;
        preview.append(iframe);
      }else if(mode.value==="Markdown")preview.innerHTML=app.formatReply(body.value);
      else preview.append(el("pre","",body.value));
    }
    const undo=[],redo=[];
    function replace(v){body.value=v;render();proposal.replaceChildren()}
    let original,lo,hi;
    const revise=generate("Suggest edit",()=>{
      original=body.value;lo=body.selectionStart;hi=body.selectionEnd;
      if(lo===hi){lo=0;hi=original.length}
      if(hi-lo>1500)return toast("Select up to 1,500 characters.",true);
      if(!instruction.value.trim())return toast("Describe the change first.",true);
      return "Return only the replacement "+mode.value+" without commentary. "+instruction.value+"\n\n"+original.slice(lo,hi);
    },answer=>{
      const draft=textarea(8,{"aria-label":"Proposed edit"});draft.value=answer;
      proposal.replaceChildren(field("Proposed edit",draft),row(action("Accept",()=>{
        if(body.value!==original)return toast("Draft changed. Request a fresh edit.",true);
        undo.push(original);redo.length=0;replace(original.slice(0,lo)+draft.value+original.slice(hi));
      },"primary"),action("Reject",()=>proposal.replaceChildren())));
    });
    body.oninput=()=>{redo.length=0;render()};mode.onchange=render;
    const split=el("div","moreSplit");split.append(body,preview);
    box.append(row(title,mode,action("Save draft",()=>save({body:body.value,title:title.value,mode:mode.value}),"primary"),
      action("Undo edit",()=>{if(undo.length){redo.push(body.value);replace(undo.pop())}}),
      action("Redo edit",()=>{if(redo.length){undo.push(body.value);replace(redo.pop())}}),
      action("Export",()=>K.download((title.value||"draft")+({"Markdown":".md","HTML":".html","Plain text":".txt"})[mode.value],body.value))),
      split,instruction,revise,proposal);render();
  });
  page("study","Choose a lesson or practice format.",null,box=>{
    const topic=text("Topic or question",600),level=select(["Beginner","Intermediate","Advanced"]),language=text("Language",50),
      kind=select(["Lesson","Hints only","Quiz","Flashcards","Mock test"]),out=el("div");
    const prompt=()=>{
      if(!topic.value.trim())return toast("Enter a topic.",true);
      return [kind.value,level.value,language.value||"Use my language",topic.value,
        kind.value==="Flashcards"?"Write 5 cards. Each line must be question | answer with no headings.":""].join("\n");
    };
    box.append(field("Topic",topic),row(level,kind,language),generate("Start learning",prompt,answer=>{
      out.replaceChildren();
      if(kind.value==="Flashcards")for(const line of answer.split("\n")){
        const [q,a]=line.split("|");if(!q?.trim()||!a?.trim())continue;
        const d=el("details","faq");d.append(el("summary","",q),el("p","",a));out.append(d);
      }
      if(!out.childElementCount)out.innerHTML=app.formatReply(answer);
      out.append(action("Continue in chat",()=>start(("Continue tutoring me on "+topic.value+"\n"+answer).slice(0,1900))));
    },true),row(link("Study plan","#/planner"),link("Learn from a file","#/docs")),out);
  });
  page("shopping","Compare web sources and save links. Confirm price and stock with the seller.","wishlist",(box,data,save)=>{
    let saved=data||[];
    const q=text("Product or category",70),budget=text("Budget and currency",30),brand=text("Brand",30),region=text("Location",30);
    const results=el("div"),list=el("div");
    function source(s,parent,remove=false){
      if(!/^https?:\/\//i.test(s.url))return;
      const a=link(s.title||s.url,s.url);a.target="_blank";a.rel="noreferrer noopener";
      const button=action(remove?"Remove":"Save link",async()=>{
        const next=saved.filter(v=>v.url!==s.url);
        if(!remove)next.unshift({url:s.url,title:a.textContent.slice(0,400)});
        if(await save(next)){saved=next;render()}
      });
      parent.append(row(a,button));
    }
    function render(){
      list.replaceChildren(el("h3","","Wishlist"));
      if(!saved.length)list.append(K.empty("Saved product links will appear here."));
      for(const s of saved)source(s,list,true);
    }
    if(K.features().search===false)box.append(K.empty("Web search needs server configuration."));
    const go=action("Compare products",()=>K.busy(go,"Searching…",async()=>{
      if(!q.value.trim())return toast("Enter a product.",true);
      const query=["Compare prices and reviews",q.value,brand.value,budget.value,region.value].join(" ");
      results.replaceChildren();
      const r=await call("/api/research","POST",{query});
      if(!r.ok)return results.append(K.empty(r.data.error||"Search failed."));
      results.innerHTML=app.formatReply(r.data.answer);
      for(const s of r.data.sources||[])source(s,results);
    }),"primary");
    box.append(q,row(budget,brand,region,go),results,list);render();
  });
  page("apps","Browse connected services and built-in workspaces.",null,box=>{
    const search=text("Find an app"),cards=el("div","moreCards");
    const apps=[["Google Drive","Connect inside a Space to import files.","/spaces"],
      ["GitHub","Read a public repository README in chat.","#/chat"],
      ["Spaces","Organize shared documents, folders and schedules.","/spaces"],
      ["Plugins","Manage skills and available tools.","#/plugins"],
      ["Business","Projects, team and reports.","/tracker"],["Sites","Build and preview a website.","#/builder"],
      ["Maps","Find a place.","#/maps"],["Scheduled","View reminders.","#/reminders"],
      ...["Gmail","Google Calendar","Google Docs","Google Sheets","Canva","Figma","Slack","Notion","Dropbox","OneDrive","Teams","Spotify","Vercel","Custom MCP"].map(n=>[n,"Integration required"])];
    function render(){
      cards.replaceChildren();
      for(const [name,desc,url] of apps){
        if(!name.toLowerCase().includes(search.value.toLowerCase()))continue;
        const c=card(name,desc);
        if(name==="GitHub"){
          const repo=text("owner/repository");
          c.append(repo,action("Read README",async()=>{
            if(!app.state.user)return toast("Sign in free to read a repository. Your input is intact.",true);
            if(!/^[\w.-]+\/[\w.-]+$/.test(repo.value))return toast("Enter owner/repository.",true);
            const r=await call("/api/chat/public-readme","POST",{repo:repo.value});
            if(!r.ok)return toast(r.data.error||"Cannot load README",true);
            c.querySelector("pre")?.remove();c.append(el("pre","morePreview",r.data.content));
          }));
        }else if(url)c.append(link("Open "+name,url));
        cards.append(c);
      }
      if(!cards.childElementCount)cards.append(K.empty("No matching apps."));
    }
    search.oninput=render;box.append(search,cards);render();
  });
  const shortcuts={
    docs:[["Space folders and Drive","/spaces"],["Create a file","#/files"]],
    tasks:[["Reminders","#/reminders"],["Calendar","#/calendar"],["Space schedules","/spaces"]],
    library:[["Uploaded files","#/docs"],["Space files","/spaces"]],
    settings:[["Personalization","#/personalization"],["Subscription","#/pro"],["Memory","#/memory"]],
    codelab:[["Website builder","#/builder"],["Public repositories","#/apps"]]
  };
  function enhance(id,root){
    if(!shortcuts[id]||!K.user()||root.querySelector(".moreLinks"))return;
    const links=row(...shortcuts[id].map(([name,url])=>link(name,url)));
    links.classList.add("moreLinks");root.querySelector(".head")?.after(links);
  }
  window.AiraMore={assistant,enhance};
})();
