(() => {
  "use strict";
  const K = window.AiraKit, V = window.AiraViews;
  const { el, card, field, textarea, select, button, status, say, spinner, copy, download } = K;
  const STARTERS = [["landing","Landing page"],["portfolio","Personal portfolio"],["dashboard","SaaS dashboard"],["product","Product page"],["restaurant","Restaurant website"],["event","Event page"],["custom","Something else"]];
  const STYLES = [["modern","Modern / premium"],["minimal","Minimal / clean"],["dark","Dark / futuristic"],["bright","Bright / playful"],["editorial","Editorial / elegant"]];

  function extractHtml(raw) {
    const fence = String.fromCharCode(96).repeat(3);
    const re = new RegExp(fence + "(?:html|htm)?\\s*([\\s\\S]*?)" + fence, "i");
    const match = raw.match(re);
    const candidate = match ? match[1].trim() : raw.trim();
    const lower = candidate.toLowerCase();
    return lower.startsWith("<!doctype html") || lower.includes("<html") || lower.includes("<body") ? candidate : "";
  }

  V.builder = {
    mount() {},
    show(root) {
      root.replaceChildren();
      root.className = "view page-wrap app-builder-page";
      const hero = el("section","builder-hero");
      hero.append(el("span","builder-kicker","AIRA • CREATIVE WORKSPACE"),el("h2","","Turn your idea into a website."),el("p","","Describe what you want. AIRA writes the HTML, then you can preview it safely, edit the code and download your page."));
      const badges=el("div","builder-benefits");
      ["AI-generated HTML","Live sandbox preview","Editable source","Download anytime"].forEach(x=>badges.appendChild(el("span","",x)));
      hero.appendChild(badges);

      const formCard=card("1. Describe your website","Be specific about the sections, content and features. Do not enter passwords, API keys or private information.");
      const prompt=textarea(6,{maxlength:"1300",placeholder:"Example: Create a responsive portfolio for a student developer. Include an intro, about section, skills, projects, contact section and a dark purple visual theme."});
      prompt.maxLength=1300;
      const starter=select(STARTERS), style=select(STYLES,"modern");
      const fields=el("div","builder-fields");
      fields.append(field("Website type",starter),field("Visual direction",style));
      const examples=el("div","builder-examples");
      ["A modern portfolio for a student developer","A landing page for a productivity app","A clean dashboard for tracking study tasks"].forEach(example=>examples.appendChild(button(example,"builder-example",()=>{prompt.value=example;prompt.focus();})));
      const msg=status(), generate=button("✦ Generate website","primary builder-generate");
      formCard.append(fields,field("Your idea",prompt),examples,generate,msg);

      const workspace=card("2. Your website workspace","Generated code stays in this browser until you download it. Preview pages run in AIRA's restricted sandbox.");
      workspace.classList.add("builder-workspace");
      const emptyState=el("div","builder-empty");
      emptyState.append(el("span","builder-empty-icon","✦"),el("b","","Your canvas is ready"),el("p","","Generate your first website to see the editable code and preview controls here."));
      const editorWrap=el("div","builder-editor-wrap"); editorWrap.hidden=true;
      const toolbar=el("div","builder-toolbar"), stateLabel=el("span","builder-state","HTML SOURCE"), actions=el("div","builder-actions");
      const previewBtn=button("Preview","primary small"), copyBtn=button("Copy code","ghost small"), downloadBtn=button("Download HTML","ghost small");
      const saveBtn=button("Save project","ghost small"), savedSelect=select([["","Saved projects"]]), loadBtn=button("Load","ghost small");
      actions.append(previewBtn,copyBtn,downloadBtn,saveBtn,savedSelect,loadBtn); toolbar.append(stateLabel,actions);
      const source=textarea(18,{maxlength:"300000",placeholder:"Your generated HTML will appear here..."}); source.className="builder-source"; source.maxLength=300000;
      const editPrompt=textarea(3,{maxlength:"600",placeholder:"Example: Make the hero section more colourful and add a testimonials section."}); editPrompt.maxLength=600;
      const refineBtn=button("Refine website","primary"), refineRow=el("div","builder-refine-row");
      refineRow.append(field("What should AIRA change?",editPrompt),refineBtn);
      const editorMsg=status();
      editorWrap.append(toolbar,source,refineRow,editorMsg); workspace.append(emptyState,editorWrap);

      let lastPrompt="", activeController=null;
      function requestWorking(on,label) {
        generate.disabled=on; refineBtn.disabled=on;
        generate.textContent=on?"Generating...":"✦ Generate website";
        refineBtn.textContent=on?"Working...":"Refine website";
        if(on){emptyState.hidden=false;emptyState.replaceChildren(spinner(label||"AIRA is creating your website..."));}
      }
      async function requestBuilder(messages) {
        if(activeController) activeController.abort();
        activeController=new AbortController();
        const response=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},signal:activeController.signal,body:JSON.stringify({messages,mode:"builder",search:false})});
        if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||"AIRA could not generate the website. Please try again.");}
        if(!response.body||!response.body.getReader)throw new Error("This browser cannot read the AI response stream.");
        const reader=response.body.getReader(),decoder=new TextDecoder("utf-8");let raw="";
        for(;;){const part=await reader.read();if(part.done)break;raw+=decoder.decode(part.value,{stream:true});}
        return raw+decoder.decode();
      }
      function showEditor(html){source.value=html;emptyState.hidden=true;editorWrap.hidden=false;stateLabel.textContent="HTML SOURCE • "+Math.max(1,html.split(String.fromCharCode(10)).length)+" LINES";}
      const APP_STORE="aira_app_factory_projects_v1";
      function savedApps(){try{const value=JSON.parse(localStorage.getItem(APP_STORE)||"[]");return Array.isArray(value)?value.filter(x=>x&&typeof x.html==="string").slice(0,10):[];}catch(_){return [];}}
      function refreshSavedApps(){
        const items=savedApps(),selected=savedSelect.value;
        savedSelect.replaceChildren();
        const placeholder=el("option","","Saved projects");placeholder.value="";savedSelect.appendChild(placeholder);
        items.forEach(item=>{const option=el("option","",item.title+" · "+new Date(item.savedAt).toLocaleDateString());option.value=item.id;savedSelect.appendChild(option);});
        if(items.some(item=>item.id===selected))savedSelect.value=selected;
        loadBtn.disabled=!items.length;
      }
      saveBtn.addEventListener("click",()=>{
        const html=source.value.trim();if(!html)return say(editorMsg,"Generate a website before saving.",true);
        try{
          const items=savedApps().filter(item=>item.html!==html);
          const title=(prompt.value.trim()||lastPrompt||"Untitled website").replace(/\s+/g," ").slice(0,42);
          items.unshift({id:Date.now().toString(36),title,html,prompt:lastPrompt||prompt.value.trim(),savedAt:Date.now()});
          localStorage.setItem(APP_STORE,JSON.stringify(items.slice(0,10)));
          refreshSavedApps();savedSelect.value=items[0].id;say(editorMsg,"Project saved on this device. It is not uploaded to AIRA's server.");
        }catch(_){say(editorMsg,"Browser storage is full. Download the HTML before clearing older saved projects.",true);}
      });
      loadBtn.addEventListener("click",()=>{
        const item=savedApps().find(entry=>entry.id===savedSelect.value);
        if(!item)return say(editorMsg,"Choose a saved project first.",true);
        lastPrompt=item.prompt||"";showEditor(item.html);say(editorMsg,"Saved project loaded from this device.");
      });
      refreshSavedApps();
      async function preview() {
        const html=source.value.trim();say(editorMsg,"");
        if(!html)return say(editorMsg,"There is no HTML to preview yet.",true);
        if(html.length>300000)return say(editorMsg,"This page is too large to preview. Reduce the code size first.",true);
        previewBtn.disabled=true;previewBtn.textContent="Preparing...";
        try{
          const response=await fetch("/api/preview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({html})});
          const data=await response.json().catch(()=>({}));
          if(!response.ok)throw new Error(data.error||"Could not prepare the preview.");
          const dialog=document.querySelector("#previewDialog"),holder=document.querySelector("#pvHolder");
          if(!dialog||!holder)throw new Error("The preview window is unavailable.");
          holder.replaceChildren();
          const frame=document.createElement("iframe");
          frame.setAttribute("sandbox","allow-scripts allow-modals");frame.setAttribute("referrerpolicy","no-referrer");
          frame.title="AIRA App Builder website preview";frame.src=data.url;holder.appendChild(frame);
          if(typeof dialog.showModal==="function")dialog.showModal();else dialog.setAttribute("open","");
          say(editorMsg,"Preview ready. Your website is running in a restricted sandbox.");
        }catch(error){say(editorMsg,error.message||"Preview failed. Please try again.",true);}
        finally{previewBtn.disabled=false;previewBtn.textContent="Preview";}
      }

      generate.addEventListener("click",async()=>{
        const idea=prompt.value.trim();say(msg,"");say(editorMsg,"");
        if(idea.length<12){say(msg,"Please describe your website in at least 12 characters.",true);prompt.focus();return;}
        lastPrompt=["Create a complete, self-contained, responsive website as ONE HTML file.","Website type: "+starter.options[starter.selectedIndex].text,"Visual direction: "+style.options[style.selectedIndex].text,"User requirements: "+idea,"Include polished layout, accessible contrast, mobile responsiveness and realistic sample content. Put CSS and JavaScript inline. Do not include fake authentication, payments, financial forms, or collection of sensitive personal data. Return one short intro sentence and exactly one complete HTML code block marked html. No extra code blocks."].join(String.fromCharCode(10)+String.fromCharCode(10));
        requestWorking(true,"AIRA is designing your website...");
        try{
          const raw=await requestBuilder([{role:"user",content:lastPrompt}]),html=extractHtml(raw);
          if(!html)throw new Error("AIRA's reply did not contain a complete HTML page. Try a more specific prompt.");
          showEditor(html);say(msg,"Website generated. Preview it, edit the HTML or download your file.");
        }catch(error){if(error.name!=="AbortError")say(msg,error.message||"Generation failed.",true);}
        finally{activeController=null;requestWorking(false);if(!editorWrap.hidden)emptyState.hidden=true;else emptyState.replaceChildren(el("span","builder-empty-icon","✦"),el("b","","Your canvas is ready"),el("p","","Generate your first website to see the editable code and preview controls here."));}
      });

      refineBtn.addEventListener("click",async()=>{
        const instruction=editPrompt.value.trim(),currentHtml=source.value.trim();say(editorMsg,"");
        if(!currentHtml)return say(editorMsg,"Generate a website first.",true);
        if(instruction.length<5){say(editorMsg,"Tell AIRA what you want to change.",true);editPrompt.focus();return;}
        if(currentHtml.length>11000)return say(editorMsg,"This version is too large for one refinement request. Shorten the HTML before refining, or describe the change in a fresh generation.",true);
        const fence=String.fromCharCode(96).repeat(3);
        const nl=String.fromCharCode(10); const previous="Here is the current website HTML:"+nl+fence+"html"+nl+currentHtml+nl+fence;
        const change="Update the existing website with these changes: "+instruction+". Return the complete updated HTML file in exactly one html code block. Preserve existing working sections unless the change requires otherwise.";
        requestWorking(true,"AIRA is updating your website...");
        try{
          const raw=await requestBuilder([{role:"user",content:lastPrompt||"Create a website."},{role:"assistant",content:previous},{role:"user",content:change}]);
          const html=extractHtml(raw);if(!html)throw new Error("AIRA did not return updated HTML. Please try a simpler change.");
          showEditor(html);editPrompt.value="";say(editorMsg,"Website updated. Preview the new version to check it.");
        }catch(error){if(error.name!=="AbortError")say(editorMsg,error.message||"Could not refine the website.",true);}
        finally{activeController=null;requestWorking(false);}
      });
      previewBtn.addEventListener("click",preview);
      copyBtn.addEventListener("click",()=>copy(source.value,"HTML copied"));
      downloadBtn.addEventListener("click",()=>{const html=source.value.trim();if(!html)return say(editorMsg,"There is no HTML to download yet.",true);download("aira-website.html",html,"text/html;charset=utf-8");say(editorMsg,"HTML file downloaded.");});
      root.append(hero,formCard,workspace);
    }
  };
})();