const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.AIRA_CHROME||undefined,args:["--no-sandbox"]});
 try{
 for(const width of [1360,820,390,360]){
  const page=await browser.newPage({viewport:{width,height:850},serviceWorkers:"block"});
  const saved=new Map(),requests=[],errors=[];
  let catalogReads=0,cookbookReads=0;
  page.on("pageerror",e=>errors.push(e.message));
  page.on("dialog",d=>d.accept());
  await page.route("**/*",async route=>{
   const r=route.request(),u=new URL(r.url()),p=u.pathname;
   if(u.origin!=="http://localhost")return route.abort();
   if(p.startsWith("/static/")&&fs.existsSync("public"+p)&&fs.statSync("public"+p).isFile()){
    if(p.endsWith("/skill-catalog.json"))catalogReads++;
    if(p.endsWith("/cookbook-catalog.json"))cookbookReads++;
    return route.fulfill({path:path.resolve("public"+p)});
   }
   if(!p.startsWith("/api/"))return route.fulfill({contentType:"text/html",body:fs.readFileSync("pages/index.html","utf8").replaceAll("__ORIGIN__",u.origin)});
   if(p==="/api/config")return route.fulfill({json:{features:{search:true,image:false},modes:[{id:"aira",label:"AIRA"},{id:"dot",label:"DOT"}]}});
   if(p==="/api/me")return route.fulfill({json:{email:"fixture@example.invalid",id:1}});
   if(p==="/api/chats")return route.fulfill({json:{chats:[]}});
   if(p.startsWith("/api/chats/")&&r.method()==="PUT"){saved.set(p,r.postDataJSON());return route.fulfill({json:{ok:true}})}
   if(p.startsWith("/api/chat")&&r.method()==="POST"){requests.push(r.postDataJSON());return route.fulfill({status:500,json:{error:"Unexpected model/tool request"}})}
   if(r.method()!=="GET")requests.push({path:p,body:r.postData()});
   return route.fulfill({json:{items:[],chats:[],projects:[],tasks:[],email:"fixture@example.invalid",id:1}});
  });
  await page.goto("http://localhost/chat#/chat",{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.AiraApp?.state?.accountId===1);
  assert.equal(catalogReads,0,"Catalog must load lazily");
  const input=page.locator("#input");
  await page.locator("#chatToolsMenu summary").click();
  await page.getByRole("button",{name:"Skills · Local tools",exact:true}).click();
  await page.getByRole("dialog").getByRole("button",{name:"Use Deduplicate lines",exact:true}).click();
  assert.equal(await input.inputValue(),"/skill dedup\n");
  await input.fill("/skill dedup\nalpha\nbeta\nalpha");
  await page.locator("#form").evaluate(e=>e.requestSubmit());
  await page.getByText("Local skill · Deduplicate lines",{exact:false}).waitFor();
  const bubble=page.locator(".msg.local-skill-result .bubble").last();
  assert.match(await bubble.textContent(),/Removed 1 duplicate lines.\n\nalpha\nbeta$/);
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("aira_chat_v2")).messages.some(m=>m.localSkill==="dedup"));
  assert([...saved.values()].some(x=>x.messages.some(m=>m.localSkill==="dedup")));
  await page.reload({waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.AiraApp?.state?.accountId===1);
  await page.getByText("Local skill · Deduplicate lines",{exact:false}).waitFor();
  assert.equal(await page.locator(".msg.local-skill-result .bubble").count(),1);
  await input.fill("/skill checklist\nremind me to test\n<script>alert(1)</script>");
  await page.locator("#form").evaluate(e=>e.requestSubmit());
  await page.getByText("Local skill · Checklist",{exact:false}).waitFor();
  assert.equal(await page.locator(".msg.local-skill-result script").count(),0);
  assert.match(await page.locator(".msg.local-skill-result .bubble").last().textContent(),/☐ remind me to test/);
  await input.fill("/skill mask\nnotstored@example.invalid");
  assert(!await page.evaluate(()=>JSON.stringify(localStorage).includes("notstored@example.invalid")));
  await page.locator("#form").evaluate(e=>e.requestSubmit());
  await page.getByText("Pattern PII masking requires Temporary Chat.",{exact:false}).waitFor();
  await page.evaluate(()=>window.AiraApp.toggleTemporary());
  await input.fill("/skill mask\nnotstored@example.invalid");
  await page.locator("#form").evaluate(e=>e.requestSubmit());
  await page.getByText("Local skill · Pattern PII mask",{exact:false}).waitFor();
  assert(!await page.locator("#chat").innerText().then(x=>x.includes("notstored@example.invalid")));
  assert(!await page.evaluate(()=>JSON.stringify(localStorage).includes("notstored@example.invalid")));
  await input.fill("Follow up with provider");
  await page.locator("#form").evaluate(e=>e.requestSubmit());
  await page.getByText("For privacy, start another chat",{exact:false}).waitFor();
  await page.evaluate(()=>window.AiraApp.toggleTemporary());
  await page.evaluate(()=>{location.hash="#/plugins"});
  await page.getByRole("heading",{name:"Plugins",exact:true}).first().waitFor();
  await page.getByRole("button",{name:"Skills",exact:true}).click();
  await page.getByRole("heading",{name:"Local Skills",exact:true}).waitFor();
  assert.equal(catalogReads,0);
  await page.getByRole("button",{name:"Discover repository references",exact:true}).click();
  await page.getByText("2806 of 2806 references · Page 1 of 234",{exact:true}).waitFor();
  assert.equal(catalogReads,1);
  await page.getByRole("button",{name:"Next page",exact:true}).click();
  await page.getByText("2806 of 2806 references · Page 2 of 234",{exact:true}).waitFor();
  await page.getByRole("searchbox",{name:"Search repository references",exact:true}).fill("no-such-repo-zzzz");
  await page.getByText("No matching reference listings.",{exact:true}).waitFor();
  await page.getByRole("searchbox",{name:"Search repository references",exact:true}).fill("privategpt");
  await page.getByRole("button",{name:"Find in Chat",exact:true}).first().click();
  await page.waitForFunction(()=>location.hash==="#/chat");
  assert.match(await input.inputValue(),/^\/skill discover\n/);
  await page.locator("#form").evaluate(e=>e.requestSubmit());
  await page.getByText("Local skill · Discover Skills",{exact:false}).waitFor();
  assert.match(await page.locator(".msg.local-skill-result .bubble").last().textContent(),/reference listings, not installed/);
  assert.equal(cookbookReads,0);
  await input.fill("/skill cookbook\nclaude");await page.locator("#form").evaluate(e=>e.requestSubmit());
  await page.getByText("Local skill · OpenAI Cookbook",{exact:false}).waitFor();
  assert.match(await page.locator(".msg.local-skill-result .bubble").last().textContent(),/Migrate from Claude Managed Agents/);assert.equal(cookbookReads,1);
  assert.equal(requests.filter(x=>x.path?.includes("/tasks")||x.path?.includes("/automation")||!x.path).length,0,JSON.stringify(requests));
  assert(!errors.length,errors.join(";"));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Horizontal overflow");
  console.log("Local Skills chat, catalog, temporary privacy and responsive fixture passed",width);
  await page.close();
 }
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
