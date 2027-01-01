// Actual local account, separate fresh database, synthetic AI reply only.
const {chromium}=require("playwright-core"),assert=require("node:assert/strict");
const origin=process.env.SPACE_TEST_ORIGIN;
if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error("Use isolated workspace server");
(async()=>{
let opts={executablePath:process.env.AIRA_CHROME||undefined,args:["--no-sandbox"]};
if(process.env.AIRA_CI_BROWSER){const b=(await import(require.resolve("@sparticuz/chromium"))).default;opts={executablePath:await b.executablePath(),args:b.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(a))}}
const browser=await chromium.launch(opts);
try{
for(const [width,height] of [[1360,850],[820,1180],[390,850],[360,640]]){
 const context=await browser.newContext({viewport:{width,height},serviceWorkers:"block"}),page=await context.newPage(),errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.goto(origin+"/login");await page.locator(".auth-card").waitFor();
 assert.equal(await page.locator("html").getAttribute("data-theme"),"light");
 if(process.env.AIRA_AUTOMATION_SCREENSHOTS&&[1360,390].includes(width))await page.screenshot({path:process.env.AIRA_AUTOMATION_SCREENSHOTS+"-login-"+width+".png"});
 const signup=await context.request.post(origin+"/api/signup",{data:{email:"AiraTester"+width+"@example.invalid",name:"AIRA Tester",password:"ExamplePassword123!"},headers:{Origin:origin}});assert(signup.ok(),await signup.text());
 await page.route("**/api/config",async route=>{const r=await route.fetch(),cfg=await r.json();cfg.chatMode="development-mock";cfg.chatProvider=null;await route.fulfill({status:r.status(),json:cfg})});
 await page.route("**/api/chat",async route=>route.fulfill({contentType:"text/plain",body:"[FIXTURE] Your cinematic workspace is ready."}));
 await page.goto(origin+"/chat#/chat");await page.waitForFunction(()=>window.AiraApp?.state?.user&&window.AiraCosmicMotion);
 assert.equal(await page.locator("html").getAttribute("data-theme"),"light");
 assert.equal(await page.evaluate(()=>getComputedStyle(document.body,"::before").animationName),"aira-valley-breathe");
 assert.equal(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor),"rgb(255, 255, 255)");
 assert.equal(await page.locator("#send").evaluate(e=>getComputedStyle(e).backgroundColor),"rgb(21, 21, 21)");
 if(process.env.AIRA_AUTOMATION_SCREENSHOTS&&[1360,390].includes(width))await page.screenshot({path:process.env.AIRA_AUTOMATION_SCREENSHOTS+"-chat-"+width+".png"});
 await page.locator("#input").fill("Hello AIRA");await page.locator("#send").click();
 await page.locator('.aira-cosmic-burst[data-kind="message"]').first().waitFor();
 await page.getByText("[FIXTURE] Your cinematic workspace is ready.",{exact:true}).waitFor();
 for(const route of ["home","team","image","research","agents","files","planner","tasks","library","settings"]){
  await page.evaluate(v=>location.hash="#/"+v,route);
  await page.waitForFunction(v=>{const el=document.querySelector("#view-"+v);return el&&!el.hidden&&(["home","chat","projects","help"].includes(v)||el.dataset.mounted==="1")},route,{timeout:12000});
  assert(await page.locator("#view-"+route).isVisible());
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),route+" overflow");
  if(process.env.AIRA_AUTOMATION_SCREENSHOTS&&[1360,390].includes(width)&&["team","image","research","settings"].includes(route))await page.screenshot({path:process.env.AIRA_AUTOMATION_SCREENSHOTS+"-"+route+"-"+width+".png"});
 }
 await page.emulateMedia({reducedMotion:"reduce"});assert.equal(await page.evaluate(()=>getComputedStyle(document.body,"::before").animationName),"none");
 await page.emulateMedia({reducedMotion:"no-preference"});
 for(const path of ["/spaces","/tracker"]){await page.goto(origin+path);await page.waitForFunction(()=>document.querySelector("main")?.innerText.trim().length>20);assert.equal(await page.locator("html").getAttribute("data-theme"),"light");if(process.env.AIRA_AUTOMATION_SCREENSHOTS&&[1360,390].includes(width))await page.screenshot({path:process.env.AIRA_AUTOMATION_SCREENSHOTS+path.replace("/","-")+"-"+width+".png"})}
 assert.deepEqual(errors,[]);await context.close(); console.log("CINEMATIC WORKSPACE PASS",width,"actual signup, chat fixture, sparkle, 10 feature screens, standalone workspace + reduced motion");
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
