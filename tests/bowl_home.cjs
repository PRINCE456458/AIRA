const assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path");
const {chromium}=require("playwright-core");
(async()=>{
 const launch={executablePath:process.env.AIRA_CHROME||undefined};
 if(process.env.AIRA_CI_BROWSER){const bin=(await import(require.resolve("@sparticuz/chromium"))).default;launch.executablePath=await bin.executablePath();launch.args=bin.args.filter(x=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(x))}
 const browser=await chromium.launch(launch);
 try{
  for(const width of [1360,390,360]){
   const page=await browser.newPage({viewport:{width,height:820},serviceWorkers:"block"});
   const errors=[];page.on("pageerror",e=>errors.push(e.message));
   await page.route("**/*",async route=>{const u=new URL(route.request().url());if(u.origin!=="http://localhost")return route.abort();if(u.pathname==="/")return route.fulfill({contentType:"text/html",body:fs.readFileSync("public/static/aira-bowl.html","utf8")});if(u.pathname.startsWith("/static/")&&fs.existsSync("public"+u.pathname))return route.fulfill({path:path.resolve("public"+u.pathname)});return route.fulfill({body:""})});
   await page.goto("http://localhost/");
   await page.locator("#hero-title .letter").first().waitFor();
   await page.waitForFunction(()=>Number(document.querySelector("#hero-title .letter").style.opacity)>.98);
   await page.waitForFunction(()=>{const c=document.getElementById("bowl"),x=c.getContext("2d"),bottom=x.getImageData(48,59,1,1).data,top=x.getImageData(48,2,1,1).data;return bottom[0]>245&&bottom[1]>245&&top[0]<220});
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.equal(await page.locator(".cap-grid a").count(),8);
   assert.equal(await page.locator(".hero .btn").getAttribute("href"),"/chat");
   if(width<=820){await page.locator(".nav-mobile summary").click();assert(await page.locator(".nav-mobile a").first().isVisible());await page.locator(".nav-mobile summary").click()}
   await page.evaluate(()=>scrollTo(0,innerHeight*1.7));
   await page.waitForFunction(()=>document.getElementById("nav").classList.contains("on"));
   await page.waitForFunction(()=>Number(document.querySelector("#statement-text .letter").style.opacity)>.9);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.evaluate(()=>scrollTo(0,document.getElementById("split").offsetTop+50));
   await page.waitForFunction(()=>Number(document.querySelector("#split-title .letter").style.opacity)>.9);
   await page.evaluate(()=>scrollTo(0,0));
   await page.waitForFunction(()=>!document.getElementById("nav").classList.contains("on")&&Number(document.querySelector("#statement-text .letter").style.opacity)===0);
   await page.waitForFunction(()=>{const c=document.getElementById("bowl"),bottom=c.getContext("2d").getImageData(48,59,1,1).data;return bottom[0]>245&&bottom[1]>245});
   if(process.env.AIRA_BOWL_SCREENSHOT==="1"){
     await page.waitForFunction(()=>Number(document.querySelector("#hero-title .letter:last-child").style.opacity)>.98);
     await page.screenshot({path:"/tmp/aira-bowl-"+width+".png",timeout:20000});
     if(width===1360){await page.evaluate(()=>scrollTo(0,document.getElementById("split").offsetTop));await page.waitForFunction(()=>Number(document.querySelector("#split-title .letter:last-child").style.opacity)>.9);await page.screenshot({path:"/tmp/aira-bowl-split.png",timeout:20000})}
   }
   await page.emulateMedia({reducedMotion:"reduce"});
   await page.waitForFunction(()=>Number(document.querySelector("#statement-text .letter:last-child").style.opacity)===1);
   assert.equal(await page.locator("#platform .pin").evaluate(e=>getComputedStyle(e).position),"static");
   assert.deepEqual(errors,[]);
   console.log("BOWL_HOME PASS",width,"hero, 8 links, reversible scroll, navbar morph, dark split and reduced motion");
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error("BOWL_HOME FAIL",e.message);process.exitCode=1});
