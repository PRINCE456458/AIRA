// Browser fixture: synthetic accounts and preferences. No external calls.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined};
 if(process.env.AIRA_CI_BROWSER){const bin=(await import(require.resolve("@sparticuz/chromium"))).default;launch.executablePath=await bin.executablePath();launch.args=bin.args.filter(x=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(x));}
 const browser=await chromium.launch(launch);
 try{
  for(const width of [1360,390,360]){
   const p=await browser.newPage({viewport:{width,height:850},serviceWorkers:"block",acceptDownloads:true});
   let account={id:1,email:"shop-one@example.invalid"}, writes=[],errors=[];
   p.on("pageerror",err=>errors.push(err.message));
   await p.route("**/*",async route=>{
     const u=new URL(route.request().url()),req=route.request(),name=u.pathname;
     if(u.origin!=="http://localhost")return route.abort();
     if(name.startsWith("/static/")&&fs.existsSync("public"+name))return route.fulfill({path:path.resolve("public"+name)});
     if(!name.startsWith("/api/"))return route.fulfill({contentType:"text/html",body:fs.readFileSync("pages/index.html","utf8").replaceAll("__ORIGIN__",u.origin)});
     if(name==="/api/config")return route.fulfill({json:{features:{},modes:[{id:"aira",label:"AIRA"}]}});
     if(name==="/api/me")return route.fulfill({json:account||{email:null}});
     if(name==="/api/more/profile"&&req.method()==="GET")return route.fulfill({json:{value:{nickname:"Existing nickname",style:"Concise"}}});
     if(req.method()!=="GET")writes.push([req.method(),name,req.postDataJSON()]);
     if(name==="/api/chat"||name==="/api/workflow")throw Error("No AI invocation expected");
     return route.fulfill({json:{items:[],chats:[],projects:[],tasks:[],profile:null,email:account?.email,id:account?.id}});
   });
   const open=()=>p.goto("http://localhost/chat#/personalization");
   async function switchAccount(next){account=next;await p.reload();await p.waitForFunction(email=>window.AiraApp?.state.user===email, next?.email||null);}
   await open();
   const panel=p.locator(".shopping-profile"), consent=panel.getByRole("checkbox",{name:"Opt in to device-only shopping preferences"});
   try{await consent.waitFor();}catch(e){console.error("diagnostic",errors,await p.evaluate(()=>({state:!!window.AiraApp?.state.user,mount:!!window.AiraShoppingProfile,panel:document.querySelector(".shopping-profile")?.textContent,view:document.querySelector("#view-personalization")?.textContent.slice(0,500)})));throw e;}
   assert.equal(await p.getByPlaceholder("Nickname",{exact:true}).inputValue(),"Existing nickname");
   assert.equal(await consent.isChecked(),false);
   assert.equal(await panel.getByRole("textbox",{name:"Favorite brands"}).isDisabled(),true);
   assert.equal(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith("aira.shopping-profile")).length),0);
   await consent.check();
   const brand=panel.getByRole("textbox",{name:"Favorite brands"}), budgetMin=panel.getByRole("spinbutton",{name:"Minimum budget (optional)"}),budgetMax=panel.getByRole("spinbutton",{name:"Maximum budget (optional)"});
   await budgetMin.fill("5000");await budgetMax.fill("1000");
   await panel.getByRole("button",{name:"Save device preferences"}).click();
   await panel.getByText(/Check budget values/).waitFor();
   await budgetMax.fill("15000");
   await brand.fill("Synthetic Favorite Brand");
   await panel.getByRole("textbox",{name:"Owned devices (optional, manual entry)"}).fill("Synthetic tablet");
   await panel.getByRole("textbox",{name:"City or region (optional)"}).fill("Example city");
   await panel.getByRole("button",{name:"Save device preferences"}).click();
   await panel.getByText("Saved for this account on this device only.").waitFor();
   assert.equal(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith("aira.shopping-profile")).length),1);
   await open();await consent.waitFor();
   assert.equal(await consent.isChecked(),true);
   assert.equal(await brand.inputValue(),"Synthetic Favorite Brand");
   const rect=await panel.boundingBox();assert(rect&&rect.x>=-1&&rect.x+rect.width<=width+1);
   await panel.getByRole("button",{name:"Review Chat brief"}).click();
   const dialog=panel.getByRole("dialog");await dialog.waitFor();
   assert.match(await dialog.getByRole("textbox").inputValue(),/Synthetic Favorite Brand/);
   await dialog.getByRole("textbox").fill("My reviewed shopping question");
   await dialog.getByRole("button",{name:"Open in Chat"}).click();
   await p.waitForURL("**/chat#*/chat");
   assert.equal(await p.locator("#input").inputValue(),"My reviewed shopping question");
   assert.equal(writes.length,0);
   await open();await consent.waitFor();
   const downloadPromise=p.waitForEvent("download");
   await panel.getByRole("button",{name:"Export preferences"}).click();
   const download=await downloadPromise;assert.equal(download.suggestedFilename(),"aira-shopping-preferences.json");
   await switchAccount({id:2,email:"shop-two@example.invalid"});await consent.waitFor();
   assert.equal(await consent.isChecked(),false);assert.equal(await brand.inputValue(),"");
   await consent.check();await brand.fill("Account Two Brand");
   await panel.getByRole("button",{name:"Save device preferences"}).click();
   await panel.getByText("Saved for this account on this device only.").waitFor();
   await switchAccount({id:1,email:"shop-one@example.invalid"});await consent.waitFor();
   assert.equal(await brand.inputValue(),"Synthetic Favorite Brand");
   p.once("dialog",d=>d.accept());await panel.getByRole("button",{name:"Reset device profile"}).click();
   await panel.getByText("Device-only shopping preferences cleared.").waitFor();
   assert.equal(await consent.isChecked(),false);assert.equal(await brand.inputValue(),"");
   await switchAccount({id:2,email:"shop-two@example.invalid"});await consent.waitFor();
   assert.equal(await brand.inputValue(),"Account Two Brand");
   await switchAccount(null);await p.getByText("Sign in to use Personalization",{exact:true}).waitFor();
   assert.equal(await panel.count(),0);
   assert.equal(writes.length,0);assert.deepEqual(errors,[]);
   await p.close();console.log("SHOPPING_PROFILE PASS",width);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
