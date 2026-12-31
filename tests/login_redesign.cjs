/* Real local authentication regression; start a fresh isolated SQLite Flask
 * instance with no provider credentials and set AIRA_TEST_BASE to its URL. */
const assert = require("node:assert/strict");
const {chromium}=require("playwright-core");
const origin = new URL(process.env.AIRA_TEST_BASE || "http://127.0.0.1:5193");
assert(["127.0.0.1","localhost"].includes(origin.hostname),"Use a fresh local SQLite test server only.");
(async()=>{
  let launch={executablePath:process.env.AIRA_CHROME||undefined};
  if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve("@sparticuz/chromium"))).default;launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(a))};}
  const browser=await chromium.launch(launch);
  try{
    for (const width of [1360,390,360]) {
      const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce"});
      const p=await context.newPage();
      const external=[];
      await p.route("**/*",async route=> {
        if (new URL(route.request().url()).origin !== origin.origin) {external.push(route.request().url()); return route.abort();}
        return route.continue();
      });
      const address=width+"-"+Date.now()+"@example.invalid", password="fixture-only-Password123";
      const signIn=()=>p.goto(origin.origin+"/login?next="+encodeURIComponent("/chat#/tasks"));
      await signIn();
      assert.equal(await p.locator("#authHeading").textContent(),"Welcome back");
      assert.equal(await p.locator(".auth-guest").getAttribute("href"),"/chat#/home");
      assert.equal(await p.locator(".google-button").getAttribute("href"),"/auth/google");
      await p.locator("#themeToggle").click();
      assert.equal(await p.locator("html").getAttribute("data-theme"),"dark");
      await p.locator("#themeToggle").click();
      await p.getByRole("tab",{name:"Log in"}).focus();
      await p.keyboard.press("ArrowRight");
      assert.equal(await p.locator("#authHeading").textContent(),"Create your account");
      await p.locator("#signupEmail").fill(address);
      await p.locator("#signupPassword").fill("short");
      await p.locator("#signupConfirm").fill("short");
      await p.locator("#signupForm button[type=submit]").click();
      await p.getByText(/Password must be 8 to 100 characters/).waitFor();
      await p.locator("#signupPassword").fill(password);
      await p.locator("#signupConfirm").fill("different");
      await p.locator("#signupForm button[type=submit]").click();
      await p.getByText(/passwords do not match/).waitFor();
      await p.locator('[data-password-toggle="signupPassword"]').click();
      assert.equal(await p.locator("#signupPassword").getAttribute("type"),"text");
      await p.locator('[data-password-toggle="signupPassword"]').click();
      await p.locator("#signupConfirm").fill(password);
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
      if (process.env.AIRA_LOGIN_SCREENSHOT) await p.screenshot({path:process.env.AIRA_LOGIN_SCREENSHOT+"-"+width+".png",fullPage:true});
      assert.deepEqual(external,[],"login screen must not load third-party assets");
      await p.locator("#signupForm button[type=submit]").click();
      await p.waitForURL("**/chat#*/tasks");
      assert.equal((await (await context.request.get(origin.origin+"/api/me")).json()).email,address);
      await context.request.post(origin.origin+"/api/logout",{headers:{Origin:origin.origin}});
      await signIn();
      await p.locator("#passwordEmail").fill(address);
      await p.locator("#password").fill("wrong");
      await p.locator("#passwordForm button[type=submit]").click();
      await p.getByText("Wrong email or password.").waitFor();
      await p.locator("#password").fill(password);
      await p.locator("#passwordForm button[type=submit]").click();
      await p.waitForURL("**/chat#*/tasks");
      assert.equal((await (await context.request.get(origin.origin+"/api/me")).json()).email,address);
      await context.request.post(origin.origin+"/api/logout",{headers:{Origin:origin.origin}});
      await p.goto(origin.origin+"/login?auth_error=not_configured");
      await p.getByText("Google sign-in is not configured yet.").waitFor();
      await p.locator(".phone-option summary").click();
      await p.locator("#sendOtp").click();
      await p.getByText("Enter a valid 10-digit Indian mobile number.").waitFor();
      await p.goto(origin.origin+"/login?second=1");
      await p.getByRole("dialog").getByRole("heading",{name:"Verify your sign-in"}).waitFor();
      await p.getByRole("button",{name:"Cancel",exact:true}).click();
      await context.close();
      console.log("LOGIN_REDESIGN PASS",width);
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
