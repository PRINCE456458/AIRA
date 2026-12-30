const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium}=require("playwright-core");
(async()=>{
 const launch={executablePath:process.env.AIRA_CHROME||undefined};if(process.env.AIRA_CI_BROWSER){const bin=(await import(require.resolve("@sparticuz/chromium"))).default;launch.executablePath=await bin.executablePath();launch.args=bin.args.filter(x=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(x))}
 const browser=await chromium.launch(launch);
 try{
  const p=await browser.newPage({viewport:{width:1280,height:800},serviceWorkers:"block"});let signed=false,verified=false;
  await p.route("**/*",async route=>{const u=new URL(route.request().url());if(u.origin!=="http://localhost")return route.abort();const file={"/tracker":"tracker.html","/spaces":"spaces.html","/login":"login.html","/chat":"index.html"}[u.pathname];if(file)return route.fulfill({contentType:"text/html",body:fs.readFileSync("pages/"+file,"utf8").replaceAll("__ORIGIN__",u.origin)});
   if(u.pathname.startsWith("/static/")&&fs.existsSync("public"+u.pathname))return route.fulfill({path:path.resolve("public"+u.pathname)});
   if(u.pathname==="/api/auth/protection")return route.fulfill({json:{turnstile_enabled:false}});
   if(u.pathname==="/api/login"){signed=true;return route.fulfill({json:{ok:true}})}
   if(u.pathname==="/api/me")return route.fulfill({json:signed&&verified?{email:"fixture@example.invalid",id:1,pagePermissions:[],role:"viewer"}:{email:null}});
   if(u.pathname==="/api/spaces")return route.fulfill({status:401,json:{error:"Sign in required"}});
   if(u.pathname==="/api/tasks")return route.fulfill(verified?{json:{tasks:[]}}:{status:401,json:{error:"Session expired"}});
   return route.fulfill({json:{profile:null,items:[],chats:[],projects:[],data:[]}})
  });
  await p.goto("http://localhost/tracker");
  await p.getByRole("heading",{name:"Sign in to open AIRA Business"}).waitFor();
  assert.equal(new URL(p.url()).pathname,"/tracker");
  assert.equal(await p.getByRole("link",{name:"Sign in to AIRA"}).getAttribute("href"),"/login?next=/tracker");
  await p.goto("http://localhost/spaces");
  await p.getByRole("heading",{name:"Sign in to open Spaces"}).waitFor();
  assert.equal(new URL(p.url()).pathname,"/spaces");
  assert.equal(await p.getByRole("link",{name:"Sign in to AIRA"}).getAttribute("href"),"/login?next=/spaces");
  await p.goto("http://localhost/login?next=/tracker");
  await p.locator("#passwordEmail").fill("fixture@example.invalid");
  await p.locator("#password").fill("fixture-password");
  await p.locator("#passwordForm button[type=submit]").click();
  await p.getByText(/session could not be verified/).waitFor();
  assert.equal(new URL(p.url()).pathname,"/login");
  verified=true;
  await p.locator("#passwordForm button[type=submit]").click();
  await p.waitForURL("**/tracker");
  await p.waitForFunction(()=>document.querySelector("#account")?.textContent.includes("fixture"));
  await p.goto("http://localhost/login?next=https://evil.invalid");
  await p.locator("#passwordEmail").fill("fixture@example.invalid");
  await p.locator("#password").fill("fixture-password");
  await p.locator("#passwordForm button[type=submit]").click();
  await p.waitForURL("**/chat#*/home");
  assert.equal(new URL(p.url()).origin,"http://localhost");
  await p.goto("http://localhost/login?next="+encodeURIComponent("/chat#/tasks"));
  await p.locator("#passwordEmail").fill("fixture@example.invalid");
  await p.locator("#password").fill("fixture-password");
  await p.locator("#passwordForm button[type=submit]").click();
  await p.waitForURL("**/chat#*/tasks");
  await p.waitForFunction(()=>window.AiraApp?.state.user==="fixture@example.invalid");
  assert.equal(await p.evaluate(()=>window.AiraAuthReturn.safe("//evil.invalid")),null);
  assert.equal(await p.evaluate(()=>window.AiraAuthReturn.safe("/login?next=/tracker")),null);
  verified=false;
  await p.evaluate(()=>location.hash="#/home");
  await p.evaluate(()=>location.hash="#/tasks");
  await p.waitForFunction(()=>!document.getElementById("sessionNotice").hidden);
  await p.waitForFunction(()=>document.getElementById("sessionNotice").textContent.includes("expired"));
  assert.equal(await p.locator("#sessionNotice a").getAttribute("href"),"/login?next="+encodeURIComponent("/chat#/tasks"));
  assert.equal(await p.evaluate(()=>window.AiraApp.state.user),null);
  console.log("AUTH_RETURN PASS: Spaces and Business no redirect loop, verification gate, safe local destinations, shared expiry warning");
 }finally{await browser.close()}
})().catch(e=>{console.error("AUTH_RETURN FAIL",e.message);process.exitCode=1});
