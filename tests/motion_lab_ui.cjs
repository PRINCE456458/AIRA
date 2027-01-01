const {chromium}=require("playwright-core"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
(async()=>{
 const base=path.resolve("public/static"),server=http.createServer((req,res)=>{const u=new URL(req.url,"http://localhost");const file=u.pathname==="/"?path.join(base,"aira-motion-lab.html"):u.pathname.startsWith("/static/")?path.resolve("public"+u.pathname):null;
 if(!file||!file.startsWith(base+path.sep)||!fs.existsSync(file)){res.statusCode=404;return res.end()}
 const ext=path.extname(file),type={".html":"text/html",".css":"text/css",".js":"text/javascript",".svg":"image/svg+xml",".mp4":"video/mp4",".webm":"video/webm"}[ext]||"application/octet-stream";const size=fs.statSync(file).size;res.setHeader("Content-Type",type);
 if(req.headers.range){const m=/bytes=(\d+)-(\d*)/.exec(req.headers.range);if(m){const start=Number(m[1]),end=m[2]?Math.min(Number(m[2]),size-1):size-1;res.writeHead(206,{"Content-Range":`bytes ${start}-${end}/${size}`,"Content-Length":end-start+1,"Accept-Ranges":"bytes"});return fs.createReadStream(file,{start,end}).pipe(res)}}res.setHeader("Content-Length",size);fs.createReadStream(file).pipe(res)});
 const external=process.env.SPACE_TEST_ORIGIN;
 if(external&&!/^http:\/\/127\.0\.0\.1:\d+$/.test(external))throw Error("Expected local isolated Flask server");
 if(!external)await new Promise(r=>server.listen(0,"127.0.0.1",r));const origin=external||"http://127.0.0.1:"+server.address().port;const home=external?origin+"/experience/motion-lab":origin;
 const gpuArgs=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--enable-webgl"];
 let opts={executablePath:process.env.AIRA_CHROME||undefined,args:gpuArgs};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve("@sparticuz/chromium"))).default;opts={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(a))}}
 const browser=await chromium.launch(opts);
 try{
 for(const [width,height,fallback] of [[1360,900,false],[820,1180,false],[768,1024,true],[390,850,false],[360,640,true]].filter(([w])=>!process.env.AIRA_MOTION_TARGETS||process.env.AIRA_MOTION_TARGETS.split(",").includes(String(w)))){
  const page=await browser.newPage({viewport:{width,height},serviceWorkers:"block"}),errors=[];page.on("pageerror",e=>errors.push(e.message));
  if(fallback)await page.addInitScript(()=>{const g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...args){if(t==="webgl2")return null;return g.call(this,t,...args)}});
  await page.goto(home);await page.waitForFunction(()=>["gpu","canvas"].includes(document.body.dataset.renderer));const mode=await page.locator("body").getAttribute("data-renderer");if(fallback)assert.equal(mode,"canvas");if(mode==="gpu")assert.equal(await page.locator("body").getAttribute("data-points"),String(width<=760?16384:width<=1100?65536:262144));
  assert.equal(await page.locator("body").getAttribute("data-motion"),"playing");
  await page.waitForFunction(n=>Number(document.body.dataset.frame)>n,process.env.AIRA_CI_BROWSER?10:200,{timeout:30000});
  const f1=await page.locator("body").getAttribute("data-frame");await page.mouse.move(width*.6,height*.52);await page.mouse.move(width*.72,height*.34,{steps:8});await page.waitForTimeout(300);assert.notEqual(f1,await page.locator("body").getAttribute("data-frame"));
  assert.equal(await page.locator(".card").count(),4);assert.equal(await page.getByRole("link",{name:"SIGN IN",exact:false}).getAttribute("href"),"/login");
  assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth&&document.body.scrollHeight<=innerHeight));
  if(width>760){if(process.env.AIRA_MOTION_SHOTS)await page.screenshot({path:process.env.AIRA_MOTION_SHOTS+"-initial-"+width+"-"+mode+".png"});await page.waitForFunction(()=>Array.from(document.querySelectorAll("video")).every(v=>!v.paused&&v.readyState>=2&&v.currentTime>0),{},{timeout:20000});if(process.env.AIRA_MOTION_SHOTS)await page.screenshot({path:process.env.AIRA_MOTION_SHOTS+"-"+width+"-"+mode+".png"});await page.getByRole("button",{name:"Build",exact:true}).click();assert.equal(await page.locator("#counter").innerText(),"01");assert.equal(await page.locator(".card:visible").count(),1);await page.getByRole("button",{name:"All",exact:true}).click();assert.equal(await page.locator(".card:visible").count(),4)}
  else{assert.equal(await page.locator(".list").isVisible(),false);assert.equal(await page.locator(".tags").isVisible(),false);assert(await page.locator(".phone-open").isVisible());if(process.env.AIRA_MOTION_SHOTS)await page.screenshot({path:process.env.AIRA_MOTION_SHOTS+"-"+width+"-"+mode+".png"})}
  await page.getByRole("button",{name:"PAUSE",exact:true}).click();const stop=await page.locator("body").getAttribute("data-frame");await page.waitForTimeout(200);assert.equal(await page.locator("body").getAttribute("data-frame"),stop);assert.equal(await page.locator("body").getAttribute("data-motion"),"paused");
  await page.emulateMedia({reducedMotion:"reduce"});assert.equal(await page.locator("body").getAttribute("data-motion"),"paused");assert.deepEqual(errors,[]);
  console.log("MOTION LAB PASS",width,height,mode,await page.locator("body").getAttribute("data-points"),"pointer, pause, original media and responsive layout");await page.close();
 }
 // Simulate browser autoplay policy and blocked graphics without clicking anything.
 const blocked=await browser.newPage({viewport:{width:1360,height:900},serviceWorkers:"block"}),blockedErrors=[];
 blocked.on("pageerror",e=>blockedErrors.push(e.message));
 await blocked.addInitScript(()=>{
  HTMLMediaElement.prototype.play=function(){return Promise.reject(new DOMException("Autoplay blocked","NotAllowedError"))};
  const original=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(type,...args){if(type==="webgl2"||type==="2d")return null;return original.call(this,type,...args)};
 });
 await blocked.route("**/static/motion-lab/*",route=>route.abort());
 await blocked.goto(home);
 await blocked.waitForFunction(()=>document.body.dataset.renderer==="static"&&document.body.dataset.motion==="playing");
 assert.equal(await blocked.locator(".thumb.media-fallback").count(),4);
 assert.equal(await blocked.evaluate(()=>getComputedStyle(document.body,"::before").animationPlayState),"running");
 const before=await blocked.evaluate(()=>getComputedStyle(document.body,"::before").transform);
 await blocked.waitForTimeout(450);
 assert.notEqual(await blocked.evaluate(()=>getComputedStyle(document.body,"::before").transform),before);
 assert.equal(await blocked.locator(".thumb").first().evaluate(e=>getComputedStyle(e,"::before").animationPlayState),"running");
 assert.deepEqual(blockedErrors,[]);
 await blocked.emulateMedia({reducedMotion:"reduce"});
 await blocked.waitForFunction(()=>document.body.dataset.motion==="paused");
 assert.equal(await blocked.evaluate(()=>getComputedStyle(document.body,"::before").animationPlayState),"paused");
 await blocked.close();
 const restored=await browser.newPage({viewport:{width:390,height:850},serviceWorkers:"block"});
 await restored.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){if(type==="webgl2")return null;return original.call(this,type,...args)}});
 await restored.goto(home);await restored.waitForFunction(()=>Number(document.body.dataset.frame)>100);
 await restored.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true})));
 const saved=await restored.locator("body").getAttribute("data-frame");await restored.waitForTimeout(200);assert.equal(await restored.locator("body").getAttribute("data-frame"),saved);
 await restored.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true})));
 await restored.waitForFunction(n=>Number(document.body.dataset.frame)>Number(n),saved);
 await restored.close();
 const cosmos=await browser.newPage({viewport:{width:390,height:850}});
 await cosmos.setContent('<html data-aira-cosmic="1" data-theme="dark"><body><div id="shell"><main class="main"><section class="view" id="view-chat">Chat</section></main></div></body></html>');
 await cosmos.evaluate(()=>{HTMLCanvasElement.prototype.getContext=()=>null});
 await cosmos.addStyleTag({path:path.join(base,"aira-cosmic-theme.css")});
 await cosmos.addScriptTag({path:path.join(base,"aira-cosmic-motion.js")});
 const cssStars=cosmos.locator("#aira-cosmic-stars.aira-css-stars");
 assert(await cssStars.isVisible());
 const starsPosition=await cssStars.evaluate(el=>getComputedStyle(el).backgroundPosition);
 await cosmos.waitForTimeout(500);
 assert.notEqual(await cssStars.evaluate(el=>getComputedStyle(el).backgroundPosition),starsPosition);
 await cosmos.emulateMedia({reducedMotion:"reduce"});await cosmos.waitForFunction(()=>getComputedStyle(document.querySelector("#aira-cosmic-stars")).animationName==="none");assert.equal(await cssStars.evaluate(el=>getComputedStyle(el).animationName),"none");
 await cosmos.evaluate(()=>document.documentElement.dataset.theme="light");
 await cosmos.waitForFunction(()=>document.querySelector("#aira-cosmic-stars").hidden);
 assert.equal(await cssStars.isVisible(),false);await cosmos.close();
 console.log("AUTO MOTION PASS: blocked autoplay and GPU/Canvas CSS fallback, no click; reduced motion; page restore simulation");
 }finally{await browser.close();if(!external)server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
