// Actual local AIRA app and local account; fixture AI response, no external APIs.
const {chromium}=require("playwright-core"),assert=require("node:assert/strict");
const origin=process.env.SPACE_TEST_ORIGIN;
if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error("Use isolated workspace server");
(async()=>{
let opts={executablePath:process.env.AIRA_CHROME||undefined,args:["--no-sandbox"]};
if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve("@sparticuz/chromium"))).default;opts={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(a))}}
const browser=await chromium.launch(opts);
try{
for(const width of [1360,820,390,360]){
 const ctx=await browser.newContext({viewport:{width,height:850},serviceWorkers:"block"});
 const signup=await ctx.request.post(origin+"/api/signup",{data:{email:"cosmic-"+width+"-"+Date.now()+"@example.invalid",password:"ExamplePassword123!"},headers:{Origin:origin}});assert(signup.ok(),await signup.text());
 const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/api/config",async route=>{const r=await route.fetch();const cfg=await r.json();cfg.chatMode="development-mock";cfg.chatProvider=null;await route.fulfill({status:r.status(),json:cfg})});
 let chatCalls=0;await page.route("**/api/chat",async route=>{chatCalls++;await route.fulfill({contentType:"text/plain",body:"[FIXTURE] Stars are ready. This is a local test reply."})});
 await page.goto(origin+"/chat#/chat");await page.waitForFunction(()=>window.AiraApp?.state?.user&&window.AiraCosmicMotion);
 assert.equal(await page.locator("html").getAttribute("data-theme"),"light");
 assert.equal(await page.evaluate(()=>getComputedStyle(document.body,"::before").animationName),"aira-valley-breathe");
 await page.locator("#themeToggle").click();
 assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");
 const stars=page.locator("#aira-cosmic-stars");assert(await stars.isVisible());const before=await stars.evaluate(el=>el.toDataURL());await page.waitForTimeout(220);assert.notEqual(await stars.evaluate(el=>el.toDataURL()),before);
 const input=page.locator("#input");await input.fill("Explain cosmic stars");await page.locator("#send").click();
 await page.locator('.aira-cosmic-burst[data-kind="message"]').first().waitFor();await page.getByText("[FIXTURE] Stars are ready. This is a local test reply.",{exact:true}).waitFor();
 assert.equal(chatCalls,1);
 if(process.env.AIRA_AUTOMATION_SCREENSHOTS)await page.screenshot({path:process.env.AIRA_AUTOMATION_SCREENSHOTS+"-chat-"+width+".png"});
 // A wide range of implemented workspaces inherit the same cosmic surface.
 for(const route of ["home","team","image","research","agents","files","planner","tasks","library","settings"]){
   await page.evaluate(v=>location.hash="#/"+v,route);
   console.log("checking",width,route);
   await page.waitForFunction(v=>{const el=document.querySelector("#view-"+v);return el&&!el.hidden&&(["home","chat","projects","help"].includes(v)||el.dataset.mounted==="1")},route,{timeout:10000});
   const view=page.locator("#view-"+route);assert(await view.isVisible(),route);
   const bg=await view.evaluate(el=>getComputedStyle(el).backgroundColor),c=bg.match(/[\d.]+/g)?.map(Number)||[];
   if(c.length>=3&&!(c.length===4&&c[3]===0)){assert((c[0]+c[1]+c[2])/3<90,route+" unexpectedly bright: "+bg)}
   assert(await stars.isVisible(),route+" stars");
   if(process.env.AIRA_AUTOMATION_SCREENSHOTS&&["team","image","research","settings"].includes(route))await page.screenshot({path:process.env.AIRA_AUTOMATION_SCREENSHOTS+"-"+route+"-"+width+".png"});
 }
 await page.evaluate(()=>location.hash="#/chat");await page.locator("#view-chat").waitFor({state:"visible"});
 await page.emulateMedia({reducedMotion:"reduce"});await page.waitForTimeout(120);const still=await stars.evaluate(el=>el.toDataURL());await page.waitForTimeout(250);assert.equal(await stars.evaluate(el=>el.toDataURL()),still);
 await page.emulateMedia({reducedMotion:"no-preference"});await page.locator("#themeToggle").click();assert.equal(await page.locator("html").getAttribute("data-theme"),"light");assert.equal(await stars.isVisible(),false);
 await page.locator("#themeToggle").click();assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");assert(await stars.isVisible());
 for(const path of ["/spaces","/tracker"]){
   await page.goto(origin+path);await page.locator("#aira-cosmic-stars").waitFor({state:"visible"});await page.waitForFunction(()=>document.querySelector("main")?.innerText.trim().length>20);
   const c=page.locator("#aira-cosmic-stars");let a=await c.evaluate(el=>el.toDataURL());await page.waitForTimeout(220);assert.notEqual(await c.evaluate(el=>el.toDataURL()),a,path+" animated");
   assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");
   if(process.env.AIRA_AUTOMATION_SCREENSHOTS)await page.screenshot({path:process.env.AIRA_AUTOMATION_SCREENSHOTS+path.replace("/","-")+"-"+width+".png"});
 }
 assert.deepEqual(errors,[]);console.log("COSMIC WORKSPACE PASS",width,"10 features, real local signup, accepted fixture reply starburst, light preference, reduced motion");
 await ctx.close();
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
