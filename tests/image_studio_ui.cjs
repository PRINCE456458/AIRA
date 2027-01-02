// Browser fixture only: no vendor calls, real user files, or paid requests.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:['--no-sandbox']};
 if(process.env.AIRA_CI_BROWSER){
   const binary=(await import(require.resolve('@sparticuz/chromium'))).default;
   launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!['--disable-web-security','--allow-running-insecure-content','--single-process'].includes(a))};
 }
 const browser=await chromium.launch(launch);
 const id="0123456789abcdef";
 // Valid 1x1 PNG.
 const source=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgaPgPAAIDAYAkYfWXAAAAAElFTkSuQmCC","base64");
 try{
  for(const width of [1360,390,360]){
   const page=await browser.newPage({viewport:{width,height:850},serviceWorkers:'block',acceptDownloads:true});
   let enabled=true,generated=false,promptSent="",posts=0,notes=[];
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{
    const request=route.request(),u=new URL(request.url()),p=u.pathname;
    if(u.origin!=="http://localhost")return route.abort();
    if(p==="/static/image-studio.css")return route.fulfill({path:path.resolve("public/static/image-studio.css")});
    if(p.startsWith("/static/")&&fs.existsSync("public"+p)&&fs.statSync("public"+p).isFile())return route.fulfill({path:path.resolve("public"+p)});
    if(!p.startsWith("/api/")){
      let html=fs.readFileSync("pages/index.html","utf8").replaceAll("__ORIGIN__",u.origin);
      if(!html.includes("/static/image-studio.css"))html=html.replace("</head>",'<link rel="stylesheet" href="/static/image-studio.css"></head>');
      return route.fulfill({contentType:"text/html",body:html});
    }
    if(p==="/api/config")return route.fulfill({json:{features:{imageGen:enabled},modes:[{id:"aira",label:"AIRA"}]}});
    if(p==="/api/me")return route.fulfill({json:{email:"fixture@example.invalid",id:1}});
    if(p==="/api/image"){
      assert(enabled,"Disconnected provider should not receive calls");assert.equal(request.method(),"POST");
      posts++;const data=request.postDataJSON();assert.deepEqual(Object.keys(data),["prompt"]);promptSent=data.prompt;generated=true;
      return route.fulfill({json:{id,prompt:promptSent}});
    }
    if(p==="/api/items"){
      if(request.method()==="POST"){notes.push(request.postDataJSON());return route.fulfill({status:201,json:{id:"fedcba9876543210"}})}
      return route.fulfill({json:{items:generated?[{id,kind:"image",title:"Fixture creation",created:1798646400}]:[]}});
    }
    if(p==="/api/items/"+id+"/image")return route.fulfill({contentType:"image/png",body:source});
    if(p==="/api/items/"+id)return route.fulfill({json:{item:{id,kind:"image",title:"Fixture creation",meta:{prompt:promptSent}}}});
    return route.fulfill({json:{items:[],chats:[],projects:[],tasks:[],email:"fixture@example.invalid",id:1}});
   });
   await page.goto("http://localhost/chat#/image",{waitUntil:"domcontentloaded"});
   const studio=page.locator(".aira-image-studio").filter({has:page.getByRole("heading",{name:"Images",exact:true})});
   await studio.waitFor();const mode=key=>studio.locator('.studio-mode[data-mode="'+key+'"]');
   const go=studio.getByRole("button",{name:"Generate picture",exact:true});
   assert(await go.isEnabled());
   assert((await studio.getByRole("combobox",{name:"Image style"}).locator("option").count())>=41);
   for(const disconnected of ["photo","reference","restore","motion"]){
     await mode(disconnected).click();
     assert(await go.isDisabled());
     await studio.getByText("This operation is not connected.",{exact:false}).waitFor();
     assert.equal(posts,0);
   }
   await mode("text").click();
   assert(await go.isEnabled());
   await studio.getByRole("button",{name:"Templates",exact:true}).click();
   await studio.getByRole("button",{name:"Poster Use prompt"}).click();
   assert((await studio.getByRole("textbox",{name:"Image prompt"}).inputValue()).includes("poster"));
   await studio.getByRole("combobox",{name:"Image style"}).selectOption("Pixel art");
   await studio.getByText("Brand & reusable style",{exact:true}).click();
   await studio.getByRole("textbox",{name:"Brand style brief"}).fill("Sky-blue tones");
   await studio.getByRole("button",{name:"Save brand brief to Library"}).click();
   await studio.getByText("Brand brief saved as a private Library note.").waitFor();
   assert.equal(notes.length,1);assert.equal(notes[0].kind,"note");assert.equal(notes[0].body,"Sky-blue tones");
   await studio.getByText("Composition, text & constraints",{exact:true}).click();
   await studio.getByRole("textbox",{name:"Composition brief"}).fill("Centered bold title");
   await studio.getByRole("textbox",{name:"Exact image text"}).fill("AIRA Study");
   await studio.getByRole("textbox",{name:"Image constraints"}).fill("No extra logos");
   await studio.getByText("Review exact generation prompt",{exact:true}).click();
   const preview=studio.getByTestId("image-prompt-preview");
   assert((await preview.textContent()).includes('Exact visible text: "AIRA Study"; no extra text'));
   assert.equal(posts,0,"prompt preview must not call provider");
   const input=studio.getByRole("textbox",{name:"Image prompt"}),originalPrompt=await input.inputValue();
   await input.fill("x".repeat(490));assert(await go.isDisabled(),"limit includes structured prompt fields");
   await mode("photo").click();await mode("text").click();assert(await go.isDisabled(),"mode toggle must not bypass whole prompt limit");
   await input.fill(originalPrompt);const expected=await preview.textContent();
   await go.click();
   await studio.getByText("Saved to your picture history.").waitFor();
   assert.equal(promptSent,expected,"submitted prompt must match exact reviewed preview");
   await studio.getByText("Review this image",{exact:true}).click();
   await studio.getByText("1 × 1 pixels · browser decoded",{exact:true}).waitFor();
   for(const label of ["Matches the requested subject and composition","Requested lettering is correct and legible (or not needed)","Style and constraints match; no unwanted details"]){
     await studio.getByRole("checkbox",{name:label,exact:true}).check();
   }
   await studio.getByText("3 / 3 manually checked · accepted by you · not evaluated by AI",{exact:true}).waitFor();
   assert.equal(posts,1,"human review must not call generation");
   assert.equal(posts,1);assert(promptSent.includes("Pixel art"));assert(promptSent.includes("Brand style: Sky-blue tones"));
   await studio.getByRole("button",{name:"Reuse prompt",exact:true}).click();
   assert.equal(await studio.getByRole("textbox",{name:"Image prompt"}).inputValue(),promptSent);
   assert.equal(await studio.getByRole("textbox",{name:"Composition brief"}).inputValue(),"");
   assert.equal(await studio.getByRole("textbox",{name:"Exact image text"}).inputValue(),"");
   assert.equal(await studio.getByRole("textbox",{name:"Image constraints"}).inputValue(),"");
   await studio.getByRole("button",{name:"My images",exact:true}).click();
   await studio.getByText("Fixture creation",{exact:true}).waitFor();
   await studio.getByText("Fixture creation",{exact:true}).click();
   await studio.getByRole("button",{name:"Export JPG",exact:true}).waitFor();
   await studio.getByText("Review this image",{exact:true}).click();
   await studio.getByText("0 / 3 manually checked · not evaluated by AI",{exact:true}).waitFor();
   assert(await studio.locator(".studio-result-actions").count());
   for(const [label,signature] of [["Download picture", "89504e470d0a1a0a"],["Export JPG", "ffd8ff"]]){
     const downloading=page.waitForEvent("download",{timeout:10000});
     await studio.getByRole("button",{name:label,exact:true}).click();
     const download=await downloading;
     const contents=fs.readFileSync(await download.path());
     assert(contents.toString("hex").startsWith(signature),label+" must produce its actual format");
   }
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), "Horizontal overflow at "+width);
   enabled=false;
   await page.reload({waitUntil:"domcontentloaded"});
   await page.getByRole("button",{name:"Generate picture",exact:true}).waitFor();
   assert(await page.getByRole("button",{name:"Generate picture",exact:true}).isDisabled());
   assert.equal(posts,1);
   assert.deepEqual(errors,[]);
   console.log("Image Studio fixture passed "+width+": text prompt + brand, 40+ styles, exact structured prompt, manual image acceptance, history, unsupported modes blocked, no provider call while disabled.");
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
