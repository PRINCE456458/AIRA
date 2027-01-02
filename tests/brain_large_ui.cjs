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
  const sign=await ctx.request.post(origin+"/api/signup",{data:{email:"big-text-"+width+"@example.invalid",password:"ExamplePassword123!"},headers:{Origin:origin}});assert(sign.ok(),await sign.text());
  const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  let chats=0;page.on("request",r=>{if(r.method()==="POST"&&r.url()===origin+"/api/chat")chats++});
  await page.goto(origin+"/chat");await page.waitForFunction(()=>window.AiraApp?.state?.user&&window.AiraLargeContext);
  const outcome=await page.evaluate(async width=>{
    const tool=window.AiraLargeContext,marker="FINAL-SEARCH-નમસ્તે",len=width===1360?10000000:150000;
    const prefix="x".repeat(49995)+"BOUNDARY-CROSS";
    const text=prefix+"x".repeat(len-Array.from(prefix+marker).length)+marker;
    const file=new File([text],"big.txt",{type:"text/plain"});
    const index=await tool.readFile(file);
    const last=tool.search(index,marker),cross=tool.search(index,"BOUNDARY-CROSS");
    let over=false,unicodeOk=true,badEncoding=true;
    if(width===1360){
      try{await tool.readText("x".repeat(10000001))}catch{over=true}
      const unicode="x".repeat(49999)+"😀नमस्ते"+"z";
      const indexed=await tool.readFile(new File([unicode],"unicode.txt"));
      unicodeOk=indexed.entries.map(x=>x.text).join("")===unicode&&indexed.total===Array.from(unicode).length;
      badEncoding=false;try{await tool.readFile(new File([new Uint8Array([255,254])],"invalid.txt"))}catch{badEncoding=true}
    }
    return {size:index.total,parts:index.entries.length,final:last.hits[0]?.position,expected:len-Array.from(marker).length+1,cross:cross.matchingChunks,over,unicodeOk,badEncoding};
  },width);
  assert.equal(outcome.size,width===1360?10000000:150000);assert.equal(outcome.final,outcome.expected);assert.equal(outcome.cross,1);if(width===1360){assert(outcome.over);assert(outcome.unicodeOk);assert(outcome.badEncoding);}
  await page.locator("#chatToolsMenu summary").click();
  await page.getByRole("button",{name:"Large text · local reader",exact:true}).click();
  const dlg=page.getByRole("dialog",{name:"Large text · local reader"});
  await dlg.getByRole("textbox",{name:"Paste large text"}).fill("Hindi नमस्ते ગુજરાતી final marker");
  await dlg.getByRole("button",{name:"Read pasted text"}).click();
  await dlg.getByText(/characters indexed locally/).waitFor();
  await dlg.getByRole("searchbox",{name:"Search large text"}).fill("marker");
  await dlg.getByRole("button",{name:"Search all chunks"}).click();
  await dlg.getByText(/1 matching chunk/).waitFor();
  const bounds=await dlg.boundingBox();assert(bounds.x>=0&&bounds.x+bounds.width<=width+1);
  await dlg.getByRole("button",{name:"Review chunk in chat"}).click();
  assert.match(await page.locator("#input").inputValue(),/Hindi नमस्ते ગુજરાતી final marker/);
  assert.equal(chats,0,"reader must not auto-send");
  if(width===1360){
   const marker="FINAL-ONE-LAKH-नमस्ते",long="x".repeat(100000-Array.from(marker).length)+marker;
   const input=page.locator("#input");await input.fill(long+"x");await page.getByText(/Prompt is 100,001 characters/).waitFor();
   await page.locator("#form").evaluate(e=>e.requestSubmit());assert.equal(chats,0);assert.equal(await input.inputValue(),long+"x");
   await input.fill(long);const resp=page.waitForResponse(r=>r.url()===origin+"/api/chat"&&r.request().method()==="POST");
   await page.locator("#form").evaluate(e=>e.requestSubmit());const res=await resp;assert(res.ok(),await res.text());assert.match(await res.text(),/"status":\s*"completed"/);
   await page.getByText("One lakh fixture complete",{exact:true}).waitFor();
   assert.equal(chats,1);
  }
  assert.equal(errors.length,0,errors.join("; "));
  console.log("LARGE BRAIN local reader and verified browser flow passed",width,outcome.size);
  await ctx.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
