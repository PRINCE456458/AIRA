(() => {
  "use strict";
  const $=id=>document.getElementById(id), app=window.AiraApp;
  const input=$("input"), provider=$("chatProvider");
  // Only load the local highlighter and math library for answers that need them.
  let libraryPromise;
  window.AiraRich=async bubble=>{
    if(!bubble || bubble.dataset.formatted || !bubble.querySelector(".codeblock") && !/[\\$]/.test(bubble.textContent))return;
    bubble.dataset.formatted="yes";
    libraryPromise ||= new Promise(resolve=>{
      const script=node(document.head,"script");
      script.onload=()=>resolve(window.airaRenderLib);script.onerror=()=>resolve(null);
      script.src="/static/aira-math-code.js";
    });
    const lib=await libraryPromise;
    if(!lib || !bubble.isConnected)return;
    for(const code of bubble.querySelectorAll("pre code")){
      const lang=code.dataset.language,txt=code.textContent;
      if(lang && lib.hl.getLanguage(lang) && txt.length<16000)
        code.innerHTML=lib.hl.highlight(txt,{language:lang,ignoreIllegals:true}).value;
    }
    const walker=document.createTreeWalker(bubble,NodeFilter.SHOW_TEXT), texts=[];
    while(walker.nextNode())if(!walker.currentNode.parentElement.closest("code,pre,a,button,math"))texts.push(walker.currentNode);
    for(const text of texts){
      const raw=text.data, parts=document.createDocumentFragment();
      let end=0;
      for(const m of raw.matchAll(/\\\((.+?)\\\)|\\\[(.+?)\\\]|\$\$(.+?)\$\$|\$([^$\n]{1,500})\$/g)){
        const formula=m[1]||m[2]||m[3]||m[4];
        if(formula.length>700||m[4]&&!/[a-zA-Z^_+=]/.test(formula))continue;
        const span=document.createElement("span");
        try{
          lib.katex.render(formula,span,{output:"mathml",displayMode:!!(m[2]||m[3]),trust:false,maxExpand:160,maxSize:8,strict:"error"});
        }catch{continue}
        parts.append(raw.slice(end,m.index),span);end=m.index+m[0].length;
      }
      if(end){parts.append(raw.slice(end));text.replaceWith(parts)}
    }
  };
  let numeric=false, memory=true, history=false, owner, chat, revision=0;
  window.Conversations={share,options:()=>({numeric,memory,history,provider:provider.value})};
  const node=(parent,tag,text)=>{
    const el=document.createElement(tag);
    if(text!=null)el.textContent=text;
    parent.append(el);return el;
  };
  const button=(parent,label,fn)=>{
    const b=node(parent,"button",label);b.type="button";
    b.onclick=async()=>{
      b.disabled=true;
      try{await fn()}catch(e){alert(e.message)}finally{b.disabled=false}
    };
    return b;
  };
  async function api(url,method="GET",data){
    const res=await fetch(url,{method,cache:"no-store",signal:AbortSignal.timeout(20000),
      headers:data?{"Content-Type":"application/json"}:{},body:JSON.stringify(data)});
    const body=await res.json();
    if(!res.ok)throw Error(body.error||"Please try again.");
    return body;
  }
  api("/api/chat-models").then(({models})=>{
    for(const m of models)provider.add(new Option(m.label+" · "+m.id,m.id));
    provider.disabled=!models.length;
    if(!models.length)provider.options[0].text="No model";
  }).catch(()=>provider.title="Could not load the model list");
  const dialog=node(document.body,"dialog");dialog.id="conversationDialog";
  dialog.setAttribute("aria-labelledby","conversationTitle");
  const close=()=>{revision++;dialog.close()};
  function page(title){
    revision++;dialog.replaceChildren();
    const header=node(dialog,"header");
    node(header,"h2",title).id="conversationTitle";
    button(header,"Close",close);
    const body=node(dialog,"section");
    if(!dialog.open)dialog.showModal();
    return body;
  }
  function sync(){
    const s=app.state;
    if(owner!==s.user || chat!==s.currentChatId){
      if(owner!==s.user){memory=true;provider.value=""}
      numeric=false;history=false;owner=s.user;chat=s.currentChatId;
      if(dialog.open)close();
    }
    $("chatLibrary").hidden=!owner;
    $("talkMenu").textContent=app.documents()?"Files •••":"•••";
    $("talkMenu").title=app.documents()?"File context active · Manage conversation":"Conversation options";
    provider.hidden=!!window.ChatKit?.device;
  }
  document.addEventListener("aira:update",sync);
  document.addEventListener("aira:route",close);
  sync();
  const action=(id,action)=>api("/api/library/chats/"+id,"POST",{action});
  async function share(id){
    const preview=page("Review shared messages");
    const status=node(preview,"p","Loading saved version…");
    let saved;
    try{saved=await api("/api/chats/"+id)}catch(e){status.textContent=e.message;return}
    if(!preview.isConnected)return;
    status.textContent="Anyone with the link can read the selected messages for 7 days. Remove private details by unchecking messages. A new link replaces the previous one.";
    node(preview,"strong","Your original chat title stays private.");
    const review=saved.messages.map(m=>[m.role,m.content]);
    const checks=review.map(([role,content])=>{
      const row=node(preview,"label");row.className="reviewTurn";
      const check=node(row,"input");check.type="checkbox";check.checked=true;
      node(row,"span",(role==="user"?"You":"AIRA")+" · "+content);
      return check;
    });
    button(preview,"Create 7-day link",async()=>{
      const include=checks.flatMap((el,i)=>el.checked?[i]:[]);
      const result=await api("/api/library/chats/"+id,"POST",{action:"share",title:saved.title,review,include});
      if(!preview.isConnected || !dialog.open)return;
      const box=page("Share conversation"), field=node(box,"input");
      field.readOnly=true;field.value=location.origin+result.path;field.select();
      button(box,"Copy link",async()=>{await navigator.clipboard.writeText(field.value);field.select();node(box,"p","Copied")});
      button(box,"Revoke link",async()=>{await action(id,"revoke");close()});
    });
  }
  function library(){
    const box=page("Chat library"), filter=node(box,"input");
    filter.placeholder="Search titles and messages";filter.type="search";
    const tabs=node(box,"nav"), list=node(box,"div");
    let shelf="active",timer;
    async function load(offset=0){
      const seq=++revision;
      if(!offset)list.replaceChildren();
      for(const tab of tabs.children)tab.setAttribute("aria-pressed",String(tab.textContent.toLowerCase()===shelf));
      const status=node(list,"p","Loading…");
      try{
        const {chats,more}=await api("/api/library/chats?"+new URLSearchParams({shelf,offset,q:filter.value}));
        if(seq!==revision || !dialog.open)return;
        status.remove();
        if(!offset && !chats.length)node(list,"p","No conversations found.");
        for(const c of chats){
          const item=node(list,"article"), id=c.id;
          const update=async(fn,remove=false)=>{
            if(app.state.busy)throw Error("Stop the current response first.");
            await fn();
            if(remove && app.state.currentChatId===id)app.newChat();
            await app.refreshChats();if(dialog.open)load();
          };
          const act=(label,key,remove=false)=>button(item,label,()=>update(()=>action(id,key),remove));
          if(c.shelf==="active"){
            button(item,c.title,async()=>{
              if(app.state.busy)throw Error("Stop the current response first.");
              close();await app.openSaved(id);location.hash="#/chat";
            }).className="talkTitle";
            act(c.favorite?"Unfavorite":"Favorite",c.favorite?"unfavorite":"favorite");
            button(item,"Rename",()=>{
              const title=prompt("Chat title",c.title);
              if(title?.trim())return update(()=>api("/api/chats/"+id+"/title","PATCH",{title}));
            });
            act("Archive","archive",true);
          }else{
            node(item,"strong",c.title);act("Restore","active");
          }
          if(c.shared)act("Revoke link","revoke");
          if(c.shelf!=="trash"){
            button(item,"Share",()=>share(id));
            button(item,"Trash",()=>confirm("Move to Trash and revoke any link?")&&update(()=>action(id,"trash"),true));
          }else button(item,"Delete forever",()=>confirm("Permanently delete this chat?")&&update(()=>api("/api/chats/"+id,"DELETE"),true));
        }
        if(more){
          const next=button(list,"Load more",()=>{next.remove();load(offset+30)});
        }
      }catch(e){status.textContent=e.message}
    }
    for(const name of ["Active","Favorites","Archive","Trash"])button(tabs,name,()=>{shelf=name.toLowerCase();load()});
    filter.oninput=()=>{revision++;clearTimeout(timer);timer=setTimeout(()=>{if(box.isConnected)load()},200)};
    load();filter.focus();
  }
  $("chatLibrary").onclick=library;
  function fill(value){
    close();input.value=value;input.dispatchEvent(new Event("input",{bubbles:true}));input.focus();
  }
  function shortcuts(value){
    const mention=value.startsWith("@");
    const box=page(mention?"Mention a document":"Start with a prompt");
    if(mention){
      if(!owner||app.state.temporary){node(box,"p","Sign in and use a regular chat to reference saved documents.");return}
      node(box,"p","Select a saved document to attach to your next message.");
      api("/api/docs").then(({docs})=>{
        if(!docs.length)node(box,"p","No saved documents yet.");
        for(const doc of docs)button(box,doc.name,()=>{
          app.reference(doc);fill(value.slice(0,-1));
        });
      }).catch(e=>node(box,"p",e.message));
      return;
    }
    const tools=[
      ["Code","Write and test code for "],["Analyze data","Analyze my attached data and identify trends in "],
      ["Summarize","Summarize the following in five bullets. "],["Slides","Create slides about "],
      ["Document","Draft a DOCX report about "],["Brainstorm","Brainstorm five distinct approaches to "],
      ["Study","Teach me step by step with practice questions about "]];
    if(app.state.features.search)tools.push(["Web search","Search the web for "]);
    if(owner&&!app.state.temporary){
      if(app.state.features.imageGen)tools.push(["Create image","Generate an image of "]);
      if(app.state.features.search)tools.push(["Deep research","Research the evidence about ","research"]);
    }
    for(const [label,prompt,tool] of tools)button(box,label,()=>{
      if(tool)window.ChatKit.select(tool);
      if(label==="Web search"&&!$("searchOn").checked)$("searchOn").click();
      fill(prompt);
    });
  }
  input.addEventListener("input",e=>{
    if(e.isTrusted && (input.value==="/"||input.value==="@"))shortcuts(input.value);
  });
  input.addEventListener("keydown",e=>{
    if(e.key==="ArrowUp" && !input.value && !app.state.busy){
      const turns=app.transcript().filter(m=>m.role==="user");
      if(turns.length){e.preventDefault();fill(turns.at(-1).content)}
    }
  });
  try{$("chat").dataset.size=localStorage.getItem("aira.readSize")||"16"}catch{}
  $("talkMenu").onclick=()=>{
    const box=page("Conversation"),s=app.state;
    if(document.fullscreenEnabled)button(box,document.fullscreenElement?"Exit fullscreen":"Fullscreen",()=>{
      close();return document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
    });
    for(const size of [16,18,20])button(box,size+" px",()=>{
      $("chat").dataset.size=size;
      try{localStorage.setItem("aira.readSize",size)}catch{}
    });
    const mathLabel=node(box,"label"),math=node(mathLabel,"input");
    math.type="checkbox";math.checked=numeric;math.onchange=()=>numeric=math.checked;
    mathLabel.append("Use calculator and statistics tools · one extra model call per text answer");
    button(box,"Prompt ideas  /",()=>shortcuts("/"));
    if(owner)button(box,"Chat library",library);
    if(owner&&!s.temporary){
      button(box,"Attach saved file  @",()=>shortcuts("@"));
      if(app.documents())button(box,"Stop referencing files",()=>{app.detachDocuments();close()});
      for(const [name,checked,set] of [
        ["Use saved memory for chat",memory,v=>memory=v],
        ["Use matching past chats in this project",history,v=>history=v]]){
        const label=node(box,"label"),check=node(label,"input");check.type="checkbox";check.checked=checked;
        check.onchange=()=>set(check.checked);label.append(name);
      }
      node(box,"small","Past chat search resets when you switch conversations. These settings apply to regular AI chat.");
    }
    if(s.hasMessages){
      const field=node(box,"input");field.placeholder="Find in this conversation";
      const matches=node(box,"div");
      field.oninput=()=>{
        matches.replaceChildren();const q=field.value.trim().toLowerCase();
        if(!q)return;
        const nodes=[...$("chat").querySelectorAll(".msg .bubble")];
        nodes.forEach(el=>{
          const text=el.textContent,i=text.toLowerCase().indexOf(q);
          if(i<0)return;
          const b=button(matches,"",()=>{
            close();el.scrollIntoView({block:"center"});
            el.animate([{background:"rgba(255,183,84,.5)"},{background:"transparent"}],1800);
          });
          b.append(text.slice(Math.max(i-30,0),i));node(b,"mark",text.slice(i,i+q.length));b.append(text.slice(i+q.length,i+q.length+40));
        });
        if(!matches.childElementCount)node(matches,"p","No matches");
      };
      if(owner&&!s.temporary&&!s.busy)button(box,"Share saved snapshot",()=>share(s.currentChatId));
      button(box,"Export JSON",()=>{
        const a=document.createElement("a");
        a.href=URL.createObjectURL(new Blob([JSON.stringify(app.transcript(),null,2)],{type:"application/json"}));
        a.download="AIRA-chat.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      });
      button(box,"Export Markdown",()=>{
        const content=app.transcript().map(m=>"## "+(m.role==="user"?"You":"AIRA")+"\n\n"+m.content).join("\n\n");
        const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([content],{type:"text/markdown"}));
        a.download="AIRA-chat.md";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      });
    }
  };
})();
