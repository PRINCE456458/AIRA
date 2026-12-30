const {chromium} = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const origin = process.env.DAY_ORIGIN;
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin));

async function test(browser, width) {
  const p = await browser.newPage({viewport:{width,height:810},serviceWorkers:"block"});
  p.setDefaultTimeout(7000);
  const errors=[];
  let submissions=0;
  p.on("pageerror", e=>errors.push(e.message));
  p.on("dialog", d=>d.accept());
  p.on("request", r=>{if(r.url()===origin+"/api/study/quiz")submissions++;});
  await p.route("**/*",r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  async function post(path,data){
    const r=await p.request.post(origin+path,{headers:{Origin:origin},data});
    assert(r.ok(), path+" "+r.status());
    return r.json();
  }
  await post("/api/signup",{email:"exam-"+width+"@example.org",password:"Example-Local-13572!"});
  const path="/api/study/topics";
  const progress=async()=> (await p.request.get(origin+path)).json();
  for(const topic of ["Loop","Array","Limit"]) {
    await post(path,{subject:topic==="Limit"?"Maths":"C",topic,question:"Key for "+topic+"?",answer:"4",
      hint:"<b>safe</b>",notes:"One short explanation"});
  }
  await p.goto(origin+"/planner",{waitUntil:"domcontentloaded"});
  const root=p.locator("#personalStudy"), desk=root.locator(".study-setup"), round=root.locator(".study-round");
  const click=txt=>root.getByRole("button",{name:txt,exact:true}).click();
  const fits=async loc=>assert(await loc.evaluate(n=>n.scrollWidth<=n.clientWidth+1 && n.getBoundingClientRect().right<=innerWidth+1));
  await desk.getByText(/Subject progress/).click();
  assert.equal(await desk.locator(".study-stat").count(),2);
  // The old detail theme painted pale lavender headings on a cream card.
  for (const theme of ["dark","light"]) {
    const matches = await desk.evaluate((n, theme)=>{
      const root=document.documentElement;
      const previous=root.getAttribute("data-theme");
      root.setAttribute("data-theme",theme);
      const swatch=document.createElement("span");
      swatch.style.setProperty("color","var(--ink)","important");
      n.append(swatch);
      const expected=getComputedStyle(swatch).color;
      const actual=getComputedStyle(n.querySelector("summary")).color;
      swatch.remove();
      if (previous===null) root.removeAttribute("data-theme"); else root.setAttribute("data-theme",previous);
      return expected===actual;
    },theme);
    assert(matches,theme+" quiz headers should use the workspace foreground");
  }
  await desk.getByLabel("Practice mode").selectOption("weak");
  assert(await desk.getByRole("button",{name:"Start quiz"}).isDisabled());
  await desk.getByLabel("Practice mode").selectOption("new");
  await desk.getByLabel("Quiz subject").selectOption("C");
  await fits(desk);
  const dl=p.waitForEvent("download");await click("Download practice paper");
  const html=await fs.readFile(await (await dl).path(),"utf8");
  assert(!html.includes("<script")&&!html.includes("Maths")&&html.includes("&lt;b&gt;safe&lt;/b&gt;"));
  const offline=await browser.newPage();
  await offline.context().setOffline(true);
  await offline.setContent(html);
  assert.equal(await offline.locator("main article").count(),2);
  assert.equal(await offline.locator("details[open]").count(),0);
  await offline.locator("summary").click();
  assert.equal(await offline.locator("details article").count(),2);
  await offline.close();

  await click("Start quiz");
  const answer=round.locator("textarea");
  await answer.fill("3");await click("Flag");await click("Next");await click("Check & save");
  await round.getByText(/Answer question 2/).waitFor();
  await answer.fill("4");
  assert.equal(await round.getByText(/Answer question 2/).count(),0);
  await click("Back");assert.equal(await answer.inputValue(),"3");
  await fits(round);
  await click("Check & save");
  await round.getByText("1/2 correct",{exact:true}).waitFor();
  assert.equal((await progress()).attempts,2);
  await click("Retry missed (1)");await answer.fill("4");await click("Check & save");
  await round.getByText("1/1 correct",{exact:true}).waitFor();
  await click("Back to syllabus");
  await root.getByText(/2\/3 correct/).waitFor();
  assert.equal(submissions,2);
  await desk.getByLabel("Practice mode").selectOption("weak");
  await click("Start quiz");await answer.fill("4");
  await p.context().setOffline(true);
  await click("Check & save");await round.getByText(/Offline. Keep/).waitFor();
  assert.equal(await answer.inputValue(),"4");
  await click("Check on device");
  await round.getByText(/Device practice only/).waitFor();
  await p.context().setOffline(false);
  assert.equal(submissions,2);
  assert.equal((await progress()).attempts,3);
  await click("Back to syllabus");
  await desk.getByLabel("Quiz subject").selectOption("Maths");
  await click("Start quiz");await answer.fill("4");
  const selected=(await progress()).topics.find(t=>t.subject==="Maths");
  const edit=await p.request.patch(origin+path+"/"+selected.id,{headers:{Origin:origin},data:{revision:selected.revision,done:true}});
  assert(edit.ok());
  await click("Check & save");await round.getByText(/topic changed/).waitFor();
  assert.equal(await answer.inputValue(),"4");
  assert.equal((await progress()).attempts,3);
  assert.deepEqual(errors,[]);
  console.log("QUIZ PASS",width,"filters, printable offline paper, flags, retest, network loss, stale score");
  await p.close();
}
(async()=>{
  const launch = {executablePath:process.env.AIRA_CHROME || undefined};
  if (process.env.AIRA_CI_BROWSER) {
    const binary = (await import(require.resolve("@sparticuz/chromium"))).default;
    launch.executablePath = await binary.executablePath();
    launch.args = binary.args.filter(a => !["--disable-web-security", "--allow-running-insecure-content", "--single-process"].includes(a));
  }
  const browser=await chromium.launch(launch);
  try {for(const width of process.env.AIRA_CI_BROWSER ? [390] : [350,390,1360])await test(browser,width);}
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
