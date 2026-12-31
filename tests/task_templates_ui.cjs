// Browser fixture only: no live provider calls, no actual task data.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined};
 if(process.env.AIRA_CI_BROWSER){const bin=(await import(require.resolve("@sparticuz/chromium"))).default;launch.executablePath=await bin.executablePath();launch.args=bin.args.filter(x=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(x));}
 const browser=await chromium.launch(launch);
 try{
  for(const width of [1360,390,360]){
   const p=await browser.newPage({viewport:{width,height:850},serviceWorkers:"block"});
   let records=[{id:"t1",kind:"task",title:"My original task",due:"",priority:1,done:false}];
   const writes=[],errors=[];
   let auth=true;p.on("pageerror",err=>errors.push(err.message));
   await p.route("**/*",async route=>{
     const u=new URL(route.request().url()),req=route.request(),name=u.pathname;
     if(u.origin!=="http://localhost")return route.abort();
     if(name.startsWith("/static/")&&fs.existsSync("public"+name))return route.fulfill({path:path.resolve("public"+name)});
     if(!name.startsWith("/api/"))return route.fulfill({contentType:"text/html",body:fs.readFileSync("pages/index.html","utf8").replaceAll("__ORIGIN__",u.origin)});
     if(name==="/api/config")return route.fulfill({json:{features:{},modes:[{id:"aira",label:"AIRA"}]}});
     if(name==="/api/me")return route.fulfill({json:auth?{id:1,email:"tasks@example.invalid"}:{email:null}});
     if(name==="/api/tasks"||name.startsWith("/api/tasks/")){
       if(!auth)return route.fulfill({status:401,json:{error:"Sign in required"}});
       if(req.method()!=="GET")writes.push([req.method(),name,req.postDataJSON()]);
       if(req.method()==="POST"){records.push({...req.postDataJSON(),id:"t2",done:false});}
       if(req.method()==="PATCH"){records=records.map(t=>t.id===name.split("/").pop()?{...t,...req.postDataJSON()}:t);}
       if(req.method()==="DELETE"){records=records.filter(t=>t.id!==name.split("/").pop());}
       return route.fulfill({json:{tasks:records}});
     }
     if (name==="/api/chat"||name==="/api/workflow")throw Error("No generation expected from the template browser");
     return route.fulfill({json:{items:[],chats:[],projects:[],tasks:[],profile:null,email:auth?"tasks@example.invalid":null,id:1}});
   });
   await p.goto("http://localhost/chat#/tasks");
   const view=p.locator("#view-tasks"), gallery=view.locator(".task-template-gallery");
   await gallery.waitFor();
   await view.getByText("My original task",{exact:true}).waitFor();
   assert.equal(await gallery.locator(".task-template-card").count(),20);
   for(const [cat,n] of [["Productivity & Business",8],["Booking & Scheduling",4],["Personal & Lifestyle",4],["Website & Branding",4]]){
     await gallery.getByRole("combobox",{name:"Filter template category"}).selectOption(cat);
     assert.equal(await gallery.locator(".task-template-card").count(),n);
   }
   await gallery.getByRole("combobox",{name:"Filter template category"}).selectOption("All templates");
   await gallery.getByRole("searchbox").fill("qr code");
   assert.equal(await gallery.locator(".task-template-card").count(),1);
   await gallery.getByRole("button",{name:"Start brief: QR Code Generator"}).click();
   const modal=gallery.getByRole("dialog");await modal.waitFor();
   assert.match(await modal.getByRole("textbox").inputValue(),/never visit URLs/);
   assert.equal(writes.length,0);
   await modal.getByRole("button",{name:"Close"}).click();
   await gallery.getByRole("searchbox").fill("impossible nonexistent");
   await gallery.getByText("No templates match your search.").waitFor();
   await gallery.getByRole("searchbox").fill("Study Flashcards");
   assert.equal(await gallery.getByRole("link",{name:"Open Study"}).getAttribute("href"),"#/study");
   const taskTitle=view.getByPlaceholder("What do you need to do?");
   await taskTitle.fill("Fixture new task");
   await taskTitle.press("Enter");
   await view.getByText("Fixture new task",{exact:true}).waitFor();
   assert.equal(writes[0][0],"POST");
   const task=view.locator(".tasks .task").filter({hasText:"Fixture new task"});
   await task.getByRole("checkbox").check();
   await view.getByRole("button",{name:"Done",exact:true}).click();
   await task.waitFor();
   assert.equal(writes[1][0],"PATCH");
   await task.getByRole("button",{name:"Delete",exact:true}).click();
   await task.waitFor({state:"detached"});
   assert.equal(writes[2][0],"DELETE");
   const card=gallery.locator(".task-template-card").first();
   const bounds=await card.boundingBox();assert(bounds&&bounds.x>=-1&&bounds.x+bounds.width<=width+1);
   await gallery.getByRole("button",{name:"Start brief: Study Flashcards"}).click();
   await modal.getByRole("button",{name:"Open in Chat"}).click();
   await p.waitForURL("**/chat#*/chat");
   const value=await p.locator("#input").inputValue();
   assert.match(value,/Project brief: Study Flashcards/);
   assert.match(value,/Do not run external actions/);
   assert.equal(writes.length,3);
   auth=false;await p.reload();await p.goto("http://localhost/chat#/tasks");
   await p.getByText("Log in to use Tasks",{exact:true}).waitFor();
   assert.equal(await gallery.count(),0);
   assert.deepEqual(errors,[]);
   await p.close();console.log("TASK_TEMPLATES PASS",width);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
