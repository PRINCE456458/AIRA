// Real browser, synthetic API responses. No deployment, cookies, or external navigation required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright-core');

async function run(){
  let launch = {executablePath:process.env.AIRA_CHROME||undefined};
  if(process.env.AIRA_CI_BROWSER) {
    const binary = (await import(require.resolve('@sparticuz/chromium'))).default;
    launch = {executablePath:await binary.executablePath(),args:binary.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content"].includes(a)).filter(arg=>arg!=="--single-process")};
  }
  const browser = await chromium.launch(launch);
  try {
    for(const width of [1360,390,360]) {
      const page = await browser.newPage({viewport:{width,height:824},serviceWorkers:'block'});
      const captured=[], confirmations=[], errors=[];
      let legacyCalls=0, reply="success", trialEnabled=false, trialCalls=[];
      // Serverless Chromium can have slow frame scheduling; keep real click and
      // visibility checks, but allow CI time to settle. Local limit stays strict.
      page.setDefaultTimeout(process.env.AIRA_CI_BROWSER ? 15000 : 4800);
      page.on('pageerror',e=>errors.push(e.message.slice(0,90)));
      page.on('dialog',async dialog=>{
        confirmations.push(dialog.type());
        await dialog.dismiss();
      });
      await page.route('**/*',async route=>{
        const req=route.request(), url=new URL(req.url()), p=url.pathname;
        if(url.origin!=='http://localhost')return route.abort();
        if(p==='/chat')return route.fulfill({contentType:'text/html',body:fs.readFileSync('pages/index.html','utf8').replaceAll('__ORIGIN__',url.origin)});
        if(/^\/static\/[a-zA-Z0-9_.-]+$/.test(p)&&fs.existsSync('public'+p))
          return route.fulfill({path:path.resolve('public'+p)});
        if(p==='/api/config')return route.fulfill({json:{chatMode:trialEnabled?'configured':'development-mock',guestTrial:trialEnabled,chatProvider:trialEnabled?'Groq':null,chatModel:trialEnabled?'fixture-model':null,features:{search:true},modes:[{id:'aira',label:'AIRA'},{id:'dot',label:'DOT'}],models:[]}});
        if(p==='/api/chat-models')legacyCalls++;
        if(p==='/api/chat/trial'){trialCalls.push(req.postDataJSON());const code=Array.from({length:40},(_,i)=>'// line '+i).join('\n');return route.fulfill({contentType:'text/plain',body:'[FIXTURE] Hello guest.\n\n### File: script.js\n'+String.fromCharCode(96).repeat(3)+'js\n'+code+'\n'+String.fromCharCode(96).repeat(3)});}
        if(p==='/api/chat'){
          if (req.headers()['x-aira-owner'] !== 'guest') errors.push('missing owner guard');
          captured.push(req.postDataJSON());
          if(reply==="rate")return route.fulfill({status:429,headers:{"Retry-After":"2"},json:{error:"[DEVELOPMENT MOCK] Busy."}});
          if(reply==="failure")return route.abort("failed");
          if(reply==="cut")return route.fulfill({contentType:"text/plain",body:"[DEVELOPMENT MOCK] first part\n"+String.fromCharCode(96).repeat(3)+"html\n<h1>partial\n\n⚠ The answer was cut off: test"});
          if(reply==="format")return route.fulfill({contentType:"text/plain",body:[
            "[DEVELOPMENT MOCK] Test formatting",
            "3. Resume here", "4. Then here", "",
            "Operator | Meaning | Notes", "--- | --- | ---",
            "`a || b` | One \\| two | `$&`", "",
            "```c", "int x = 4;", "```", '<img src=x onerror="alert(1)">'
          ].join("\r\n")});
          return route.fulfill({contentType:'text/plain',body:'[DEVELOPMENT MOCK] The answer is 247.\n\n**Example** <b>plain text</b>'});
        }
        if(p.startsWith('/api/'))return route.fulfill({json:{email:null,items:[],chats:[],projects:[],data:[]}});
        return route.fulfill({body:''});
      });
      try {
        await page.context().grantPermissions(["clipboard-read","clipboard-write"]);
        await page.goto('http://localhost/chat');
        const input=page.locator('#input'), mode=page.locator('#thinkDeeper');
        await input.waitFor();
        await page.getByText('Development mock · No AI connected').waitFor();
        await mode.waitFor();
        assert.equal(await mode.getAttribute('aria-pressed'),'false');
        await mode.click();
        assert.equal(await page.locator('#reasoningMode').inputValue(),'deep');
        const box=await mode.boundingBox();
        assert(box.x>=0 && box.x+box.width<=width+1 && box.y+box.height<=825,'Thinking selector outside screen');
        assert.equal(await page.locator('#chatProvider,option[value="cross"]').count(),0);
        // Clean chat controls remain internal; only the AIRA label and requested options show.
        for (const hidden of ['#mode','#searchWrap','#openCommand','#openFeedback']) assert(!await page.locator(hidden).isVisible(), hidden+' must be hidden in chat');
        assert(await page.locator('.chat-brand-chip').isVisible());
        assert.equal((await page.locator('#chatToolsMenu summary').innerText()).trim(),'＋');
        // New default is cinematic light; preserve the complete prior
        // sky/water test in the optional light theme, without waiving either.
        const stars=page.locator('#aira-cosmic-stars');
        assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
        await page.locator('#themeToggle').click();
        assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
        assert(await stars.isVisible());
        assert(!await page.locator('.chat-sky-scene').isVisible());
        const starFrame=await stars.evaluate(e=>e.toDataURL());
        await page.waitForFunction(before=>document.getElementById('aira-cosmic-stars').toDataURL()!==before,starFrame);
        await page.locator('#themeToggle').click();
        assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
        assert(!await stars.isVisible());
        assert(await page.locator('.chat-sky-scene').isVisible());
        assert.equal(await page.locator('.chat-cloudscape').evaluate(e=>getComputedStyle(e).animationName),'aira-sky-drift');
        // CI's serverless browser can throttle wall-clock animation frames. Verify
        // the real animation is running and its keyframes interpolate at two times.
        const wave=await page.locator('.tide-front').evaluate(e=>{
          const animation=e.getAnimations()[0];
          if(!animation)return null;
          const initial=animation.playState;
          animation.pause();animation.currentTime=0;
          const first=getComputedStyle(e).transform;
          animation.currentTime=4000;
          const next=getComputedStyle(e).transform;
          animation.play();
          return {initial,first,next};
        });
        assert(wave && wave.initial==='running' && wave.first!==wave.next,'water motion must interpolate');
        await page.emulateMedia({reducedMotion:'reduce'});
        assert.equal(await page.locator('.chat-cloudscape').evaluate(e=>getComputedStyle(e).animationName),'none');
        await page.emulateMedia({reducedMotion:'no-preference'});
        await page.locator('#themeToggle').click();
        assert(!await page.locator('.chat-sky-scene').isVisible(),'sky animation must be light-theme only');
        assert(await stars.isVisible(),'cosmic stars must return on dark theme');
        await page.locator('#themeToggle').click();
        assert(await page.locator('.chat-sky-scene').isVisible());
        await page.locator('#talkMenu').click();
        assert.equal(await page.getByRole('button',{name:'Fullscreen',exact:true}).count(),0);
        for(const size of ['16 px','18 px','20 px'])assert.equal(await page.getByRole('button',{name:size,exact:true}).count(),0);
        await page.keyboard.press('Escape');
        await page.keyboard.press('Control+k');
        assert.equal(await page.locator('#commandDialog').evaluate(e=>e.open),false);
        if(width===1360 && !process.env.AIRA_CI_BROWSER)await page.screenshot({path:'/tmp/aira-sky-empty.png'});

        await page.locator('#chatToolsMenu summary').click();
        assert.equal(await page.getByRole('button',{name:'Skills & OpenJarvis',exact:true}).count(),0);
        await page.locator('.kit select[aria-label="Response style"]').selectOption('learn');
        await input.fill('Check my claim that 19 times 13 is 237.');
        await input.press('Enter');
        await page.getByText('[DEVELOPMENT MOCK] The answer is 247.',{exact:true}).last().waitFor();
        await page.locator("strong").filter({hasText:"Example"}).last().waitFor();
        assert(await page.locator(".msg.bot .bubble").getByText("<b>plain text</b>",{exact:false}).last().isVisible());
        if(width===1360 && !process.env.AIRA_CI_BROWSER)await page.screenshot({path:'/tmp/aira-sky-chat.png'});
        assert(await page.locator('#chat .msg.bot').last().evaluate(e=>e.getBoundingClientRect().width<=981),'bot message too wide');
        if(width===1360)assert(await page.locator('#chat .msg.bot').last().evaluate(e=>e.getBoundingClientRect().width>=900),'desktop answer remains too narrow');
        assert.equal(await page.locator('#chat .answer-more').count(),0);
        assert.equal(captured.length,1);
        assert.equal(captured[0].answer_size,'learn');
        assert.equal(captured[0].thinking,'deep');
        await mode.click();
        assert.equal(await page.locator('#reasoningMode').inputValue(),'auto');
        assert(!captured[0].search,'response style does not grant web access');
        await page.locator('#chatToolsMenu summary').click();
        await page.locator('.kit select[aria-label="Response style"]').selectOption('auto');
        assert.equal(legacyCalls,0);
        assert.equal(confirmations.length,0);
        assert(!('provider' in captured[0]) && !('model' in captured[0]));
        assert.deepEqual(errors,[]);
        const refine=page.locator("#chat .refine-answer").last();
        await refine.waitFor();
        for (const [label, fragment] of [["Hinglish","in Hinglish"], ["Hint only","just a hint"],
               ["Dry run","variables change"], ["Step by step","using the same example"]]) {
          await input.fill("My draft");
          await refine.selectOption({label});
          const value=await input.inputValue();
          assert(value.startsWith("My draft\n") && value.includes(fragment));
          assert.equal(captured.length,1,"choosing a draft must not send");
        }
        async function send(text, mode) {
          reply=mode;
          await input.fill(text);
          await input.press("Enter");
        }
        await send("Show me a small example", "format");
        const last=page.locator("#chat .msg.bot").last();
        await last.locator("table").waitFor();
        assert.equal(await last.locator("ol").getAttribute("start"), "3");
        assert.deepEqual(await last.locator("td").allTextContents(), ["a || b","One | two","$&"]);
        assert.equal(await last.locator("pre code").textContent(),"int x = 4;");
        assert.equal(await last.locator(".bubble img").count(),0);
        assert(await last.evaluate(n=>n.scrollWidth<=n.clientWidth+1),"response overflows viewport");
        await last.locator(".copyall").click();
        const copied=await page.evaluate(()=>navigator.clipboard.readText());
        assert(copied.includes("3. Resume here") && copied.includes("\n```c") && copied.includes("a || b"));
        const retry=page.locator("#chat .retry-response");
        await send("Explain the example", "rate");
        await retry.waitFor();
        assert(await retry.isDisabled(), "missing Retry-After cooldown");
        assert.equal(captured.length,3);
        await input.fill("Unsent next question");
        reply="success";
        await retry.click({timeout:6500});
        await last.getByText(/The answer is 247/).waitFor();
        assert.equal(captured.length,4);
        assert.deepEqual(captured[3].messages,captured[2].messages);
        assert.equal(await input.inputValue(),"Unsent next question");
        assert.equal(await page.locator("#chat [data-unsent]").count(),0);
        await send("What happens next?", "cut");
        await retry.waitFor();
        assert(await page.locator(".partial-warning").last().isVisible());
        assert.equal(await page.locator("#chat .msg.bot").last().locator(".codeblock .prev").count(),0);
        reply="success";
        await retry.click();
        await last.getByText(/The answer is 247/).waitFor();
        assert.deepEqual(captured[4].messages,captured[5].messages);
        assert.equal(await page.locator("#chat .msg.bot.error").count(),0);
        await send("This turn will fail", "failure");
        await retry.waitFor();
        const oldRetry=await retry.elementHandle();
        await send("A different question", "success");
        await last.getByText(/The answer is 247/).waitFor();
        await oldRetry.evaluate(node=>node.click());
        await refine.waitFor({state:"attached"});
        assert.equal(await retry.count(),0);
        assert.equal(captured.length,8);
        assert.equal(captured[7].messages.at(-1).content,"A different question");
        assert(!captured[7].messages.some(m=>m.content==="This turn will fail"));
        assert.equal(await page.locator("#chat .msg:not([data-unsent])").count(),10);
        await send("Naya topic, C mein loop kya hai?", "success");
        await last.getByText(/The answer is 247/).waitFor();
        assert.equal(captured[8].messages.length,1);
        assert.equal(await page.locator("#chat .msg:not([data-unsent])").count(),12);
        await input.fill("Keeping this draft");
        await last.locator(".regenerate-message").click();
        await last.locator(".turnVersions").first().waitFor();
        assert.equal(await input.inputValue(),"Keeping this draft");
        assert.deepEqual(captured[8].messages,captured[9].messages);
        assert.equal(captured.length,10);
        assert.deepEqual(errors,[]);
        assert.equal(confirmations.length,0);
        trialEnabled=true;
        await page.reload({waitUntil:'domcontentloaded',timeout:15000});
        await page.locator('#chatProviderNotice').waitFor({state:'attached'});
        await page.waitForFunction(()=>document.getElementById('chatProviderNotice').textContent.includes('fixture-model'));
        assert(!await page.locator('#chatProviderNotice').isVisible(),'provider label should not appear above composer');
        assert(!await page.locator('#guestTrialPrompt').isVisible(),'login nudge before first reply');
        const longPrompt=('Build an accessible website, design the layout and add a responsive mobile preview. '+ 'requirements '.repeat(1400)).trim();
        await input.fill(longPrompt);
        await input.press('Enter');
        await page.getByText('[FIXTURE] Hello guest.',{exact:true}).waitFor();
        await page.locator('#guestTrialPrompt').waitFor();
        assert.deepEqual(trialCalls,[{message:longPrompt}]);
        const folded=page.locator('.code-fold').last();
        await folded.waitFor();assert.equal(await folded.getAttribute('open'),null);
        assert((await folded.locator('code').textContent()).includes('// line 39'));
        await folded.locator('summary').click();assert(await folded.locator('pre').isVisible());
        assert.equal(captured.length,10);
        assert(await page.getByRole('link',{name:'Log in / Sign up free'}).isVisible());
        await input.fill('Next question');
        await input.press('Enter');
        assert.equal(trialCalls.length,1);
        assert(await page.locator('#composerSendIssue').isVisible());
        assert.equal(await input.inputValue(),"Next question");
        await page.reload({waitUntil:'domcontentloaded',timeout:15000});
        await page.locator('#guestTrialPrompt').waitFor();
        assert.deepEqual(errors,[]);
        await page.evaluate(()=>location.hash="#/home");
        await page.locator("#view-home").waitFor();
        assert(await page.locator("#view-home").evaluate(e=>getComputedStyle(document.body,"::before").backgroundImage.includes("aira-valley-poster")));
        await page.locator("#themeToggle").click();
        assert(!await page.locator("#view-home").evaluate(e=>getComputedStyle(e).backgroundImage.includes("rgb(234, 247, 255)")));
        assert(await stars.isVisible(),'dashboard must share cosmic sky when dark');
        await page.locator("#themeToggle").click();
        assert(!await stars.isVisible());
        console.log('CUSTOM_UI PASS',width,'compact actions, wide chat, long code, guest trial and dashboard');
      } catch(e) {
        console.error('CUSTOM_UI FAIL',width,e.message.slice(0,175),'dialogs',confirmations,'API calls',captured.length,'errors',errors.slice(0,3));
        throw e;
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
}
run().catch(e=>{console.error('BRAIN_BROWSER',String(e).split('\n').filter(x=>!x.includes('<launching>') && !x.includes('--disable-')).join(' ').slice(0,700));process.exitCode=1;});
