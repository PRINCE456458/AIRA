// Actual Chat shell wiring; fixture API only, no credentials or vendor calls.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const{chromium}=require("playwright-core");
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:["--no-sandbox"]};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve("@sparticuz/chromium"))).default;launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(a))};}
 const browser=await chromium.launch(launch);
 try{
  for(const width of [1360,360]){
   const page=await browser.newPage({viewport:{width,height:850},serviceWorkers:"block"});const errors=[],calls=[];
   page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept().catch(()=>{}));
   const models=[{id:"qwen/qwen3-32b:free",label:"Qwen",free:true,enabled:true,status:"Free"},{id:"google/test:free",label:"Google fixture",free:true,enabled:true,status:"Free"}];
   let saved=[],activeId="",storedEdit=null;
   const original="Duplicate paragraph 😀\n\nMiddle paragraph\n\nDuplicate paragraph 😀";
   await page.route("**/*",async route=>{
     const req=route.request(),u=new URL(req.url()),p=u.pathname;
     if(u.origin!=="http://localhost")return route.abort();
     if(p.startsWith("/static/")&&fs.existsSync("public"+p)&&fs.statSync("public"+p).isFile())return route.fulfill({path:path.resolve("public"+p)});
     if(!p.startsWith("/api/"))return route.fulfill({contentType:"text/html",body:fs.readFileSync("pages/index.html","utf8").replaceAll("__ORIGIN__",u.origin)});
     if(p==="/api/config")return route.fulfill({json:{chatMode:"configured",features:{},modes:[{id:"aira",label:"AIRA"}],modelHubEnabled:true,modelHubRequested:models}});
     if(p==="/api/me")return route.fulfill({json:{email:"fixture@example.invalid",id:1}});
     if(p==="/api/model-hub")return route.fulfill({json:{models}});
     if(p.startsWith("/api/chats/")&&req.method()==="PUT"){const data=req.postDataJSON();activeId=p.split("/").at(-1);saved=data.messages;return route.fulfill({json:{ok:true}})}
     if(p==="/api/chats")return route.fulfill({json:{chats:activeId?[{id:activeId,title:"Fixture",mode:"aira"}]:[]}});
     if(p.startsWith("/api/chat-v3/edits/")){
       const data=req.postDataJSON(),m=saved[data.index];
       if(data.action==="validate")return route.fulfill({json:{prompt:"Replace selected paragraph only"}});
       if(data.action==="apply"){
         const chars=Array.from(m.content);storedEdit=m.content;
         m.versions=[m.content];m.content=chars.slice(0,data.start).join("")+data.replacement+chars.slice(data.end).join("");
       }else if(data.action==="undo"){m.content=storedEdit;m.versions=[]}
       return route.fulfill({json:{ok:true,message:m,revision:"fixture"}});
     }
     if(p==="/api/chat"){
       const payload=req.postDataJSON();calls.push(payload);
       const last=payload.messages.at(-1).content;
       const reply=last==="Replace selected paragraph only"?"Replacement paragraph":last==="Compare the two models"?("Result from "+payload.hub_model):original;
       const frames=[["delta",{text:reply}],["done",{status:"completed",context_omitted:0}]];
       const id=payload.request_id;
       const body=frames.map(([k,d],i)=>(id?"id: "+(i+1)+"\n":"")+"event: "+k+"\ndata: "+JSON.stringify(id?{...d,run_id:id,seq:i+1}:d)+"\n\n").join("");
       return route.fulfill({contentType:"text/event-stream",headers:{"X-AIRA-Selected-Model":payload.hub_model||"","X-Messages-Left":"10",...(id?{"X-AIRA-Run-ID":id}:{})},body});
     }
     return route.fulfill({json:{items:[],chats:[],projects:[],tasks:[],email:"fixture@example.invalid",id:1}});
   });
   await page.goto("http://localhost/chat",{waitUntil:"domcontentloaded"});
   await page.locator("#modelHubTrigger").click();
   await page.locator(".mh-option").filter({hasText:"Qwen"}).click();
   await page.locator("#input").fill("Create duplicate paragraphs");
   await page.locator("#send").click();
   await page.getByRole("button",{name:"Edit paragraph",exact:true}).last().waitFor({state:"visible"});
   await page.getByRole("button",{name:"Edit paragraph",exact:true}).last().click();
   const editor=page.locator(".chat-v3-edits").last();
   await editor.getByRole("combobox",{name:"Paragraph to replace"}).selectOption("2");
   await editor.getByRole("button",{name:"Generate preview"}).click();
   await editor.getByText("Replacement paragraph",{exact:true}).waitFor();
   await editor.getByRole("button",{name:"Apply replacement"}).click();
   await page.locator("#chat .msg.bot .bubble").last().getByText("Replacement paragraph",{exact:true}).waitFor();
   const changed=await page.evaluate(()=>window.AiraApp.transcript().at(-1).content);
   assert.equal(changed,"Duplicate paragraph 😀\n\nMiddle paragraph\n\nReplacement paragraph");
   await page.getByRole("button",{name:"Undo paragraph edit"}).last().click();
   await page.waitForFunction(expected=>window.AiraApp.transcript().at(-1).content===expected,original);
   assert.equal(await page.evaluate(()=>window.AiraApp.transcript().at(-1).content),original);
   await page.locator("#input").fill("Compare the two models");
   await page.locator("#chatToolsMenu summary").click();
   await page.getByRole("button",{name:"Compare free models",exact:true}).click();
   await page.getByRole("combobox",{name:"Model A"}).selectOption("qwen/qwen3-32b:free");
   await page.getByRole("combobox",{name:"Model B"}).selectOption("google/test:free");
   await page.getByRole("button",{name:"Compare · uses up to 2 requests",exact:true}).click();
   await page.getByRole("button",{name:"Use Qwen answer",exact:true}).waitFor({state:"visible"});
   await page.getByRole("button",{name:"Use Qwen answer",exact:true}).click();
   await page.waitForFunction(()=>window.AiraApp.transcript().at(-1).content==="Result from qwen/qwen3-32b:free");
   const result=await page.evaluate(()=>window.AiraApp.transcript());
   assert.equal(result.filter(m=>m.content==="Compare the two models").length,1);
   assert.equal(result.filter(m=>m.content.includes("Result from")).length,1);
   const comparable=calls.filter(p=>p.messages.at(-1).content==="Compare the two models");assert.equal(comparable.length,2);
   assert.deepEqual(comparable[0].messages,comparable[1].messages);
   assert(!errors.length,errors.join(";"));
   console.log("V3 actual shell: selective edit & undo, comparison selection and no duplicate history PASS",width);
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
