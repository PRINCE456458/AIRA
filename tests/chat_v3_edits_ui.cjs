// Standalone fixture: no provider calls, production state, or real credentials.
const assert=require("node:assert/strict"),path=require("node:path");
const {chromium}=require("playwright-core");
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:["--no-sandbox"]};
 if(process.env.AIRA_CI_BROWSER){
  const binary=(await import(require.resolve("@sparticuz/chromium"))).default;
  launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(a))};
 }
 const browser=await chromium.launch(launch);
 try{
 for(const width of [1360,390,360]){
  const page=await browser.newPage({viewport:{width,height:850}});
  const original="ગુજરાતી 😀 \\(x+1=2\\)\r\n\r\nSame paragraph\r\n\r\nSame paragraph\r\n\r\n```js\r\n  let x = 1;\r\n```\r\n\r\nEnd.";
  await page.setContent('<main id="root"></main>');
  await page.addStyleTag({path:path.resolve("public/static/chat-v3-edits.css")});
  await page.addScriptTag({path:path.resolve("public/static/chat-v3-edits.js")});
  await page.evaluate(source=>{
   window.calls=0;window.drafts=[];window.clip="";
   Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async t=>{window.clip=t}}});
   window.s={accountId:"x",chatId:"branch",index:1,revision:0,content:source,busy:false,temporary:false,model:"fixture"};
   window.draw=()=>{
    const root=document.getElementById("root"), row=document.createElement("article");row.className="msg bot";
    const bubble=document.createElement("div");bubble.className="bubble";
    const text=document.createElement("p");text.textContent=window.s.content;
    const code=document.createElement("div");code.className="codeblock";code.innerHTML='<div class="cbtn"><button class="copy">Copy</button></div><pre><code></code></pre>';
    code.querySelector("code").textContent="  let x = 1;";
    const table=document.createElement("div");table.className="md-table-wrap";
    const tab=document.createElement("table"), tr=document.createElement("tr"), cell=document.createElement("td");
    cell.textContent="Wide cell ".repeat(60);cell.style.whiteSpace="nowrap";tr.append(cell);tab.append(tr);table.append(tab);
    bubble.append(text,code,table);row.append(bubble);root.replaceChildren(row);
    window.AiraChatV3Edits.mount(row,{
      snapshot:()=>({...window.s}),
      preview:async(s,signal)=>{window.calls++;await new Promise(r=>{window.finishPreview=r});if(signal.aborted)throw Error("cancelled");return "<img src=x onerror=alert(1)>"},
      apply:async(s,r)=>{
       if(window.s.revision!==s.revision||window.s.chatId!==s.chatId)return false;
       window.s={...window.s,content:AiraChatV3Edits.replace(s,r),revision:window.s.revision+1};window.draw();return {...window.s}
      },
      undo:async record=>{
       if(record.revision!==window.s.revision||record.content!==window.s.content)return false;
       window.s={...window.s,content:record.selection.content,revision:window.s.revision+1};window.draw();return true
      },
      draft:t=>window.drafts.push(t)
    })
   };window.draw();
  },original);
  assert.equal(await page.locator(".v3-math-source").textContent(),"\\(x+1=2\\)");
  assert(await page.locator(".md-table-wrap").evaluate(el=>el.scrollWidth>el.clientWidth));
  await page.getByRole("button",{name:"આને સરળ રીતે સમજાવો."}).click();
  assert.equal(await page.evaluate(()=>window.calls),0);
  assert.equal(await page.evaluate(()=>window.drafts.length),1);
  await page.getByRole("button",{name:"Copy",exact:true}).click();
  assert.equal(await page.evaluate(()=>window.clip),"  let x = 1;\r\n");
  await page.getByRole("button",{name:"Edit paragraph"}).click();
  const chooser=page.getByRole("combobox",{name:"Paragraph to replace"});
  assert.equal(await chooser.locator("option").count(),4);
  await chooser.selectOption("2");
  await page.getByRole("textbox",{name:"Optional correction"}).fill("Replace only the second copy");
  await page.getByRole("button",{name:"Generate preview"}).click();
  await page.evaluate(()=>window.finishPreview());
  await page.getByText("Review this replacement before applying.").waitFor();
  assert.equal(await page.locator(".v3-edit-preview img").count(),0);
  assert.equal(await page.locator(".v3-edit-preview").textContent(),"<img src=x onerror=alert(1)>");
  assert.equal(await page.evaluate(()=>window.s.content),original);
  await page.getByRole("button",{name:"Apply replacement"}).click();
  await page.getByRole("button",{name:"Undo paragraph edit"}).waitFor();
  const revised=await page.evaluate(()=>window.s.content),target=original.lastIndexOf("Same paragraph");
  assert.equal(revised,original.slice(0,target)+"<img src=x onerror=alert(1)>"+original.slice(target+"Same paragraph".length));
  await page.getByRole("button",{name:"Undo paragraph edit"}).click();
  assert.equal(await page.evaluate(()=>window.s.content),original);
  await page.getByRole("button",{name:"Edit paragraph"}).click();
  await page.getByRole("button",{name:"Generate preview"}).click();
  await page.getByRole("button",{name:"Cancel",exact:true}).click();
  await page.evaluate(()=>window.finishPreview());
  assert.equal(await page.evaluate(()=>window.s.content),original);
  await page.getByRole("button",{name:"Edit paragraph"}).click();
  await page.getByRole("button",{name:"Generate preview"}).click();
  await page.evaluate(()=>{window.s.revision++;window.finishPreview()});
  await page.getByText("This answer changed. Preview discarded.").waitFor();
  assert(await page.getByRole("button",{name:"Apply replacement"}).isDisabled());
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log("V3 edits fixture passed "+width+": draft only, duplicate/Unicode range, safe preview, apply/undo, cancel, stale reject, exact code copy.");
  await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
