const assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
const origin=process.env.DAY_ORIGIN.replace("127.0.0.1","localhost");
assert(/^http:\/\/localhost:\d+$/.test(origin));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.AIRA_CHROME||undefined});
 try{
  const p=await browser.newPage({viewport:{width:390,height:840},serviceWorkers:"block"});
  p.setDefaultTimeout(9000);p.on("dialog",d=>d.accept());
  await p.route("**/*",r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const cdp=await p.context().newCDPSession(p);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
  const user={email:"passkey@example.org",password:"Test-passkey-1234!"};
  const post=(path,data={})=>p.request.post(origin+"/api/"+path,{data,headers:{Origin:origin}});
  assert.equal((await post("signup",user)).status(),200);
  await p.goto(origin+"/settings",{waitUntil:"domcontentloaded"});
  await p.getByRole("button",{name:"Add passkey"}).click();
  const code=await p.locator(".recovery").first().innerText().catch(async e=>{console.log(await p.locator(".personal [role=status]").first().innerText());throw e;});
  assert.equal(await p.locator(".recovery").count(),6);
  console.log("SHIELD enrollment passed");
  await post("logout");
  assert.equal((await post("login",user)).status(),202);
  assert.equal((await p.request.get(origin+"/api/security/status")).status(),401);
  await p.goto(origin+"/login?second=1",{waitUntil:"domcontentloaded"});
  await p.getByRole("button",{name:"Verify passkey"}).click();
  await p.waitForURL("**/chat**",{timeout:8000,waitUntil:"commit"});
  assert.equal((await p.request.get(origin+"/api/security/status")).status(),200);
  console.log("SHIELD passkey sign-in passed");
  await post("logout");await post("login",user);
  assert.equal((await post("security/recover",{code})).status(),200);
  await post("logout");await post("login",user);
  assert.equal((await post("security/recover",{code})).status(),403);
  console.log("SHIELD recovery and replay rejection passed");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
