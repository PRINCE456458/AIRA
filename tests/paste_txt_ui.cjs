const {chromium}=require("playwright-core"),assert=require("node:assert/strict");
const origin=process.env.SPACE_TEST_ORIGIN;
if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error("isolated server only");
(async()=>{const b=await chromium.launch({executablePath:process.env.AIRA_CHROME,args:["--no-sandbox"]});
try{for(const width of [1360,820,390,360]){
 const c=await b.newContext({viewport:{width,height:850},serviceWorkers:"block"});
 const sign=await c.request.post(origin+"/api/signup",{data:{email:"paste-txt-"+width+"@example.invalid",password:"ExamplePassword123!"},headers:{Origin:origin}});assert(sign.ok(),await sign.text());
 const page=await c.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 let docs=0,chats=0;page.on("request",r=>{if(r.method()==="POST"&&r.url()===origin+"/api/docs")docs++;if(r.method()==="POST"&&r.url()===origin+"/api/chat")chats++});
 await page.goto(origin+"/chat");await page.waitForFunction(()=>window.AiraApp?.state?.user&&window.AiraLargeContext);
 const paste=(text)=>page.locator("#input").evaluate((el,text)=>{const dt=new DataTransfer();dt.setData("text/plain",text);const ev=new ClipboardEvent("paste",{clipboardData:dt,bubbles:true,cancelable:true});el.dispatchEvent(ev);return ev.defaultPrevented},text);
 assert.equal(await paste("small text"),false);
 await page.locator("#input").fill("What is in the pasted document?");
 const sample="a".repeat(22000)+" FINAL-NAMASTE-नमस्ते";
 assert(await paste(sample));assert.equal(await page.locator("#input").inputValue(),"What is in the pasted document?");
 await page.locator("#docAttachLabel").getByText(/pasted-text.txt/).count();
 assert.match(await page.locator("#docAttachLabel").innerText(),/pending Send/);assert.equal(docs,0);
 const upload=page.waitForResponse(r=>r.url()===origin+"/api/docs"&&r.request().method()==="POST");
 await page.locator("#form").evaluate(e=>e.requestSubmit());const u=await upload;assert(u.ok(),await u.text());const data=await u.json();assert.equal(data.doc.chars,Array.from(sample).length);assert.equal(data.truncated,false);
 await page.waitForFunction(()=>!window.AiraApp.state.busy);
 assert.equal(docs,1);await page.evaluate(()=>window.AiraApp.newChat());
 await page.locator("#input").fill("Find the final phrase");
 assert(await paste("x".repeat(150000)+" FINAL-LOCAL-नमस्ते"));
 assert.match(await page.locator("#docAttachLabel").innerText(),/local only/);
 await page.locator("#reviewLargePaste").click();
 const dialog=page.getByRole("dialog",{name:"Large text · local reader"});
 await dialog.getByText(/characters indexed locally/).waitFor();
 await dialog.getByRole("searchbox").fill("FINAL-LOCAL");await dialog.getByRole("button",{name:"Search all chunks"}).click();await dialog.getByRole("button",{name:/View chunk/}).click();
 await dialog.getByRole("button",{name:"Review chunk in chat"}).click();assert.match(await page.locator("#input").inputValue(),/Find the final phrase.*FINAL-LOCAL/s);assert.equal(docs,1);
 await page.evaluate(()=>window.AiraApp.newChat());
 if(width===1360){
   assert(await paste("x".repeat(11000000)+" STREAM-END-TEST"));
   await page.locator("#reviewLargePaste").click();const big=page.getByRole("dialog",{name:"Large TXT · streaming reader"});
   await big.getByRole("searchbox").fill("STREAM-END-TEST");await big.getByRole("button",{name:"Scan / search entire TXT"}).click();
   await big.getByText(/characters scanned/).waitFor();await big.getByRole("button",{name:"Review match in chat"}).click();assert.match(await page.locator("#input").inputValue(),/STREAM-END-TEST/);assert.equal(docs,1);
   const got=await page.evaluate(async()=>{
   const tool=window.AiraLargeContext;const unit=new Blob(["x".repeat(1000000)]),mark=" FINAL-STREAM-नमस्ते",n=100000000;
   const file=new File([...Array(99).fill(unit),"x".repeat(1000000-Array.from(mark).length),mark],"huge.txt");
   const res=await tool.scanLargeFile(file,"FINAL-STREAM");
   return {total:res.total,hit:res.hits[0],max:tool.STREAM_MAX};
 });assert.equal(got.total,100000000);assert.match(got.hit.excerpt,/FINAL-STREAM/);assert.equal(got.max,900000000)}
 assert.equal(errors.length,0,errors.join("; "));console.log("AUTO TXT paste, no pre-send upload, full saved text, local review passed",width);await c.close();
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
