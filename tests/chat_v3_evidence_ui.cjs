// Local synthetic browser fixture; verifies actual downloadable bytes, never external services.
const {chromium}=require("playwright-core"),assert=require("node:assert/strict"),fs=require("node:fs/promises"),path=require("node:path");
(async()=>{
 const launch={executablePath:process.env.AIRA_CHROME||undefined,args:["--no-sandbox"]};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve("@sparticuz/chromium"))).default;launch.executablePath=await binary.executablePath();launch.args=binary.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(a));}
 const browser=await chromium.launch(launch);
 try{
  const page=await browser.newPage({viewport:{width:1360,height:850},acceptDownloads:true,serviceWorkers:"block"}),errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.setContent('<main id="root"><p id="legacy">Original chat remains</p></main><aside id="evidence"></aside><aside id="screenshot"></aside><aside id="calculation"></aside>');
  await page.addScriptTag({path:path.join(__dirname,"../public/static/chat-v3-evidence.js")});
  await page.addStyleTag({path:path.join(__dirname,"../public/static/chat-v3-evidence.css")});
  await page.evaluate(()=>{
    window.who="one";const E=window.AiraChatEvidence;
    window.fixtureCalls=[];
    window.fetch=async(url,opts)=>{
      window.fixtureCalls.push({url,opts});
      const data=url==="/api/docs"?{docs:[{id:"one",name:"sales.csv"},{id:"ignore",name:"manual.pdf"}]}:{documents:[],table:{name:"sales.csv",status:"calculated from selected saved CSV",column:"Price",count:3,sum:"300",mean:"100",skipped:[{record:5,reason:"non-numeric or missing value"}]}};
      return new Response(JSON.stringify(data),{headers:{"Content-Type":"application/json"}});
    };
    E.mountTableCalculator(document.querySelector("#calculation"),{owner:()=>window.who,temporary:()=>false});
    E.mountFileRevisions(document.querySelector("#root"),{owner:()=>window.who});
    E.renderLedger(document.querySelector("#evidence"),{documents:[{label:"D1",name:"new handbook.pdf",stored_chars:500,selected_chars:100,coverage:"partial saved extracted text",original_coverage:"Original page unavailable",passages:[{saved_text_line_start:2,saved_text_line_end:3,text:'14 days <img src=x onerror="window.bad=1">'}]}],
      web:[{label:"1",title:"Fixture release",url:"https://example.invalid/release",reported_date:null,retrieved_at:"2025-02-01",coverage:"search snippet only",passage:"Release 2 supersedes release 1"},{label:"2",title:"Unsafe result",url:"javascript:alert(1)",passage:"Do not click"}],
      table:{name:"sales.csv",status:"calculated from selected saved CSV",column:"Price",count:3,sum:"300",mean:"100",skipped:[{record:5,reason:"non-numeric or missing value"}]}});
    E.screenshotHint(document.querySelector("#screenshot"),false);
  });
  await page.getByText("Original chat remains",{exact:true}).waitFor();
  await page.getByText("Evidence and coverage",{exact:true}).click();
  await page.getByRole("link",{name:"[1] Fixture release"}).waitFor();
  assert.equal(await page.getByRole("link",{name:"[2] Unsafe result"}).count(),0);
  assert.equal(await page.locator("#evidence img").count(),0);assert.equal(await page.evaluate(()=>window.bad),undefined);
  await page.getByText("Skipped 1 record(s)",{exact:true}).waitFor();
  await page.getByText("Image interpretation is unavailable",{exact:false}).waitFor();
  await page.evaluate(()=>window.AiraChatEvidence.screenshotHint(document.querySelector("#screenshot"),true));
  await page.getByText("OCR is not guaranteed",{exact:false}).waitFor();
  await page.getByText("Calculate a selected saved CSV",{exact:true}).click();
  await page.getByRole("button",{name:"Load my saved CSV files",exact:true}).click();
  await page.getByLabel("Saved CSV file",{exact:true}).locator("option").waitFor({state:"attached"});
  assert.equal(await page.getByLabel("Saved CSV file",{exact:true}).locator("option").count(),1);
  await page.getByLabel("Exact numeric column header",{exact:true}).fill("Price");
  await page.getByRole("button",{name:"Calculate selected CSV",exact:true}).click();
  await page.locator("#calculation").getByText("Calculation complete using the selected saved CSV.",{exact:true}).waitFor();
  const requests=await page.evaluate(()=>window.fixtureCalls);
  assert.equal(requests.length,2);assert.equal(requests[1].url,"/api/chat/evidence");
  assert.deepEqual(JSON.parse(requests[1].opts.body).document_ids,["one"]);
  assert.equal(JSON.parse(requests[1].opts.body).table_calc.column,"Price");
  await page.getByText("Local CSV revisions",{exact:true}).click();
  const original=Buffer.from("Product,Price\r\nA,120\r\nB,80\r\nC,100\r\n");
  await page.getByLabel("Choose local CSV",{exact:true}).setInputFiles({name:"sales.csv",mimeType:"text/csv",buffer:original});
  await page.getByRole("button",{name:"Download version 1",exact:true}).waitFor();
  const [d1]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Download version 1",exact:true}).click()]);
  assert.deepEqual(await fs.readFile(await d1.path()),original);
  await page.getByLabel("Data record number (header is 1)",{exact:true}).fill("3");
  await page.getByLabel("Column to revise",{exact:true}).selectOption("2");
  await page.getByLabel("Replacement cell value",{exact:true}).fill("85");
  await page.getByRole("button",{name:"Create CSV revision",exact:true}).click();
  await page.getByText("Record 3 · Price: 80 → 85",{exact:true}).waitFor();
  const [d2]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Download version 2",exact:true}).click()]);
  const revised=(await fs.readFile(await d2.path())).toString("utf8");
  const rows=await page.evaluate(t=>window.AiraChatEvidence.parseCsv(t),revised);
  assert.deepEqual(rows,[["Product","Price"],["A","120"],["B","85"],["C","100"]]);
  const [old]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Download version 1",exact:true}).click()]);
  assert.deepEqual(await fs.readFile(await old.path()),original);
  await page.getByLabel("Replacement cell value",{exact:true}).fill("=HYPERLINK(\"https://example.invalid\")");
  await page.getByRole("button",{name:"Create CSV revision",exact:true}).click();
  await page.getByText("Choose a valid data record, column and safe replacement value.",{exact:true}).waitFor();
  assert.equal(await page.getByRole("button",{name:"Download version 3",exact:true}).count(),0);
  await page.setViewportSize({width:360,height:800});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.evaluate(()=>{window.who="two";document.dispatchEvent(new Event("aira:update"));});
  assert.equal(await page.getByRole("button",{name:"Download version 1",exact:true}).count(),0);
  assert.deepEqual(errors,[]);
  console.log("PASS V3 evidence ledger sanitization, snippet dates/limits, screenshot capability hints, exact original CSV download, one-cell revised CSV bytes, unsafe value no fake download, owner switch clears memory, mobile fit.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
