const {chromium}=require("playwright-core"),assert=require("node:assert/strict");
const origin=process.env.SPACE_TEST_ORIGIN;
if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error("Use isolated workspace server");
const endpoint="wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:["--no-sandbox"]};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve("@sparticuz/chromium"))).default;launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(a))}}
 launch.args.push("--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream");
 const browser=await chromium.launch(launch);
 try{
  for(const width of [1360,390,360]){
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",permissions:["microphone"]});
   const s=await ctx.request.post(origin+"/api/signup",{data:{email:"native-"+width+"-"+Date.now()+"@example.invalid",password:"ExamplePassword123!"},headers:{Origin:origin}});assert(s.ok(),await s.text());
   await ctx.addInitScript(()=>{
     window.__liveSockets=[];window.__streams=[];window.__played=0;
     const gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
     navigator.mediaDevices.getUserMedia=async c=>{const stream=await gum(c);window.__streams.push(stream);return stream};
     const start=AudioBufferSourceNode.prototype.start;
     AudioBufferSourceNode.prototype.start=function(...args){window.__played++;return start.apply(this,args)};
     class FakeSocket{
       constructor(url){this.url=url;this.readyState=0;this.bufferedAmount=0;this.sent=[];window.__liveSockets.push(this);setTimeout(()=>{this.readyState=1;this.onopen?.()},1)}
       emit(obj){this.onmessage?.({data:JSON.stringify(obj)})}
       send(raw){const x=JSON.parse(raw);this.sent.push(x);
         if(x.setup)this.emit({setupComplete:{}});
         else if(x.realtimeInput?.text?.includes("just connected")){this.emit({serverContent:{outputTranscription:{text:"Hello Prince"},modelTurn:{parts:[{inlineData:{mimeType:"audio/pcm;rate=24000",data:btoa("\0".repeat(2400))}}]}}});this.emit({serverContent:{turnComplete:true}})}
       }
       close(){this.readyState=3;this.onclose?.()}
     }
     Object.defineProperty(window,"WebSocket",{value:FakeSocket,configurable:true});
   });
   const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
   await page.route("**/api/config",async route=>{const r=await route.fetch();const json=await r.json();json.features.dotLive=true;await route.fulfill({status:r.status(),json})});
   let tokenRequests=0;
   await page.route("**/api/dot/live/token",async route=>{tokenRequests++;assert.equal(route.request().postDataJSON().consent,true);assert(route.request().headers()["x-aira-owner"]);await route.fulfill({json:{endpoint,token:"auth_tokens/fixture_browser_token",setup:{model:"models/gemini-live-1",generationConfig:{responseModalities:["AUDIO"]}},maxSeconds:300}})});
   await page.goto(origin+"/chat#/dot");
   await page.waitForFunction(()=>window.AiraApp?.state?.user&&window.AiraApp.state.features.dotLive&&document.querySelector(".dotEngine")?.value==="native");
   assert.equal(tokenRequests,0);assert.equal(await page.evaluate(()=>window.__streams.length),0);
   const orbit=page.locator(".dotOrbitActive");await orbit.waitFor();
   const snapshot=()=>page.evaluate(()=>document.querySelector(".orbitOrb").toDataURL());
   const a=await snapshot();await page.waitForTimeout(300);assert.notEqual(await snapshot(),a,"orb must animate");
   const sky=await page.evaluate(()=>document.querySelector(".orbitSky").toDataURL());await page.waitForTimeout(200);assert.notEqual(await page.evaluate(()=>document.querySelector(".orbitSky").toDataURL()),sky,"starfield must animate");
   await page.getByRole("button",{name:"Motion on",exact:true}).click();const still=await snapshot();await page.waitForTimeout(200);assert.equal(await snapshot(),still);
   await page.getByRole("button",{name:"Motion off",exact:true}).click();
   assert(await orbit.evaluate(el=>el.scrollWidth<=window.innerWidth+1));
   if(process.env.AIRA_AUTOMATION_SCREENSHOTS)await orbit.screenshot({path:process.env.AIRA_AUTOMATION_SCREENSHOTS+"-idle-"+width+".png"});
   const shortHeight=width===1360?768:640;
   await page.setViewportSize({width,height:shortHeight});
   await page.waitForFunction(h=>innerHeight===h,shortHeight);
   // Force the exact stale height that a deferred VisualViewport event can leave:
   // CSS must keep the real call button within the actual reduced viewport.
   const compact=await page.evaluate(h=>{
     const root=document.getElementById("view-dot"),old=root.style.getPropertyValue("--dot-height");
     root.style.setProperty("--dot-height","900px");
     const r=root.querySelector('[data-do="start"]').getBoundingClientRect();
     const fits=r.width>0&&r.height>0&&r.top>=-0.5&&r.bottom<=h+0.5;
     if(old)root.style.setProperty("--dot-height",old);else root.style.removeProperty("--dot-height");
     return {fits,top:r.top,bottom:r.bottom,viewport:h};
   },shortHeight);
   assert(compact.fits,JSON.stringify(compact));
   await page.waitForFunction(h=>{const r=document.querySelector("#view-dot [data-do=start]").getBoundingClientRect();return r.width>0&&r.height>0&&r.top>=-.5&&r.bottom<=h+.5},shortHeight);
   assert(await orbit.evaluate(el=>el.scrollWidth<=window.innerWidth+1));
   await page.setViewportSize({width,height:900});
   if(width===1360){
     await page.emulateMedia({reducedMotion:"reduce"});await page.waitForFunction(()=>document.querySelector(".dotOrbitActive").classList.contains("orbitReduced"));
     // A resize may legitimately repaint a paused canvas. Wait for the real
     // CSS/device-pixel dimensions and two stable layout frames first; the
     // subsequent untouched frame must remain byte-for-byte identical.
     await page.waitForFunction(()=>{const canvas=document.querySelector(".orbitOrb"),r=canvas.getBoundingClientRect(),d=Math.min(1.65,Math.max(1,devicePixelRatio||1));return canvas.width===Math.max(1,Math.round(r.width*d))&&canvas.height===Math.max(1,Math.round(r.height*d))});
     await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
     const frozen=await snapshot();await page.waitForTimeout(220);assert((await snapshot())===frozen,"reduced-motion orbit should not animate after layout settles");
     await page.emulateMedia({reducedMotion:"no-preference"});await page.waitForFunction(()=>!document.querySelector(".dotOrbitActive").classList.contains("orbitReduced"));
   }


   page.on("dialog",d=>d.accept());
   await page.getByRole("button",{name:"Call DOT",exact:true}).click();
   await page.locator(".orbitCaption").filter({hasText:"Hello Prince"}).waitFor({timeout:20000});
   await page.waitForFunction(()=>window.__played>0&&window.__liveSockets[0]?.sent.filter(m=>m.realtimeInput?.audio).length>=2);
   assert.equal(tokenRequests,1);
   assert(await page.evaluate(()=>window.__liveSockets[0].sent.filter(m=>m.realtimeInput?.audio).every(m=>m.realtimeInput.audio.mimeType==="audio/pcm;rate=16000"&&atob(m.realtimeInput.audio.data).length===640)));
   await page.evaluate(()=>{const w=window.__liveSockets[0];w.emit({serverContent:{inputTranscription:{text:"What is AIRA?"}}});w.emit({serverContent:{outputTranscription:{text:"I can help with your work."},modelTurn:{parts:[{inlineData:{mimeType:"audio/pcm;rate=24000",data:btoa("\0".repeat(48000))}}]}}});});
   await page.locator(".orbitCaption").filter({hasText:"I can help with your work."}).waitFor();
   await page.getByRole("button",{name:"Show transcript"}).click();
   await page.locator(".dotLog").getByText("What is AIRA?",{exact:true}).waitFor();
   await page.locator(".dotLog").getByText("I can help with your work.",{exact:true}).waitFor();
   await page.getByRole("button",{name:"Hide transcript"}).click();
   if(process.env.AIRA_AUTOMATION_SCREENSHOTS)await orbit.screenshot({path:process.env.AIRA_AUTOMATION_SCREENSHOTS+"-call-"+width+".png"});
   if(width===1360&&process.env.AIRA_ORBIT_CAPTURE_DIR){
     const fs=require("node:fs"),path=require("node:path"),dir=process.env.AIRA_ORBIT_CAPTURE_DIR;fs.mkdirSync(dir,{recursive:true});
     // Real local UI frames; provider messages here are synthetic, not real inference.
     await page.evaluate(()=>{const w=window.__liveSockets[0];w.emit({serverContent:{turnComplete:true}});w.emit({serverContent:{outputTranscription:{text:"Tell me what you want to get done."},modelTurn:{parts:[{inlineData:{mimeType:"audio/pcm;rate=24000",data:btoa("\0".repeat(96000))}}]}}})});
     for(let f=0;f<24;f++){if(f===10)await page.evaluate(()=>window.__liveSockets[0].emit({serverContent:{outputTranscription:{text:"  We can work through it together."}}}));await page.screenshot({path:path.join(dir,"frame-"+String(f).padStart(3,"0")+".png")});await page.waitForTimeout(45)}
   }

   await page.evaluate(()=>window.__liveSockets[0].emit({serverContent:{interrupted:true}}));
   await page.getByText("Interrupted · listening",{exact:true}).waitFor();
   const playedAfterInterrupt=await page.evaluate(()=>window.__played);
   await page.evaluate(()=>{
     const w=window.__liveSockets[0];w.emit({serverContent:{waitingForInput:true}});w.emit({voiceActivity:{type:"ACTIVITY_START"}});
     w.emit({serverContent:{outputTranscription:{text:"STALE INTERRUPTED REPLY"},modelTurn:{parts:[{inlineData:{mimeType:"audio/pcm;rate=24000",data:btoa("\0".repeat(2400))}}]}}});
   });
   await page.waitForTimeout(150);
   assert.equal(await page.evaluate(()=>window.__played),playedAfterInterrupt,"late interrupted audio must not play");
   assert.equal(await page.locator(".orbitCaption").filter({hasText:"STALE INTERRUPTED REPLY"}).count(),0);
   await page.evaluate(()=>{const w=window.__liveSockets[0];w.emit({serverContent:{turnComplete:true}});w.emit({serverContent:{outputTranscription:{text:"A fresh reply"},modelTurn:{parts:[{inlineData:{mimeType:"audio/pcm;rate=24000",data:btoa("\0".repeat(2400))}}]}}});w.emit({serverContent:{turnComplete:true}})});
   await page.waitForFunction(n=>window.__played>n,playedAfterInterrupt);
   await page.locator(".orbitCaption").filter({hasText:"A fresh reply"}).waitFor();
   await page.getByRole("button",{name:"Mute mic",exact:true}).click();
   assert.equal(await page.evaluate(()=>window.__streams[0].getAudioTracks()[0].enabled),false);
   await page.waitForTimeout(100);
   const count=await page.evaluate(()=>window.__liveSockets[0].sent.filter(m=>m.realtimeInput?.audio).length);
   await page.waitForTimeout(200);
   assert.equal(await page.evaluate(()=>window.__liveSockets[0].sent.filter(m=>m.realtimeInput?.audio).length),count);
   await page.getByRole("button",{name:"Enable mic",exact:true}).click();
   await page.waitForFunction(n=>window.__liveSockets[0].sent.filter(m=>m.realtimeInput?.audio).length>n,count);
   await page.evaluate(()=>window.__liveSockets[0].emit({toolCall:{functionCalls:[{name:"draft_aira_workflow",id:"draft-1",args:{goal:"Create study task",steps:[{action:"aira.task_create",params:{title:"Native call task"}}]}}]}}));
   const review=page.locator(".dotLivePlan");
   await review.getByRole("button",{name:"Approve and execute this step"}).waitFor();
   assert.equal((await (await ctx.request.get(origin+"/api/tasks")).json()).tasks.length,0);
   assert.equal(await page.getByRole("dialog",{name:"AIRA Automation"}).count(),0);
   await review.getByRole("button",{name:"Approve and execute this step"}).click();
   await review.getByText("completed · 1 of 1 steps verified").waitFor();
   assert.equal((await (await ctx.request.get(origin+"/api/tasks")).json()).tasks[0].title,"Native call task");
   await page.waitForFunction(()=>window.__liveSockets[0].sent.some(x=>x.toolResponse?.functionResponses?.[0]?.id==="draft-1")&&window.__liveSockets[0].sent.some(x=>x.realtimeInput?.text?.includes("completed and was verified")));
   await page.getByRole("button",{name:"End call",exact:true}).click();
   await page.waitForFunction(()=>window.__streams[0].getTracks().every(t=>t.readyState==="ended")&&window.__liveSockets[0].readyState===3);
   if(width===1360){
     await page.getByRole("button",{name:"Call DOT",exact:true}).click();
     await page.waitForFunction(()=>window.__liveSockets.length===2&&window.__liveSockets[1].sent.some(x=>x.realtimeInput?.audio));
     await page.evaluate(()=>location.hash="#/chat");
     await page.waitForFunction(()=>window.__streams[1].getTracks().every(t=>t.readyState==="ended")&&window.__liveSockets[1].readyState===3);
   }
   assert.deepEqual(errors,[]);
   console.log("NATIVE VOICE UI PASS",width,"real browser fake mic + AudioWorklet PCM, audio playback, transcript, stale interrupted output suppression, fresh reply, mute, approved local action, cleanup; provider fixture only");
   await ctx.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
