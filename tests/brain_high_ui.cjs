// Real browser, real Flask requests and isolated SQLite; only the provider is a fixture.
const {chromium}=require("playwright-core"),assert=require("node:assert/strict");
const origin=process.env.SPACE_TEST_ORIGIN;
if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error("Use isolated workspace server");
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:["--no-sandbox"]};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve("@sparticuz/chromium"))).default;launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(a))};}
 const browser=await chromium.launch(launch);
 try{
 for(const width of [1360,820,390,360]){
  const ctx=await browser.newContext({viewport:{width,height:850},serviceWorkers:"block"});
  const sign=await ctx.request.post(origin+"/api/signup",{data:{email:"brain-high-"+width+"@example.invalid",password:"ExamplePassword123!"},headers:{Origin:origin}});
  assert(sign.ok(),await sign.text());
  const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.goto(origin+"/chat");await page.waitForFunction(()=>window.AiraApp?.state?.user);
  const deep=page.locator("#thinkDeeper");await deep.waitFor();await deep.click();
  assert.equal(await deep.getAttribute("aria-pressed"),"true");
  async function send(value){
    await page.locator("#input").fill(value);
    const request=page.waitForResponse(r=>r.url()===origin+"/api/chat"&&r.request().method()==="POST");
    await page.locator("#form").evaluate(e=>e.requestSubmit());
    const response=await request;assert(response.ok(),await response.text());
    return await response.text();
  }
  let body=await send("Calculate 7/8.");
  assert.match(body,/"text":\s*"0\.875"/);assert.match(body,/"status":\s*"completed"/);
  await page.locator(".msg .bubble").filter({hasText:"0.875"}).last().waitFor();
  const long="Use previous context. "+"Detailed constraints, keep all details. ".repeat(250)+"FINAL-MARKER-नमस्ते";
  body=await send(long);assert.match(body,/"status":\s*"completed"/);assert.match(body,/FINAL-MARKER-नमस्ते/);
  await page.getByText("Local fixture complete: FINAL-MARKER-नमस्ते",{exact:true}).waitFor();
  body=await send("FIXTURE EMPTY RESPONSE");assert.match(body,/"status":\s*"failed"/);assert.doesNotMatch(body,/"status":\s*"completed"/);
  await page.getByText("AIRA received no visible answer.",{exact:false}).first().waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"horizontal overflow");
  assert.equal(errors.length,0,errors.join("; "));
  console.log("HIGH BRAIN actual browser / Flask / SQLite / SSE fixture passed",width);
  await ctx.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
