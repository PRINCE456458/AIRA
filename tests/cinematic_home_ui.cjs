// Real served React hero with no remote media or API dependency.
const {chromium}=require("playwright-core"),assert=require("node:assert/strict");
const origin=process.env.SPACE_TEST_ORIGIN;
if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error("Use isolated workspace server");
(async()=>{
let options={executablePath:process.env.AIRA_CHROME||undefined,args:["--no-sandbox"]};
if(process.env.AIRA_CI_BROWSER){const b=(await import(require.resolve("@sparticuz/chromium"))).default;options={executablePath:await b.executablePath(),args:b.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(a))}}
const browser=await chromium.launch(options);
try{
for(const [width,height] of [[1360,850],[820,1180],[390,850],[360,640]]){
 const context=await browser.newContext({viewport:{width,height},serviceWorkers:"block"}),page=await context.newPage(),errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.goto(origin+"/experience/cinematic");await page.getByRole("heading",{name:"Beyond questions, discover possibility."}).waitFor();
 const scene=page.locator("#landscape"),video=page.locator("#bg");
 await page.waitForFunction(()=>document.querySelector("#landscape")?.dataset.motion==="video"&&document.querySelector("#bg").currentTime>.65,{},{timeout:20000});
 const first=await video.evaluate(v=>v.currentTime);await page.waitForFunction(t=>document.querySelector("#bg").currentTime>t+.15,first);
 assert.equal(await video.evaluate(v=>v.muted),true);
 assert.equal(await page.locator(".cta.large").getAttribute("href"),"/chat");
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.evaluate(()=>document.fonts.ready);
 assert(await page.evaluate(()=>document.fonts.check('16px "Instrument Serif"')&&document.fonts.check('16px Inter')));
 if(width<768){await page.getByRole("button",{name:"Open navigation"}).click();assert(await page.getByRole("navigation",{name:"Mobile navigation"}).getByText("Features",{exact:true}).isVisible());await page.keyboard.press("Escape");assert(!await page.locator("#mobile-navigation").isVisible())}
 if(process.env.AIRA_AUTOMATION_SCREENSHOTS)await page.screenshot({path:process.env.AIRA_AUTOMATION_SCREENSHOTS+"-home-"+width+".png"});
 await video.evaluate(v=>{v.currentTime=v.duration-.2});await page.waitForFunction(()=>document.querySelector("#bg").currentTime<1.5,{},{timeout:8000});
 await page.getByRole("button",{name:"Pause motion"}).click();await page.waitForFunction(()=>document.querySelector("#landscape").dataset.motion==="static");
 await page.getByRole("button",{name:"Resume motion"}).click();await page.waitForFunction(()=>document.querySelector("#landscape").dataset.motion==="video");
 await page.emulateMedia({reducedMotion:"reduce"});await page.waitForFunction(()=>document.querySelector("#landscape").dataset.motion==="static");assert(await page.getByRole("button",{name:"Reduced motion"}).isDisabled());
 assert.deepEqual(errors,[]);
 await context.close();console.log("CINEMATIC HERO PASS",width,"automatic silent playback, fade loop, pause, responsive, reduced motion");
}
const c=await browser.newContext({viewport:{width:390,height:850},serviceWorkers:"block"});
await c.addInitScript(()=>{HTMLMediaElement.prototype.play=function(){return Promise.reject(new Error("autoplay denied"))}});
const p=await c.newPage();await p.goto(origin+"/experience/cinematic");await p.waitForFunction(()=>document.querySelector("#landscape").dataset.motion==="fallback");
assert.equal(await p.locator(".landscape-poster").evaluate(e=>getComputedStyle(e).animationName),"landscape-drift");
await p.goto(origin+"/experience/motion-lab");assert((await p.title()).includes("AIRA"));await c.close();
console.log("CINEMATIC AUTOMATIC CSS FALLBACK PASS; original Motion Lab retained");
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
