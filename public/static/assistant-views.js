(() => {
  "use strict";
  const V = window.AiraViews;
  const {el, user, pageHead, button, field, input, card, call, needLogin} = window.AiraKit;
  const go = id => { location.hash = "#/" + id; };
  const link = (label,id) => button(label,"ghost",()=>go(id));
  function group(root,title,description,...actions) {
    const panel = card(title,description);
    const row = el("div","row");
    row.append(...actions);
    panel.append(row);
    root.append(panel);
    return panel;
  }

  V.dot = {
    async show(root) {
      root.replaceChildren();
      window.mountDotCall(root);
      root=root.querySelector(".dotPlans");
      const owner = user();
      if(!owner) {
        const plans = el("div"); root.append(plans);
        return needLogin(plans,"Sign in to see your plans in Dot");
      }
      const panel = group(root,"Up next","Loading your schedule…",link("Scheduled","reminders"),link("Memory","memory"));
      const row = panel.lastElementChild;
      const response = await call("/api/tasks");
      if(user() !== owner || !root.contains(panel)) return;
      const items = (response.data?.tasks || []).filter(t=>!t.done)
        .sort((a,b)=>(a.due||"z").localeCompare(b.due||"z")).slice(0,6);
      panel.replaceChildren(el("h3","","Up next"));
      if(!response.ok || !items.length) {
        panel.append(el("p","muted",response.ok?"Your schedule is clear.":"Could not load your schedule."));
      } else {
        const list = el("ul");
        const labels = items.map(t=>t.title + (t.due?" · "+t.due.replace("T"," "):""));
        for(const label of labels) list.append(el("li","",label));
        panel.append(list);
        row.prepend(button("Plan my day","primary",()=>{
          if(user()!==owner) return;
          go("chat");
          window.AiraApp.prefillInput("Help me plan my day using these open tasks and reminders:\n"+labels.join("\n"));
        }));
      }
      panel.append(row);
      group(root,"Continue a conversation","Pick up where you left off.",link("Return to chat","chat"),
        button("Search chats","ghost",()=>{go("chat");document.getElementById("menuBtn").click()}));
    }
  };

  // The integration catalog is deliberately descriptive: never claim a third-party
  // account is connected unless AIRA exposes that connection through its own UI.
  const addons=[
    ["Google Calendar","Calendar events and scheduling","GC","popular",null],
    ["Gmail","Email integration","GM","popular",null],
    ["Outlook Calendar","Microsoft calendar integration","OC","popular",null],
    ["Google Drive","Import documents using Space connections","GD","popular","/spaces"],
    ["Teams","Microsoft Teams integration","MT","popular",null],
    ["Outlook Email","Microsoft email integration","OE","popular",null],
    ["GitHub","Read public repository documentation","GH","available","#/apps"],
    ["Local assistant","Local assistant and device permissions","OJ","available","device"],
    ["Web research","Find sources and create a research report","WR","available","#/research"],
    ["Airtable","Flexible databases and tables","AT","new",null],
    ["Canva","Design and collaboration","CA","new",null],
    ["Notion","Notes and workspace integration","NO","new",null],
    ["SurveyMonkey","Surveys and feedback","SM","new",null],
    ["Figma","Interface design collaboration","FG","new",null],
    ["Slack","Team communication","SL","new",null]
  ];
  V.plugins = {
    show(root) {
      root.replaceChildren();root.classList.add("aira-tools-refresh","aira-app-directory-view");
      pageHead(root,"Plugins","Discover integrations and reusable skills for your AIRA workspace.");
      if(window.AiraAutomation && user()) root.append(button("Automation & apps","primary",()=>window.AiraAutomation.open()));
      const tabs=el("div","tool-tabs"),actions=el("div","tool-toolbar"),content=el("div","tool-stack");
      const search=input("search",{placeholder:"Search integrations or skills","aria-label":"Search integrations or skills",maxlength:100});
      const plugins=button("Plugins","ghost"),skills=button("Skills","ghost");
      tabs.setAttribute("role","group");tabs.setAttribute("aria-label","Plugin views");tabs.append(plugins,skills);
      actions.append(tabs,search);root.append(actions,content);
      let tab="plugins";
      function entry(name,description,glyph,action,status){
        const item=el("article","tool-addon"),icon=el("span","tool-addon-icon",glyph),info=el("div","tool-addon-copy");
        const mark=window.AiraBrandIcons?.create(name);if(mark)icon.replaceChildren(mark);
        icon.setAttribute("aria-hidden","true");info.append(el("strong","",name),el("span","muted small",description),el("small","tool-addon-state",status));
        item.append(icon,info,action);return item;
      }
      function render(){
        content.replaceChildren();
        plugins.setAttribute("aria-pressed",String(tab==="plugins"));skills.setAttribute("aria-pressed",String(tab==="skills"));
        const q=search.value.trim().toLowerCase();
        if(tab==="skills"){
          const api=window.ChatKit;
          const group=card("Your skills","Reusable prompt templates saved in this browser for this profile.");
          const saved=api?.skillCatalog?.()||[];
          const items=saved.filter(x=>(x.name+" "+x.prompt).toLowerCase().includes(q));
          if(!items.length)group.append(el("p","muted",q?"No matching skills.":"No saved skills yet. Choose a starter or create your own."));
          for(const x of items)group.append(entry(x.name,x.prompt.slice(0,110),"✳",button("Open","ghost",()=>api.openSkill(x.index,x.saved)),x.saved?"Saved on this device":"Starter template"));
          group.append(button("+ Create skill","primary",()=>api?.createSkill?.()));
          content.append(group);
          if(window.AiraSkillUI){const local=el("div","card");content.append(local);window.AiraSkillUI.mount(local,{query:q});}
          return;
        }
        for(const [key,label] of [["popular","Popular"],["available","Available in AIRA"],["new","New & noteworthy"]]){
          const rows=addons.filter(([n,d,,k])=>k===key&&(n+" "+d).toLowerCase().includes(q));
          if(!rows.length)continue;
          const group=card(label);
          for(const [name,desc,glyph,,url] of rows){
            const act=button(url?"+ Open":"Unavailable","ghost",()=>{
              if(url==="device")window.ChatKit?.controlsPage?.();
              else if(url)location.assign(url);
            });
            act.disabled=!url;act.setAttribute("aria-label",url?"Open "+name:name+" is unavailable");
            const availability=url==="/spaces"?"Connect inside Spaces":url==="#/research"?(window.AiraKit.features().search?"Available":"Provider setup required"):url?"Open existing tool":"Not connected · integration unavailable";
            group.append(entry(name,desc,glyph,act,availability));
          }
          content.append(group);
        }
        if(!content.children.length)content.append(el("p","muted","No matching integrations."));
      }
      plugins.onclick=()=>{tab="plugins";search.value="";render()};
      skills.onclick=()=>{tab="skills";search.value="";render()};
      search.oninput=render;
      document.addEventListener("aira:skills-changed",()=>{if(root.isConnected&&!root.hidden)render()},{once:true});
      render();
    }
  };

  V.maps = {
    show(root) {
      root.replaceChildren();root.classList.add("aira-tools-refresh");
      pageHead(root,"Maps","Look up a destination or check a route in Google Maps.");
      const form = el("form","card tool-composer");
      const place = input("search",{maxlength:"300",placeholder:"Ask what is nearby, or find a place","aria-label":"Find a place"});
      place.required = true;
      const origin = input("text",{maxlength:"300",placeholder:"Optional starting point"});
      const submit = button("Search places","primary");submit.type="submit";
      const directions = button("Directions","ghost");directions.type="submit";
      const row = el("div","row"); row.append(submit,directions);
      form.append(field("Destination",place),field("From",origin),row);
      const overview=el("div","tool-map-empty");overview.append(el("span","tool-map-symbol","⌖"),el("h3","","Explore a place"),el("p","muted","Enter a location to open live results. AIRA does not currently fetch a live map, ratings, venue cards, or location history."));
      form.onsubmit = event => {
        event.preventDefault();
        if(!place.value.trim()) return place.focus();
        const route = event.submitter === directions;
        const url = new URL(route?"https://www.google.com/maps/dir/":"https://www.google.com/maps/search/");
        url.searchParams.set("api","1");
        url.searchParams.set(route?"destination":"query",place.value.trim());
        if(route && origin.value.trim()) url.searchParams.set("origin",origin.value.trim());
        window.open(url.href,"_blank","noopener,noreferrer");
        overview.replaceChildren(el("span","tool-map-symbol","⌖"),el("h3","",route?"Directions for "+place.value.trim():"Search for "+place.value.trim()),el("p","muted","Live results open in Google Maps. No location data has been saved by AIRA."));const a=el("a","ghost linkbtn","Open Google Maps");a.href=url.href;a.target="_blank";a.rel="noopener noreferrer";overview.append(a);
      };
      root.append(form,overview);
    }
  };

})();
