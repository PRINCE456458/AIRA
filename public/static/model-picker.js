// Progressive enhancement: provider monograms, local search and accessible model
// selection. The existing native select remains the only source of model IDs;
// disabled choices never become selectable or trigger a provider call.
(() => {
  "use strict";
  const select=document.querySelector("#modelHub"),wrap=document.querySelector("#modelHubWrap");
  if(!select||!wrap||typeof HTMLDialogElement==="undefined"||!HTMLDialogElement.prototype.showModal)return;
  const providers={
    openai:["OpenAI","O","mint"],google:["Google","✦","blue"],anthropic:["Anthropic","A","orange"],
    deepseek:["DeepSeek","D","blue"],perplexity:["Perplexity","P","cyan"],"x-ai":["xAI","X","slate"],
    "meta-llama":["Meta","∞","blue"],meta:["Meta","∞","blue"],qwen:["Qwen","Q","violet"],
    mistralai:["Mistral AI","M","orange"],nvidia:["NVIDIA","N","green"],moonshotai:["Moonshot AI","☾","slate"],
    "z-ai":["Z.ai","Z","slate"],minimax:["MiniMax","M","violet"],microsoft:["Microsoft","M","blue"],
    "huggingface":["Hugging Face","H","orange"],cohere:["Cohere","C","mint"],nousresearch:["Nous Research","N","violet"],
    openrouter:["OpenRouter","↗","violet"],"arcee-ai":["Arcee AI","A","cyan"],"stepfun":["StepFun","S","blue"],
    aira:["AIRA","a","cyan"]
  };
  const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n};
  function brand(o){
    const id=o.value.includes("/")?o.value.split("/")[0].toLowerCase():"";
    if(!id&&o.index===0)return providers.aira;
    if(providers[id])return providers[id];
    const name=id||"Unconfirmed provider";
    return [name,name.slice(0,1).toUpperCase()||"?","slate"];
  }
  function icon(o){const b=brand(o),n=node("span","mh-icon mh-"+b[2],b[1]);n.setAttribute("aria-hidden","true");return n;}
  const trigger=node("button","mh-trigger");trigger.type="button";trigger.id="modelHubTrigger";
  trigger.setAttribute("aria-haspopup","dialog");trigger.setAttribute("aria-expanded","false");trigger.setAttribute("aria-label","Choose chat model");
  const label=node("span","mh-trigger-label"),chevron=node("span","mh-chevron","⌄");chevron.setAttribute("aria-hidden","true");
  const dialog=node("dialog","mh-dialog");dialog.id="modelHubDialog";dialog.setAttribute("aria-labelledby","mhDialogTitle");
  const header=node("header","mh-head"),heading=node("h2","","Choose a model");heading.id="mhDialogTitle";
  const close=node("button","mh-close","×");close.type="button";close.setAttribute("aria-label","Close model picker");
  header.append(heading,close);
  const hint=node("p","mh-note","Provider symbols identify model families. Only verified free models can be selected.");
  const search=node("input","mh-search");search.type="search";search.placeholder="Find a model or provider";search.setAttribute("aria-label","Search chat models");
  const results=node("div","mh-results");results.setAttribute("aria-live","polite");
  dialog.append(header,hint,search,results);document.body.append(dialog);
  wrap.classList.add("mh-enhanced");wrap.append(trigger);select.tabIndex=-1;select.setAttribute("aria-hidden","true");
  function sync(){
    const selected=select.selectedOptions[0]||select.options[0];if(!selected)return;
    label.textContent=selected.textContent.split(" · ")[0];trigger.replaceChildren(icon(selected),label,chevron);
    trigger.title=selected.textContent;trigger.disabled=select.disabled;
    trigger.setAttribute("aria-label","Choose chat model: "+label.textContent);
    if(select.disabled&&dialog.open)dialog.close();
    if(dialog.open)paint();
  }
  function paint(){
    const q=search.value.trim().toLowerCase();results.replaceChildren();let count=0;
    const groups=new Map();
    for(const o of select.options){
      const family=brand(o)[0];if(![o.textContent,o.value,family].join(" ").toLowerCase().includes(q))continue;
      const group=o.parentElement.tagName==="OPTGROUP"?o.parentElement.label:"Default model";
      if(!groups.has(group))groups.set(group,[]);groups.get(group).push(o);
    }
    for(const [name,options] of groups){
      results.append(node("h3","mh-group",name));
      for(const o of options){
        const b=node("button","mh-option");b.type="button";b.disabled=o.disabled||select.disabled;
        const picked=o.index===select.selectedIndex;
        b.setAttribute("aria-pressed",String(picked));
        const copy=node("span","mh-copy");const [title,...status]=o.textContent.split(" · ");
        copy.append(node("strong","",title),node("small","",brand(o)[0]+(status.length?" · "+status.join(" · "):"")));
        if(o.dataset.context)copy.append(node("small","","Context "+Number(o.dataset.context).toLocaleString()+" tokens"+(o.dataset.output?" · max output "+Number(o.dataset.output).toLocaleString():"")+(o.dataset.reasoning?" · reasoning: "+o.dataset.reasoning:"")));
        b.append(icon(o),copy,node("span","mh-state",picked?"✓":b.disabled?"Unavailable":""));
        b.onclick=()=>{
          if(b.disabled||o.disabled||select.disabled||!select.contains(o))return;
          select.selectedIndex=o.index;select.dispatchEvent(new Event("change",{bubbles:true}));dialog.close();
        };
        results.append(b);count++;
      }
    }
    if(!count)results.append(node("p","mh-note","No matching models."));
  }
  trigger.onclick=()=>{if(select.disabled)return;search.value="";paint();dialog.showModal();trigger.setAttribute("aria-expanded","true");search.focus();};
  close.onclick=()=>dialog.close();
  dialog.addEventListener("close",()=>{trigger.setAttribute("aria-expanded","false");if(!trigger.disabled)trigger.focus({preventScroll:true});});
  dialog.addEventListener("click",e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
  search.oninput=paint;select.addEventListener("change",sync);
  new MutationObserver(sync).observe(select,{childList:true,subtree:true,attributes:true,attributeFilter:["disabled","selected"]});
  sync();
})();
