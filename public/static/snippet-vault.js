(() => {
  "use strict";
  const $=id=>document.getElementById(id), KEY="aira_snippet_vault_v1";
  const list=$("snippetList"); if(!list)return;
  let items=[],filter="All",query="";
  try{const saved=JSON.parse(localStorage.getItem(KEY)||"[]");if(Array.isArray(saved))items=saved.filter(x=>x&&typeof x.id==="string"&&typeof x.title==="string"&&typeof x.body==="string").slice(0,300);}catch(_){}
  const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(items));$("snippetStatus").textContent="Saved locally on this device.";}catch(_){$("snippetStatus").textContent="Browser storage is full. Export or remove an item to make space."; }};
  const escapeText=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const render=()=>{
    const visible=items.filter(x=>(filter==="All"||x.category===filter)&&(!query||(x.title+" "+x.body+" "+x.category).toLowerCase().includes(query))).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.created-a.created);
    $("snippetCount").textContent=items.length;$("snippetExport").disabled=!items.length;
    $("snippetSummary").textContent=items.length?items.length+" saved item"+(items.length===1?"":"s")+" · pinned items appear first":"Your saved items stay in this browser.";
    list.innerHTML=visible.length?visible.map(x=>'<article class="snippet-card" data-snippet-id="'+escapeText(x.id)+'"><div class="snippet-card-top"><span class="snippet-type">'+escapeText(x.category)+'</span><button type="button" class="snippet-pin" data-action="pin" aria-label="Pin '+escapeText(x.title)+'" aria-pressed="'+!!x.pinned+'">'+(x.pinned?"★":"☆")+'</button></div><h4>'+escapeText(x.title)+'</h4><p>'+escapeText(x.body)+'</p><div class="snippet-card-foot"><button type="button" data-action="copy">Copy</button><button type="button" data-action="send">Send to AIRA ↗</button><button type="button" data-action="delete">Delete</button></div></article>').join(""):'<div class="snippet-empty">'+(items.length?"No matching snippets. Try another search or filter.":"Your vault is ready. Save your first useful snippet above.")+'</div>';
  };
  $("snippetSave").addEventListener("click",()=>{
    const title=$("snippetTitle").value.trim(),body=$("snippetBody").value.trim();
    if(!title||!body){$("snippetStatus").textContent="Title aur content dono enter karo.";return;}
    if(items.length>=300){$("snippetStatus").textContent="Vault limit reached (300 items). Export and remove older items first.";return;}
    items.unshift({id:(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random()),title,body,category:$("snippetCategory").value,pinned:false,created:Date.now()});
    save();$("snippetTitle").value="";$("snippetBody").value="";render();
  });
  $("snippetSearch").addEventListener("input",e=>{query=e.target.value.trim().toLowerCase();render();});
  document.querySelectorAll("[data-snippet-filter]").forEach(b=>b.addEventListener("click",()=>{filter=b.dataset.snippetFilter;document.querySelectorAll("[data-snippet-filter]").forEach(x=>{const on=x===b;x.classList.toggle("is-active",on);x.setAttribute("aria-pressed",String(on));});render();}));
  list.addEventListener("click",async e=>{
    const btn=e.target.closest("button[data-action]");if(!btn)return;
    const card=btn.closest("[data-snippet-id]"),item=items.find(x=>x.id===card?.dataset.snippetId);if(!item)return;
    if(btn.dataset.action==="pin"){item.pinned=!item.pinned;save();render();}
    if(btn.dataset.action==="delete"){items=items.filter(x=>x.id!==item.id);save();render();}
    if(btn.dataset.action==="copy"){try{await navigator.clipboard.writeText(item.body);$("snippetStatus").textContent="Copied: "+item.title;}catch(_){$("snippetStatus").textContent="Clipboard unavailable. Open the item text and copy manually.";}}
    if(btn.dataset.action==="send"){
      const input=$("input"),form=$("form"),mode=$("mode");
      if(!input||!form){$("snippetStatus").textContent="Chat is unavailable right now.";return;}
      const preferred=item.category==="Code"?"coder":item.category==="Prompt"?"aira":"study";
      if(mode&&Array.from(mode.options).some(o=>o.value===preferred))mode.value=preferred;
      input.value="Please help me work with this saved "+item.category.toLowerCase()+": "+item.title+"\n\n"+item.body;
      input.dispatchEvent(new Event("input",{bubbles:true}));
      $("snippetStatus").textContent="Opening AIRA chat…";
      const submit=()=>{form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));$("snippetStatus").textContent="Sent to AIRA chat.";};
      if(location.hash!=="#/chat"){location.hash="#/chat";setTimeout(submit,500);}else submit();
    }
  });
  $("snippetExport").addEventListener("click",()=>{
    if(!items.length)return;
    const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),items},null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="aira-snippet-vault.json";a.click();URL.revokeObjectURL(url);
    $("snippetStatus").textContent="Vault export created.";
  });
  render();
})();