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
    for(const width of [1360,390]) {
      const page = await browser.newPage({viewport:{width,height:824},serviceWorkers:'block'});
      const captured=[], confirmations=[], errors=[];
      let legacyCalls=0;
      page.setDefaultTimeout(4800);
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
        if(p==='/api/config')return route.fulfill({json:{chatMode:'development-mock',features:{search:true},modes:[{id:'aira',label:'AIRA'},{id:'dot',label:'DOT'}],models:[]}});
        if(p==='/api/chat-models')legacyCalls++;
        if(p==='/api/chat'){
          if (req.headers()['x-aira-owner'] !== 'guest') errors.push('missing owner guard');
          captured.push(req.postDataJSON());
          return route.fulfill({contentType:'text/plain',body:'[DEVELOPMENT MOCK] The answer is 247.\n\n**Example** <b>plain text</b>'});
        }
        if(p.startsWith('/api/'))return route.fulfill({json:{email:null,items:[],chats:[],projects:[],data:[]}});
        return route.fulfill({body:''});
      });
      try {
        await page.goto('http://localhost/chat');
        const input=page.locator('#input'), mode=page.locator('#reasoningMode');
        await input.waitFor();
        await page.getByText('Development mock · No AI connected').waitFor();
        await mode.waitFor();
        const box=await mode.boundingBox();
        assert(box.x>=0 && box.x+box.width<=width+1 && box.y+box.height<=825,'Thinking selector outside screen');
        assert.equal(await page.locator('#chatProvider,option[value="cross"]').count(),0);
        await input.fill('Check my claim that 19 times 13 is 237.');
        await input.press('Enter');
        await page.getByText('[DEVELOPMENT MOCK] The answer is 247.',{exact:true}).last().waitFor();
        await page.locator("strong").filter({hasText:"Example"}).last().waitFor();
        assert(await page.getByText("<b>plain text</b>",{exact:false}).last().isVisible());
        assert.equal(captured.length,1);
        assert.equal(legacyCalls,0);
        assert.equal(confirmations.length,0);
        assert(!('provider' in captured[0]) && !('model' in captured[0]));
        assert.deepEqual(errors,[]);
        console.log('CUSTOM_UI PASS',width,'no picker or legacy requests, one response');
      } catch(e) {
        console.error('CUSTOM_UI FAIL',width,e.message.slice(0,175),'dialogs',confirmations,'API calls',captured.length,'errors',errors.slice(0,3));
        throw e;
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
}
run().catch(e=>{console.error('BRAIN_BROWSER',String(e).split('\n').filter(x=>!x.includes('<launching>') && !x.includes('--disable-')).join(' ').slice(0,700));process.exitCode=1;});
