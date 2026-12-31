/* Explicit shopping personalization. Separate from server-side chat settings:
 * no behavior tracking, no automatic prompt injection, no browser geolocation. */
(() => {
  "use strict";
  const K=window.AiraKit;
  const {el,input,textarea,select,field,button,status,say}=K;
  const definitions=[
    ["currency","Currency","select",["INR","USD","EUR","GBP","Other"]],
    ["budgetMin","Minimum budget (optional)","number"],
    ["budgetMax","Maximum budget (optional)","number"],
    ["brands","Favorite brands","text",180,"Example: Samsung, local brands"],
    ["colors","Preferred colors","text",120,"Example: navy, white"],
    ["styles","Preferred styles","text",180,"Example: minimal, traditional"],
    ["categories","Favorite product categories","text",180,"Example: books, electronics"],
    ["delivery","Preferred delivery speed","select",["No preference","Same day when possible","1–2 days","Standard delivery","Pickup in store"]],
    ["stores","Trusted local stores","text",200,"Store names, not private addresses"],
    ["sustainability","Sustainability preference","select",["No preference","Prefer durable products","Prefer repairable options","Prefer recycled materials","Prefer local options","Prefer second-hand options"]],
    ["context","Shopping context","text",240,"Example: college, work, home, gift"],
    ["location","City or region (optional)","text",100,"Enter only a general area, not your full address"],
    ["intent","Current shopping intent","text",240,"Example: compare laptops for coursework"],
    ["personality","Shopping personality","select",["No preference","Budget-conscious","Value-focused","Quality-first","Design-focused","Research-heavy","Eco-conscious"]],
    ["devices","Owned devices (optional, manual entry)","textarea",240,"Model or compatibility details only; no serial numbers or account IDs"],
    ["answerStyle","Shopping answer style","select",["No preference","Concise","Detailed","Step by step"]],
    ["language","Shopping answer language","text",50,"Example: Hinglish, English"]
  ];
  const owner=()=>{
    const s=window.AiraApp?.state;
    return s?.user&&s.accountId!=null?JSON.stringify([String(s.accountId),s.user]):null;
  };
  const labels=Object.fromEntries(definitions.map(([key,label])=>[key,label]));
  function validate(raw){
    const result={};
    if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
    for(const [key,,kind,extra] of definitions){
      const v=raw[key];if(v===undefined||v==="")continue;
      if(typeof v!=="string")return null;
      if(kind==="select"&&!extra.includes(v))return null;
      if(kind==="number"&&(!/^\d{1,8}(\.\d{1,2})?$/.test(v)||Number(v)>10000000))return null;
      if((kind==="text"||kind==="textarea")&&v.length>extra)return null;
      result[key]=v.trim();
    }
    if(result.budgetMin!==undefined&&result.budgetMax!==undefined&&Number(result.budgetMin)>Number(result.budgetMax))return null;
    return result;
  }
  async function storageKey(identity){
    if(!window.crypto?.subtle)return null;
    const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(identity));
    return "aira.shopping-profile.v1."+Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");
  }
  async function mount(parent,pageActive=()=>true){
    const identity=owner();
    if(!identity)return;
    parent.querySelector(".shopping-profile")?.remove();
    const panel=el("section","shopping-profile aira-tools-refresh");
    panel.setAttribute("aria-label","Shopping personalization");
    panel.append(el("h2","","Shopping personalization"),el("p","shopping-profile-intro","Choose what AIRA should consider when you ask shopping questions. These optional preferences are separate from your regular chat preferences."));
    parent.append(panel);
    const active=()=>owner()===identity&&panel.isConnected&&pageActive();
    const key=await storageKey(identity).catch(()=>null);
    if(!active()){panel.remove();return;}
    if(!key){panel.append(el("p","shopping-profile-warning","Device-only shopping preferences require a secure browser context. They are unavailable here."));return;}
    let saved=null;
    try{
      const data=JSON.parse(localStorage.getItem(key)||"null");
      if(data?.enabled===true&&data.version===1)saved=validate(data.values);
    }catch(_){
      panel.append(el("p","shopping-profile-warning","Browser storage is unavailable or could not be read. You can try again or reset the device profile."));
    }
    panel.append(el("div","shopping-profile-disclosure","Device-only storage · Signed-in account only · No background tracking. Preferences stay in this browser, are not encrypted, and do not sync across devices. Clear them before sharing this device. Only an explicit review and Send in Chat shares any details with AIRA."));
    const consent=input("checkbox",{"aria-label":"Opt in to device-only shopping preferences"});
    consent.checked=!!saved;
    const consentLabel=el("label","shopping-profile-consent");
    consentLabel.append(consent,el("span","","Opt in to device-only shopping preferences"));
    const controls=el("fieldset","shopping-profile-fields"),legend=el("legend","","Your optional preferences");controls.append(legend);
    const inputs={};
    for(const [id,label,kind,extra,hint] of definitions){
      let c;
      if(kind==="select")c=select(extra);
      else if(kind==="number")c=input("number",{min:"0",max:"10000000",step:"0.01",placeholder:"Optional"});
      else if(kind==="textarea")c=textarea(2,{maxlength:extra,placeholder:hint||""});
      else c=input("text",{maxlength:extra,placeholder:hint||""});
      c.setAttribute("aria-label",label);
      if(saved?.[id]!==undefined)c.value=saved[id];
      controls.append(field(label,c,hint||""));inputs[id]=c;
    }
    const note=el("p","shopping-profile-warning","Purchase history, personalized price history, inferred behavior and live deal alerts are not connected. No location is collected automatically. For a manual reminder, open Scheduled and create one yourself.");
    const schedule=el("a","ghost linkbtn","Open Scheduled");schedule.href="#/reminders";
    note.append(" ",schedule);
    const message=status(),actions=el("div","shopping-profile-actions");
    function clear(){
      if(!active())return false;
      try{localStorage.removeItem(key);}catch(_){say(message,"Could not clear browser storage.",true);return false;}
      saved=null;consent.checked=false;for(const [id,c] of Object.entries(inputs)){c.value=definitions.find(d=>d[0]===id)[2]==="select"?definitions.find(d=>d[0]===id)[3][0]:"";}
      update();say(message,"Device-only shopping preferences cleared.");
      return true;
    }
    const save=button("Save device preferences","primary",()=>{
      if(!active()||!consent.checked)return;
      const data=validate(Object.fromEntries(Object.entries(inputs).map(([k,c])=>[k,c.value.trim()])));
      if(!data){say(message,"Check budget values, their order, and preference lengths.",true);return;}
      // Never fall back to a global key or to the existing chat/profile API.
      try{localStorage.setItem(key,JSON.stringify({version:1,enabled:true,values:data}));}catch(_){say(message,"Browser storage is unavailable. Nothing was saved.",true);return;}
      saved=data;update();say(message,"Saved for this account on this device only.");
    });
    const reset=button("Reset device profile","ghost",()=>{if(active()&&confirm("Clear this device-only shopping profile? Your regular AIRA preferences are unchanged."))clear();});
    const exportButton=button("Export preferences","ghost",()=>{
      if(!active()||!saved||!consent.checked)return;
      K.download("aira-shopping-preferences.json",JSON.stringify({version:1,deviceOnly:true,preferences:saved},null,2),"application/json");
      say(message,"Downloaded a private local copy. Handle it like personal information.");
    });
    const review=button("Review Chat brief","ghost",()=>{
      if(!active()||!saved||!consent.checked)return;
      panel.querySelector("dialog")?.remove();
      const dialog=el("dialog","shopping-profile-dialog"),heading=el("h3","","Review your shopping brief");
      heading.id="shoppingProfileBriefTitle";dialog.setAttribute("aria-labelledby",heading.id);
      const text=textarea(10,{maxlength:12000,"aria-label":"Shopping brief"});
      const details=Object.entries(saved).filter(([,v])=>v&&v!=="No preference").map(([id,v])=>labels[id]+": "+v);
      text.value="Please use these preferences only when relevant to my next shopping question. Ask if anything is unclear. Do not make purchases, contact stores, create reminders, or send data elsewhere without my separate approval. Prices and availability should be verified.\n\n"+details.join("\n")+"\n\nMy shopping question: ";
      const modalStatus=status(),modalActions=el("div","shopping-profile-actions");
      modalActions.append(button("Open in Chat","primary",()=>{
        const app=window.AiraApp;
        if(!active()||!saved||!consent.checked||!app?.prefillInput){dialog.close();return;}
        if(app.state.busy){say(modalStatus,"Wait for the current chat reply before opening this brief.",true);return;}
        const existing=document.querySelector("#input");
        if(existing?.value.trim()&&!confirm("Replace the current unsent chat draft with this reviewed brief?"))return;
        const value=text.value.trim();
        if(!value){say(modalStatus,"Enter a brief first.",true);return;}
        dialog.close();location.hash="#/chat";app.prefillInput(value);existing?.dispatchEvent(new Event("input",{bubbles:true}));
      }),button("Close","ghost",()=>dialog.close()));
      dialog.append(heading,el("p","shopping-profile-note","Remove any details you do not want to share. Opening Chat only prepares a draft; it does not send a request."),text,modalActions,modalStatus);
      dialog.addEventListener("close",()=>dialog.remove(),{once:true});
      panel.append(dialog);dialog.showModal();
    });
    actions.append(save,review,exportButton,reset);
    function update(){controls.disabled=!consent.checked;save.disabled=!consent.checked;review.disabled=!saved||!consent.checked;exportButton.disabled=!saved||!consent.checked;}
    consent.addEventListener("change",()=>{
      if(!active())return;
      if(!consent.checked&&saved){if(!confirm("Turn off shopping personalization and clear this device's saved preferences?")||!clear()){consent.checked=true;update();return;}}
      update();
    });
    update();panel.append(consentLabel,controls,actions,message,note);
    // Remove visible preference data immediately on identity changes; do not
    // allow an old dialog or async mount to act on a different account.
    const cleanup=()=>{if(!active()){document.removeEventListener("aira:update",cleanup);panel.remove();}};
    document.addEventListener("aira:update",cleanup);
  }
  window.AiraShoppingProfile={mount};
})();
