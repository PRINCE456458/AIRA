const {chromium}=require("playwright-core"),assert=require("node:assert/strict");
const origin=process.env.SPACE_TEST_ORIGIN;
if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error("isolated server only");
(async()=>{const b=await chromium.launch({executablePath:process.env.AIRA_CHROME,args:["--no-sandbox"]});
try{for(const width of [1360,820,390,360]){
 const c=await b.newContext({viewport:{width,height:850},serviceWorkers:"block"});
 const sign=await c.request.post(origin+"/api/signup",{data:{email:"cooldown-"+width+"@example.invalid",password:"ExamplePassword123!"},headers:{Origin:origin}});assert(sign.ok(),await sign.text());
 const page=await c.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 let requests=0;page.on("request",r=>{if(r.method()==="POST"&&r.url()===origin+"/api/chat")requests++});
 await page.goto(origin+"/chat");await page.waitForFunction(()=>window.AiraApp?.state?.user);
 await page.locator("#chatSearchMode").evaluate(el=>{el.value="off";el.dispatchEvent(new Event("change",{bubbles:true}))});
 const prompt="Explain the system rate limit quietly "+width;await page.locator("#input").fill(prompt);
 const response=page.waitForResponse(r=>r.url()===origin+"/api/chat"&&r.request().method()==="POST");
 await page.locator("#form").evaluate(e=>e.requestSubmit());const res=await response;
 assert.match(await res.text(),/"retry_after_seconds":\s*3/);
 await page.getByText(/Model cooling down · 3s/).first().waitFor();await page.waitForFunction(()=>!window.AiraApp.state.busy);
 assert.equal(await page.locator("#input").inputValue(),prompt);assert.equal(requests,1);
 await page.locator("#form").evaluate(e=>e.requestSubmit());await page.getByText(/no extra request was sent/).waitFor();assert.equal(requests,1);
 await page.getByRole("button",{name:"Cancel queued retry"}).waitFor();
 if(width===820){
   await page.getByRole("button",{name:"Cancel queued retry"}).click();
   await page.getByRole("button",{name:"Retry the last AIRA message"}).waitFor({timeout:6000});
   assert.equal(requests,1);await page.locator("#form").evaluate(e=>e.requestSubmit());
 }
 await page.getByText("Cooldown fixture complete.").waitFor({timeout:10000});assert.equal(requests,2);
 assert.equal(errors.length,0,errors.join("; "));console.log("Provider cooldown: actual SSE, no duplicate, preserved draft, retry passed",width);await c.close();
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
