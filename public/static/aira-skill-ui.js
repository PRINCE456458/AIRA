(() => {
  "use strict";
  const skills=window.AiraLocalSkills;
  if(!skills)return;
  const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
  const button=(label,fn)=>{const e=node("button",label,"ghost");e.type="button";e.addEventListener("click",fn);return e};
  function use(id,payload=""){
    return window.AiraApp?.prefillLocalSkill?.(id,payload)===true;
  }
  function mount(host,{query="",onSelect=use,discovery=true}={}){
    const block=node("section",undefined,"aira-skill-section");
    block.append(node("h3","Local Skills"),node("p","14 working browser tools (including Cookbook reference search). No model or external code runs. Regular Chat results are saved normally; masking requires Temporary Chat.","muted"));
    const list=node("div",undefined,"aira-skill-list");
    for(const item of skills.definitions){
      if(query&&!(item.name+" "+item.description+" "+item.id).toLowerCase().includes(query.toLowerCase()))continue;
      const row=node("article",undefined,"aira-skill-row"),info=node("div");
      info.append(node("strong",item.name),node("p",item.description,"muted"),node("code","/skill "+item.id));
      if(item.example)info.append(node("small","Example: "+item.example.replace(/\n/g," / "),"muted aira-skill-example"));
      row.append(info,button("Use "+item.name,()=>onSelect(item.id)));
      list.append(row);
    }
    if(!list.children.length)list.append(node("p","No matching local skills.","muted"));
    block.append(list);host.append(block);
    if(!discovery)return;
    const catalog=node("section",undefined,"aira-skill-section");
    catalog.append(node("h3","Discover repository references"),node("p","2,806 listings across 12 categories. Reference metadata only, not installed or runnable skills; individual projects have their own licenses.","muted"));
    const launch=button("Discover repository references",()=>load());catalog.append(launch);
    const content=node("div");content.hidden=true;catalog.append(content);host.append(catalog);
    let loading=false;
    async function load(){
      if(loading)return;
      loading=true;launch.disabled=true;launch.textContent="Loading references…";
      try{
        const data=await skills.loadCatalog();
        if(!host.isConnected)return;
        launch.hidden=true;content.hidden=false;
        const filter=node("div",undefined,"aira-skill-filters");
        const search=node("input");search.type="search";search.placeholder="Search repository references";search.maxLength=160;search.setAttribute("aria-label","Search repository references");
        search.value=query;
        const category=node("select");category.setAttribute("aria-label","Reference category");
        category.add(new Option("All categories",""));for(const c of data.categories)category.add(new Option(c,c));
        const status=node("p",undefined,"muted");status.setAttribute("role","status");
        const results=node("div",undefined,"aira-skill-reference-list");
        const controls=node("div",undefined,"row"),previous=button("Previous page",()=>{page--;render()}),next=button("Next page",()=>{page++;render()});controls.append(previous,next);
        filter.append(search,category);
        content.append(filter,status,results,controls,node("small","Source: taishi-i/awesome-ChatGPT-repositories · CC0 metadata snapshot · "+data.commit.slice(0,8),"muted"));
        let page=0;
        function render(){
          const rows=skills.filter(data,search.value,category.value),pages=Math.max(1,Math.ceil(rows.length/12));
          page=Math.min(Math.max(page,0),pages-1);results.replaceChildren();
          status.textContent=rows.length+" of "+data.entries.length+" references · Page "+(page+1)+" of "+pages;
          for(const r of rows.slice(page*12,page*12+12)){
            const card=node("article",undefined,"aira-skill-row"),copy=node("div");
            copy.append(node("strong",r.name),node("small",r.category+" · "+(r.language||"Language not listed")+" · "+(r.license||"License not listed"),"muted"),node("p",r.description,"muted"),node("code",r.url));
            card.append(copy,button("Find in Chat",()=>onSelect("discover",r.name)));
            results.append(card);
          }
          if(!rows.length)results.append(node("p","No matching reference listings.","muted"));
          previous.disabled=page===0;next.disabled=page+1===pages;
        }
        search.addEventListener("input",()=>{page=0;render()});category.addEventListener("change",()=>{page=0;render()});render();
      }catch{
        launch.textContent="Reference catalog unavailable · retry";
      }finally{launch.disabled=false;loading=false}
    }
  }
  function open(){
    const dialog=node("dialog",undefined,"chat-v3-overlay aira-skill-dialog");
    if(document.querySelector("dialog.aira-skill-dialog"))return;
    const header=node("header"),title=node("h2","Skills");title.id="localSkillsTitle";dialog.setAttribute("aria-labelledby",title.id);header.append(title,button("Close",()=>dialog.close()));
    const panel=node("div","", "aira-skill-panel");dialog.append(header,panel);
    const menu=document.getElementById("chatToolsMenu");if(menu)menu.open=false;
    document.body.append(dialog);
    mount(panel,{onSelect:(id,payload)=>{if(use(id,payload))dialog.close()}});
    const initial=window.AiraApp.state;
    const guard=()=>{const state=window.AiraApp.state;if(initial.currentChatId!==state.currentChatId||initial.accountId!==state.accountId||initial.temporary!==state.temporary||!document.getElementById("view-chat")||document.getElementById("view-chat").hidden)dialog.close()};
    dialog.addEventListener("close",()=>{document.removeEventListener("aira:update",guard);dialog.remove();document.getElementById("input")?.focus()},{once:true});
    document.addEventListener("aira:update",guard);
    dialog.showModal();
  }
  document.getElementById("toolLocalSkills")?.addEventListener("click",open);
  window.AiraSkillUI=Object.freeze({mount,open});
})();
