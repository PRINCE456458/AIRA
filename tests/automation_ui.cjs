const {chromium}=require("playwright-core"),assert=require("node:assert/strict");
const origin=process.env.SPACE_TEST_ORIGIN;
if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error("Use isolated workspace server");
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:["--no-sandbox"]};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve("@sparticuz/chromium"))).default;launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(a))}}
 const browser=await chromium.launch(launch);
 try{
  for(const width of [1360,390,360]){
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block"});
   const s=await ctx.request.post(origin+"/api/signup",{data:{email:"automation-"+width+"-"+Date.now()+"@example.invalid",password:"ExamplePassword123!"},headers:{Origin:origin}});assert(s.ok(),await s.text());
   await ctx.addInitScript(()=>{
     class Recognition {start(){window.__activeRecognition=this}abort(){if(window.__activeRecognition===this)window.__activeRecognition=null}}
     Object.defineProperty(window,"SpeechRecognition",{value:Recognition,configurable:true});
     const spoken=[];
     Object.defineProperty(window,"speechSynthesis",{value:{getVoices:()=>[],speak(u){spoken.push(u.text);u.onstart?.();setTimeout(()=>u.onend?.(),5)},cancel(){},resume(){},speaking:false},configurable:true});
     Object.defineProperty(window,"SpeechSynthesisUtterance",{value:class {constructor(text){this.text=text}},configurable:true});
     window.__spoken=spoken;
   });
   const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
   await page.goto(origin+"/chat#/dot");
   await page.waitForFunction(()=>window.AiraApp?.state?.user&&window.AiraAutomation);
   const input=page.getByRole("textbox",{name:"Message DOT",exact:true});
   await input.waitFor({timeout:15000});
   await input.fill("Create a task: Read engineering maths");
   await page.getByRole("button",{name:"Send",exact:true}).filter({visible:true}).click();
   const dlg=page.getByRole("dialog",{name:"AIRA Automation"});await dlg.waitFor();
   await dlg.getByRole("button",{name:"Approve and execute this step"}).waitFor();
   assert.equal((await (await ctx.request.get(origin+"/api/tasks")).json()).tasks.length,0);
   await dlg.getByRole("button",{name:"Approve and execute this step"}).click();
   await dlg.getByText("completed · 1 of 1 steps verified").waitFor();
   assert.equal((await (await ctx.request.get(origin+"/api/tasks")).json()).tasks[0].title,"Read engineering maths");
   await dlg.getByRole("button",{name:"Connections",exact:true}).click();await dlg.getByText("Gmail drafts",{exact:true}).waitFor();
   assert.equal(await dlg.getByRole("button",{name:"Connect Google account"}).count(),0);
   assert(await dlg.evaluate(el=>el.getBoundingClientRect().width<=window.innerWidth));
   assert(await dlg.getByRole("button",{name:"Close",exact:true}).isVisible());
   assert(!/jarvis/i.test(await dlg.innerText()));
   if(process.env.AIRA_AUTOMATION_SCREENSHOTS && [1360,390].includes(width))await dlg.screenshot({path:process.env.AIRA_AUTOMATION_SCREENSHOTS+"-connections-"+width+".png",animations:"disabled"});
   await dlg.getByRole("button",{name:"Build workflow"}).click();
   await dlg.getByRole("textbox",{name:"What should AIRA do?"}).fill("Save a learning note");
   if(process.env.AIRA_AUTOMATION_SCREENSHOTS && [1360,390].includes(width))await dlg.screenshot({path:process.env.AIRA_AUTOMATION_SCREENSHOTS+"-build-"+width+".png",animations:"disabled"});
   await dlg.getByRole("button",{name:"+ Add action"}).click();
   await dlg.getByRole("combobox",{name:"Action 1"}).selectOption("aira.note_create");
   await dlg.getByRole("textbox",{name:"title step 1"}).fill("Learning note");
   await dlg.getByRole("textbox",{name:"content step 1"}).fill("Private plan");
   await dlg.getByRole("button",{name:"Review workflow"}).click();
   await dlg.getByRole("button",{name:"Approve and execute this step"}).click();
   await dlg.getByText("completed · 1 of 1 steps verified").waitFor();
   await dlg.getByRole("button",{name:"Close",exact:true}).click();
   await page.getByRole("button",{name:"Call DOT",exact:true}).click();
   await page.waitForFunction(()=>!!window.__activeRecognition);
   await page.evaluate(()=>{const result=[{transcript:"Create a task: Voice fixture"}];result.isFinal=true;window.__activeRecognition.onresult({results:[result]})});
   await dlg.getByRole("button",{name:"Approve and execute this step"}).waitFor();
   await dlg.getByRole("button",{name:"Approve and execute this step"}).click();
   await dlg.getByText("completed · 1 of 1 steps verified").waitFor();
   await page.waitForFunction(()=>window.__spoken.some(t=>t.includes("Saved in AIRA Tasks")));
   await dlg.getByRole("button",{name:"Close",exact:true}).click();
   await page.getByRole("button",{name:"End call",exact:true}).click();
   await page.goto(origin+"/chat#/chat");
   await page.waitForFunction(()=>window.AiraApp?.state?.user);
   await page.locator("#input").fill("Automation: List my tasks");
   await page.locator("#send").click();
   await dlg.getByRole("button",{name:"Approve and execute this step"}).waitFor();
   await dlg.getByRole("button",{name:"Approve and execute this step"}).click();
   await dlg.getByText("completed · 1 of 1 steps verified").waitFor();
   await dlg.getByRole("button",{name:"Close",exact:true}).click();
   await page.goto(origin+"/agents#/agents");
   await page.getByRole("button",{name:"Automation & apps"}).click();
   await page.getByRole("dialog",{name:"AIRA Automation"}).getByRole("button",{name:"Activity",exact:true}).click();
   await page.getByRole("dialog").getByText("Create a task: Read engineering maths",{exact:true}).waitFor();
   assert.deepEqual(errors,[]);
   console.log("AUTOMATION UI PASS",width,"DOT typed and synthetic speech input/output, Chat command, approval, real Tasks/Library, disconnected state, Agents activity");
   await ctx.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
