// Fresh local accounts and real SQLite extraction/storage; intercept only model inference.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const origin=process.env.SPACE_TEST_ORIGIN;
if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error("Use isolated local workspace server");
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:["--no-sandbox"]};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve("@sparticuz/chromium"))).default;launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(a))};}
 const browser=await chromium.launch(launch),errors=[];
 try{
  const context=await browser.newContext({viewport:{width:1360,height:900},serviceWorkers:"block"});
  const other=await browser.newContext({viewport:{width:375,height:820},serviceWorkers:"block"});
  const suffix=Date.now();
  for(const [c,who] of [[context,"one"],[other,"two"]]){
    const r=await c.request.post(origin+"/api/signup",{data:{email:who+"-"+suffix+"@example.invalid",password:"ExamplePassword123!"},headers:{Origin:origin}});assert(r.ok(),await r.text());
  }
  const privateDoc=await other.request.post(origin+"/api/docs",{multipart:{file:{name:"other-private.txt",mimeType:"text/plain",buffer:Buffer.from("other account confidential")}},headers:{Origin:origin}});assert(privateDoc.ok(),await privateDoc.text());
  const otherId=(await privateDoc.json()).doc.id;
  assert.equal((await context.request.get(origin+"/api/docs/"+otherId)).status(),404);
  let calls=0;
  const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/api/docs/*/ask",async route=>{calls++;assert.equal(route.request().postDataJSON().action,"summary");await route.fulfill({json:{text:"Synthetic summary uses evidence",partial:true}})});
  await page.goto(origin+"/files");
  const panel=page.locator(".fi-workspace");
  await panel.getByRole("heading",{name:"Files workspace",exact:true}).waitFor();
  await page.getByRole("heading",{name:"PDF & DOCX Creator",exact:true}).first().waitFor();
  const upload=async(name,body)=>{
    await panel.locator('input[type="file"]').setInputFiles({name,mimeType:name.endsWith(".csv")?"text/csv":"text/plain",buffer:Buffer.from(body)});
    await panel.getByRole("button",{name:"Upload and read",exact:true}).click();
    await panel.getByText(name,{exact:true}).first().waitFor();
    await panel.getByText("Uploaded and read. The extracted text is saved to your account.",{exact:true}).waitFor();
  };
  await upload("laptop-manual.txt","Model A12 RAM DDR4-2666 <script>unsafe markup</script>.");
  await panel.getByText("Model A12 RAM DDR4-2666 <script>unsafe markup</script>.",{exact:true}).waitFor();
  assert.equal(await panel.getByText("other-private.txt",{exact:true}).count(),0);
  const row=panel.locator(".fi-item").filter({hasText:"laptop-manual.txt"});
  await row.getByPlaceholder("Folder label").fill("Electronics");
  await row.getByPlaceholder("Tags (optional)").fill("laptop");
  await row.getByRole("button",{name:"Save labels",exact:true}).click();
  await panel.getByRole("searchbox",{name:"Search files, folders or tags"}).fill("Electronics");
  await panel.getByText("laptop-manual.txt",{exact:true}).first().waitFor();
  await panel.getByRole("searchbox",{name:"Search files, folders or tags"}).fill("");
  await upload("price-list.csv","Model,Price\nA12,3000\nB14,4000");
  await panel.getByPlaceholder("Search extracted previews").fill("DDR4-2666");
  await panel.getByRole("button",{name:"Search inside previews",exact:true}).click();
  await panel.getByText("Search covers the first 1,500 extracted characters per file, not the complete document.",{exact:true}).waitFor();
  assert(await panel.locator(".fi-list").filter({hasText:"DDR4-2666"}).count()>0);
  await panel.locator(".fi-preview").getByText("Model,Price\nA12,3000\nB14,4000",{exact:true}).waitFor();
  await panel.getByRole("button",{name:"Summarize selected file",exact:true}).click();
  await panel.getByText("Synthetic summary uses evidence",{exact:true}).waitFor();assert.equal(calls,1);
  await panel.getByRole("checkbox",{name:"Select laptop-manual.txt"}).check();
  await panel.getByRole("button",{name:"Prepare file comparison in chat",exact:true}).click();
  const draft=panel.getByRole("textbox",{name:"Review document chat draft"});
  const draftText=await draft.inputValue();assert(draftText.includes("DDR4-2666")&&draftText.includes("A12,3000")&&draftText.includes("Do not invent"));
  await panel.getByRole("button",{name:"Open reviewed draft in AIRA chat",exact:true}).click();
  assert((await page.locator("#input").inputValue()).includes("DDR4-2666"));assert.equal(calls,1);
  await page.goto(origin+"/files");await panel.getByText("laptop-manual.txt",{exact:true}).first().waitFor();
  assert.equal(await panel.locator(".fi-item").filter({hasText:"laptop-manual.txt"}).getByPlaceholder("Folder label").inputValue(),"Electronics");
  const future=new Date(Date.now()+86400000);const local=new Date(future-future.getTimezoneOffset()*60000).toISOString().slice(0,16);
  await panel.getByPlaceholder("e.g. Laptop warranty expires").fill("Laptop warranty reminder");
  await panel.locator('input[type="datetime-local"]').fill(local);
  await panel.getByRole("button",{name:"Save warranty reminder",exact:true}).click();
  await panel.getByText("Warranty reminder saved in Tasks.",{exact:true}).waitFor();
  const mine=await context.request.get(origin+"/api/tasks");assert((await mine.json()).tasks.some(t=>t.title==="Laptop warranty reminder"));
  assert(!(await (await other.request.get(origin+"/api/tasks")).json()).tasks.some(t=>t.title==="Laptop warranty reminder"));
  const op=await other.newPage();await op.goto(origin+"/files");
  await op.locator(".fi-item").getByText("other-private.txt",{exact:true}).waitFor();
  assert.equal(await op.getByText("laptop-manual.txt",{exact:true}).count(),0);
  assert(await op.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.setViewportSize({width:375,height:820});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.equal(errors.length,0,errors.join("\n"));
  console.log("PASS Files workspace; actual TXT/CSV extraction, account isolation, labels/search, selected-preview comparison and chat review, mocked model summary, actual warranty reminder, legacy creator, mobile fit.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
