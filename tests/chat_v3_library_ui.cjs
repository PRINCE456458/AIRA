// Synthetic browser fixture for B13/B14/B15; no model invocation or production data.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),crypto=require("node:crypto");
const {chromium}=require("playwright-core");
(async()=>{
 const launch={executablePath:process.env.AIRA_CHROME||undefined};
 if(process.env.AIRA_CI_BROWSER){const bin=(await import(require.resolve("@sparticuz/chromium"))).default;launch.executablePath=await bin.executablePath();launch.args=bin.args.filter(x=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(x));}
 const browser=await chromium.launch(launch);
 try{
  for(const width of [1360,390,360]){
   const p=await browser.newPage({viewport:{width,height:850},serviceWorkers:"block"}), errors=[];
   let account={id:1,email:"fixture@example.invalid"},templates=[],feedback=null,enabled=false,calls=[];
   p.on("pageerror",e=>errors.push(e.message));
   await p.route("**/*",async route=>{
    const req=route.request(),u=new URL(req.url()),name=u.pathname;
    if(u.origin!=="http://localhost")return route.abort();
    if(name.startsWith("/static/")&&fs.existsSync("public"+name))return route.fulfill({path:path.resolve("public"+name)});
    if(!name.startsWith("/api/"))return route.fulfill({contentType:"text/html",body:fs.readFileSync("pages/index.html","utf8").replaceAll("__ORIGIN__",u.origin)});
    if(name==="/api/config")return route.fulfill({json:{features:{},modes:[{id:"aira",label:"AIRA"}]}});
    if(name==="/api/me")return route.fulfill({json:account||{email:null}});
    if(name==="/api/chat")throw Error("A draft must not initiate inference");
    if(name.startsWith("/api/v3/"))calls.push([name,req.method()]);
    if(name==="/api/v3/templates"){
      if(req.method()==="POST"){const d=req.postDataJSON();templates=[{...d,id:"template-id",revision:1,variables:["topic","language"]}];return route.fulfill({status:201,json:{template:templates[0]}})}
      return route.fulfill({json:{templates}});
    }
    if(name==="/api/v3/templates/template-id"){
      if(req.method()==="DELETE"){templates=[];return route.fulfill({json:{ok:true}})}
      const d=req.postDataJSON();templates=[{...templates[0],...d,revision:2}];return route.fulfill({json:{template:templates[0]}});
    }
    if(name==="/api/v3/templates/template-id/preview"){
      const d=req.postDataJSON(),unresolved=["topic","language"].filter(x=>!d.values[x]);
      return route.fulfill({json:{draft:templates[0].body.replace(/\{\{(topic|language)\}\}/g,(m,k)=>d.values[k]||m),unresolved,ready:!unresolved.length}});
    }
    if(name==="/api/v3/feedback/resolve"){
      const data=req.postDataJSON();const digest=crypto.createHash("sha256").update(JSON.stringify(["chat-a",1,"assistant","Fixture answer"])).digest("hex");
      assert.equal(data.revision,digest);assert.equal(data.chat_id,"chat-a");
      return route.fulfill({json:{run_id:"r1",model:"verified/model:free",feedback,training:false}});
    }
    if(name==="/api/v3/feedback"){
      if(req.method()==="PUT"){feedback={...req.postDataJSON(),run_id:"r1",model:"verified/model:free"};return route.fulfill({json:{saved:true,model:"verified/model:free",training:false}})}
      return route.fulfill({json:{feedback:feedback?[feedback]:[],more:false,training:false}});
    }
    if(name==="/api/v3/feedback/r1"){feedback=null;return route.fulfill({json:{ok:true}})}
    if(name==="/api/v3/quality/consent"){
      if(req.method()==="PUT"){enabled=req.postDataJSON().enabled;if(req.postDataJSON().clear)feedback=null}
      return route.fulfill({json:{enabled}});
    }
    if(name==="/api/v3/quality"){
      const nullMetric={samples:0,total:null};
      return route.fulfill({json:{recording_enabled:enabled,days:Number(u.searchParams.get("days")||30),options:{model:["verified/model:free"],mode:["aira"],language:["Hindi"]},notes:["Synthetic fixture only"],metrics:{
        attempts:21,failures:{numerator:2,denominator:20,percent:10},cancelled:1,length_limited:0,refused:0,
        ttft_ms:{samples:0,median:null,p95:null},duration_ms:{samples:20,median:400,p95:800},
        input_tokens:nullMetric,output_tokens:nullMetric,estimated_cost_usd:nullMetric,
        feedback:{numerator:0,denominator:0,percent:null},benchmarks:[{source:"fixture",version:"fixture-v1",criteria:"Exact checked answers",sample_size:10,objective:{numerator:8,denominator:10,percent:80},rubric:{samples:0,mean:null}}]
      }}});
    }
    return route.fulfill({json:{items:[],chats:[],projects:[],tasks:[],profile:null,email:account?.email,id:account?.id}});
   });
   await p.goto("http://localhost/chat#/chat");
   await p.waitForFunction(()=>!!window.AiraChatV3Library&&window.AiraApp?.state.user==="fixture@example.invalid");
   await p.evaluate(()=>window.AiraChatV3Library.templates());
   const dialog=p.locator(".v3-library-dialog");await dialog.getByRole("heading",{name:"Prompt templates"}).waitFor();
   await dialog.getByRole("button",{name:"+ New template"}).click();
   await dialog.getByRole("textbox",{name:"Template name"}).fill("Fixture tutor");
   await dialog.getByRole("textbox",{name:"Template text"}).fill("Explain {{topic}} in {{language}}.");
   await dialog.getByRole("button",{name:"Save template"}).click();
   await dialog.getByRole("heading",{name:"Fixture tutor"}).waitFor();
   await dialog.getByRole("searchbox").fill("absent");await dialog.getByText("No matching saved templates.").waitFor();
   await dialog.getByRole("searchbox").fill("fixture");
   await dialog.getByRole("button",{name:"Use",exact:true}).click();
   await dialog.getByRole("textbox",{name:"Variable topic"}).fill("SQLite");
   await dialog.getByRole("button",{name:"Preview",exact:true}).click();
   await dialog.getByText(/Fill unresolved variables: language/).waitFor();
   assert(await dialog.getByRole("button",{name:"Open in Chat"}).isDisabled());
   await dialog.getByRole("textbox",{name:"Variable language"}).fill("ગુજરાતી");
   await dialog.getByRole("button",{name:"Preview",exact:true}).click();
   await dialog.getByText("Ready to review and edit before opening Chat.").waitFor();
   assert.equal(await dialog.getByRole("textbox",{name:"Review template draft"}).inputValue(),"Explain SQLite in ગુજરાતી.");
   await dialog.getByRole("textbox",{name:"Review template draft"}).fill("User reviewed SQLite brief");
   await dialog.getByRole("button",{name:"Open in Chat"}).click();
   assert.equal(await p.locator("#input").inputValue(),"User reviewed SQLite brief");
   assert.equal(await dialog.count(),0);
   await p.evaluate(()=>window.AiraChatV3Library.feedback({chatId:"chat-a",index:1,content:"Fixture answer",rating:1}));
   await dialog.getByText("Verified model: verified/model:free").waitFor();
   await dialog.getByRole("textbox",{name:"Feedback reason"}).fill("Fixture note");
   await dialog.getByRole("button",{name:"Save feedback"}).click();
   await dialog.getByText(/Feedback saved for this exact answer version/).waitFor();
   assert.equal(feedback.rating,1);
   await dialog.getByRole("combobox",{name:"Answer rating"}).selectOption("-1");
   await dialog.getByRole("button",{name:"Save feedback"}).click();await dialog.getByText(/Feedback saved/).waitFor();
   assert.equal(feedback.rating,-1);
   await dialog.getByRole("button",{name:"Close",exact:true}).click();
   assert.equal(await dialog.count(),0);
   await p.evaluate(()=>window.AiraChatV3Library.quality());
   await dialog.getByText("Objective accuracy: 80% (8/10)").waitFor();
   await dialog.getByText("10% (2/20)",{exact:true}).waitFor();
   await dialog.getByText(/Fixture \(not live\)/).waitFor();
   assert.equal(await dialog.count(),1);
   const b=await dialog.boundingBox();assert(b&&b.x>=-1&&b.x+b.width<=width+1);
   await dialog.getByRole("button",{name:"Enable V3 recording"}).click();
   await dialog.getByText("Recording enabled for future regular chats.").waitFor();
   assert.equal(enabled,true);
   p.once("dialog",d=>d.accept());
   await dialog.getByRole("button",{name:"Retract",exact:true}).click();
   await dialog.getByText("No answer feedback saved.").waitFor();
   assert.equal(feedback,null);
   await dialog.getByRole("button",{name:"Stop future recording"}).click();
   await dialog.getByText(/Recording off/).waitFor();
   await dialog.getByRole("button",{name:"Close",exact:true}).click();
   const before=calls.length;
   await p.evaluate(()=>window.AiraApp.toggleTemporary());
   await p.waitForFunction(()=>window.AiraApp.state.temporary);
   await p.evaluate(()=>{window.AiraChatV3Library.templates();window.AiraChatV3Library.quality();window.AiraChatV3Library.feedback({chatId:"chat-a",index:1,content:"Fixture answer",temporary:true});});
   assert.equal(await dialog.count(),0);assert.equal(calls.length,before);
   assert.deepEqual(errors,[]);
   await p.close();console.log("V3_LIBRARY_UI PASS",width);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
