const assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path");
const {chromium}=require("playwright-core");
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined};
 if(process.env.AIRA_CI_BROWSER){const bin=(await import(require.resolve("@sparticuz/chromium"))).default;launch={executablePath:await bin.executablePath(),args:bin.args.filter(x=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(x))}}
 const browser=await chromium.launch(launch);
 try{
  for(const width of [1360,390,360]){
   const page=await browser.newPage({viewport:{width,height:820},serviceWorkers:"block"});
   const errors=[];page.on("pageerror",e=>errors.push(e.message));
   await page.route("**/*",async route=>{const u=new URL(route.request().url());if(u.origin!=="http://localhost")return route.abort();if(u.pathname==="/")return route.fulfill({contentType:"text/html",body:fs.readFileSync("public/static/aira-system.html","utf8")});if(u.pathname.startsWith("/static/")&&fs.existsSync("public"+u.pathname))return route.fulfill({path:path.resolve("public"+u.pathname)});return route.fulfill({body:""});});
   await page.goto("http://localhost/");
   await page.getByRole("heading",{name:"One conversation. More possibilities. All in AIRA."}).waitFor();
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   const hero=page.locator('[data-map="hero"]');
   await hero.locator('[data-node="code"]').click();
   assert(await hero.locator('[data-edge="brain code"]').evaluate(e=>e.classList.contains("hot")));
   if(width>700){
     const box=await hero.boundingBox();
     await page.mouse.move(box.x+box.width*.50,box.y+box.height*.25);
     await page.mouse.down();await page.mouse.move(box.x+box.width*.55,box.y+box.height*.29,{steps:4});await page.mouse.up();
     assert.notEqual(await hero.locator(".map-stage").evaluate(n=>n.style.getPropertyValue("--ry")),"0deg");
   } else {const map=await hero.boundingBox(),copy=await page.locator(".hero-copy").boundingBox();assert(map.y<copy.y)}
   await hero.locator(".map-reset").click();
   await page.locator("#journeys").scrollIntoViewIfNeeded();
   await page.getByRole("button",{name:"Build a website"}).click();
   await page.getByText("Describe what you want",{exact:true}).waitFor();
   await page.locator("#step-next").click();
   await page.getByText("Review the generated code",{exact:true}).waitFor();
   await page.locator("#step-prev").click();
   await page.getByText("Describe what you want",{exact:true}).waitFor();
   await page.getByRole("button",{name:"Your data"}).click();
   await page.getByText("Choose what to keep",{exact:true}).waitFor();
   await page.getByRole("button",{name:"Pause motion"}).click();
   assert.equal(await page.getByRole("button",{name:"Resume motion"}).getAttribute("aria-pressed"),"true");
   await page.emulateMedia({reducedMotion:"reduce"});
   assert.equal(await page.locator('[data-map="journey"] .map-stage').evaluate(n=>getComputedStyle(n).transitionDuration),"0s");
   await page.locator(".finale").scrollIntoViewIfNeeded();
   assert.equal(await page.locator(".finale .dark-button").getAttribute("href"),"/chat");
   await page.evaluate(()=>scrollTo(0,0));
   await page.waitForFunction(()=>document.querySelector("#step-count").textContent==="01 / 12");
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(errors,[]);
   if(process.env.AIRA_SYSTEM_SCREENSHOT==="1")await page.screenshot({path:"/tmp/aira-system-"+width+".png",timeout:20000});
   console.log("SYSTEM_MAP PASS",width,"node tap, drag/reverse journey, reduced motion, links, responsive width");
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error("SYSTEM_MAP FAIL",e.message);process.exitCode=1});
