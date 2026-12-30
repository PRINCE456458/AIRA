// Real browser + local account and DB. Do not contact an external service.
const assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
const origin=process.env.DAY_ORIGIN;
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin));

async function exercise(browser,width){
  const page=await browser.newPage({viewport:{width,height:800},timezoneId:"Asia/Kolkata",serviceWorkers:"block"});
  const errors=[],writes=[],chats=[];
  let failSave=false,stage="setup";
  const step=name=>{stage=name;console.log("DAY_STAGE",width,stage)};
  page.on("pageerror",e=>errors.push(e.message.slice(0,100)));
  page.setDefaultTimeout(6000);
  await page.route("**/*",r=>{
    const req=r.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin!==origin)return r.fulfill({status:200,body:""});
    if(path==="/api/chat"){chats.push(path);return r.abort()}
    if(req.method()==="POST"&&["/api/tasks","/api/calendar/events","/api/expenses"].includes(path)){
      writes.push(path);
      if(failSave)return r.fulfill({status:503,json:{error:"test failure"}});
    }
    return r.continue();
  });
  const get=async path=>{
    const response=await page.request.get(origin+"/api/"+path);
    assert.equal(response.status(),200);return response.json();
  };
  const input=page.locator("#input"),modal=page.locator("#airaDay[open]");
  const button=name=>modal.getByRole("button",{name,exact:true});
  async function fit(){
    const inside=await modal.evaluate(d=>{
      const b=d.getBoundingClientRect();
      return b.x>=0&&b.right<=innerWidth+1&&b.bottom<=innerHeight+1&&d.scrollWidth<=d.clientWidth+1;
    });
    assert(inside,"My day exceeds the viewport");
  }
  async function ask(text){
    await input.fill(text);await input.press("Enter");await modal.waitFor();await fit();
  }
  async function save(kind){
    const prior=writes.length;
    await button("Save "+kind).click();
    await modal.getByRole("heading",{name:new RegExp(kind+" saved","i")}).waitFor();
    assert.equal(writes.length,prior+1);assert.equal(await input.inputValue(),"");await fit();
  }
  try{
    const signup=await page.request.post(origin+"/api/signup",{data:{email:"day+"+width+"@example.org",password:"Browser123!"}});
    assert.equal(signup.status(),200);
    await page.goto(origin+"/chat");
    await page.waitForFunction(()=>window.AiraApp?.state.accountId&&window.AiraDay);
    await input.waitFor();
    step("cancel");
    const question="kal 7 baje maths ki yaad dilana";
    await ask(question);
    assert.equal(await modal.locator('[name="time"]').inputValue(),"");
    await button("Save reminder").click();
    assert.equal(writes.length,0);
    await button("Cancel").click();
    assert.equal(await input.inputValue(),question);
    step("reminder");
    await ask("kal shaam 7 baje maths ki yaad dilana");
    const tomorrow=await modal.locator('[name="day"]').inputValue();
    assert.equal(await modal.locator('[name="time"]').inputValue(),"19:00");
    assert.equal((await get("tasks")).tasks.length,0);
    await modal.locator('[name="title"]').fill("Maths revision");
    await save("reminder");
    const first=(await get("tasks")).tasks[0];
    assert.equal(first.title,"Maths revision");assert.equal(first.due,tomorrow+"T19:00");
    const link=modal.locator("a[download]");
    // Exercise the actual download. A page fetch of a blob can be blocked by CSP.
    const [download]=await Promise.all([page.waitForEvent("download"),link.click()]);
    assert.equal(download.suggestedFilename(),"aira-reminder.ics");
    const file=await require("node:fs/promises").readFile(await download.path(),"utf8");
    assert(file.includes("BEGIN:VALARM")&&file.includes("SUMMARY:Maths revision"));
    await button("Done").click();
    step("event");
    await ask("kal subah 10 baje physics viva calendar mein daal do");
    await modal.locator('[name="length"]').fill("30");
    await save("event");
    const events=(await get("calendar/events?from="+tomorrow+"&to="+tomorrow)).events;
    assert.equal(events[0].end_at,tomorrow+"T10:30");
    await button("View day").click();
    await modal.getByText("physics viva",{exact:true}).waitFor();
    await modal.getByText("Maths revision",{exact:true}).waitFor();
    await button("Close My day").click();
    step("task and agenda");
    await ask("add task Buy milk today");await save("task");await button("Done").click();
    await ask("Aaj kya karna hai?");
    const toggle=modal.getByRole("checkbox",{name:"Buy milk"});
    await toggle.waitFor();await fit();
    const completed=page.waitForResponse(r=>r.request().method()==="PATCH"&&r.url().includes("/api/tasks/"));
    await toggle.check();assert((await completed).ok());
    assert((await get("tasks")).tasks.find(t=>t.title==="Buy milk").done);
    await button("Close My day").click();
    step("expense");
    await ask("aaj lunch pe ₹120.50 kharch hue");
    assert.equal(await modal.locator('[name="category"]').inputValue(),"Food");
    assert.equal(await modal.locator('[name="amount"]').inputValue(),"120.5");
    await save("expense");await button("Done").click();
    await ask("is mahine kitna kharch hua?");
    await modal.locator(".dayTotal").waitFor();
    assert.match(await modal.locator(".dayTotal").innerText(),/120\.5/);
    await fit();await button("Close My day").click();
    step("rejected save");
    failSave=true;await ask("/task Never saved");
    await button("Save task").click();await modal.getByText(/Save unconfirmed/).waitFor();
    assert.equal((await get("tasks")).tasks.length,2);
    await button("Cancel").click();failSave=false;
    step("temporary chat");
    await page.evaluate(()=>window.AiraApp.toggleTemporary());
    await ask("/day");await modal.getByText(/Leave temporary chat/).waitFor();
    await button("Close My day").click();
    await page.evaluate(()=>window.AiraApp.toggleTemporary());
    assert.equal(chats.length,0);assert.deepEqual(errors,[]);
    console.log("DAY_UI PASS",width,"real signup, database, local time, ICS, cancel, failure, isolation from chat");
  }catch(err){
    console.error("DAY_FAILURE",stage,"errors",errors,"chat requests",chats.length,"status",await page.locator("#dayTitle").textContent({timeout:400}).catch(()=>null));
    throw err;
  }finally{await page.close()}
}
(async()=>{
  const binary=process.env.AIRA_CHROME?{args:[],executablePath:()=>process.env.AIRA_CHROME}:(await import(require.resolve("@sparticuz/chromium"))).default;
  const browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content"].includes(a)).filter(arg=>arg!=="--single-process")});
  try{for(const width of [1360,390,350])await exercise(browser,width)}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
