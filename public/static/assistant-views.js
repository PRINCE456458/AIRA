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
      pageHead(root,"Dot","Your personal assistant for plans, reminders and follow-ups.");
      window.mountDotCall(root);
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

  V.plugins = {
    show(root) {
      root.replaceChildren();
      pageHead(root,"Plugins","Choose an AIRA integration or save a reusable skill.");
      group(root,"Skills","Create a prompt template or reuse a saved one.",
        button("Manage skills","primary",()=>document.getElementById("station").click()));
      group(root,"OpenJarvis","Connect a local assistant or check device permissions.",
        button("Device controls","ghost",()=>window.ChatKit.controlsPage()),
        button("OpenJarvis setup","ghost",()=>window.ChatKit.devicePage()));
      group(root,"Research","Search the web or use a configured OpenJarvis research provider.",
        link("Web research","research"),button("OpenJarvis research","ghost",()=>window.ChatKit.deepResearch()));
    }
  };

  V.maps = {
    show(root) {
      root.replaceChildren();
      pageHead(root,"Maps","Search for a place or get directions in Google Maps.");
      const form = el("form","card");
      const place = input("search",{maxlength:"300",placeholder:"Address, city or landmark"});
      place.required = true;
      const origin = input("text",{maxlength:"300",placeholder:"Optional starting point"});
      const submit = button("Search map","primary");
      submit.type="submit";
      const directions = button("Directions","ghost");
      directions.type="submit";
      const row = el("div","row"); row.append(submit,directions);
      form.append(field("Destination",place),field("From",origin),row);
      form.onsubmit = event => {
        event.preventDefault();
        if(!place.value.trim()) return place.focus();
        const route = event.submitter === directions;
        const url = new URL(route?"https://www.google.com/maps/dir/":"https://www.google.com/maps/search/");
        url.searchParams.set("api","1");
        url.searchParams.set(route?"destination":"query",place.value.trim());
        if(route && origin.value.trim()) url.searchParams.set("origin",origin.value.trim());
        window.open(url.href,"_blank","noopener,noreferrer");
      };
      root.append(form);
    }
  };
})();
