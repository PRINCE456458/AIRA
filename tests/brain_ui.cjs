// Real browser, synthetic API responses. No deployment, cookies, or external navigation required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright-core');

async function run(){
  let launch = {};
  if(process.env.AIRA_CI_BROWSER) {
    const binary = (await import(require.resolve('@sparticuz/chromium'))).default;
    launch = {executablePath:await binary.executablePath(),args:binary.args.filter(arg=>arg!=="--single-process")};
  }
  const browser = await chromium.launch(launch);
  try {
    for(const width of [1360,390]) {
      const page = await browser.newPage({viewport:{width,height:824},serviceWorkers:'block'});
      const captured=[], confirmations=[], errors=[];
      let accept=false, review='single';
      page.setDefaultTimeout(4800);
      page.on('pageerror',e=>errors.push(e.message.slice(0,90)));
      page.on('dialog',async dialog=>{
        confirmations.push(dialog.type());
        if(accept)await dialog.accept(); else await dialog.dismiss();
      });
      await page.route('**/*',async route=>{
        const req=route.request(), url=new URL(req.url()), p=url.pathname;
        if(url.origin!=='http://localhost')return route.abort();
        if(p==='/chat')return route.fulfill({contentType:'text/html',body:fs.readFileSync('pages/index.html','utf8').replaceAll('__ORIGIN__',url.origin)});
        if(/^\/static\/[a-zA-Z0-9_.-]+$/.test(p)&&fs.existsSync('public'+p))
          return route.fulfill({path:path.resolve('public'+p)});
        if(p==='/api/config')return route.fulfill({json:{features:{search:true},modes:[{id:'aira',label:'AIRA'},{id:'dot',label:'DOT'}],models:[]}});
        if(p==='/api/chat'){
          captured.push(req.postDataJSON());
          return route.fulfill({contentType:'text/plain',body:'The answer is 247.',headers:{'X-Aira-Check-Result':review,'X-Aira-Review':'planned'}});
        }
        if(p.startsWith('/api/'))return route.fulfill({json:{email:null,items:[],chats:[],projects:[],data:[]}});
        return route.fulfill({body:''});
      });
      try {
        await page.goto('http://localhost/chat');
        const input=page.locator('#input'), mode=page.locator('#reasoningMode');
        await input.waitFor();
        await mode.waitFor();
        const box=await mode.boundingBox();
        assert(box.x>=0 && box.x+box.width<=width+1 && box.y+box.height<=825,'Thinking selector outside screen');
        await mode.selectOption('cross');
        const question='Check my claim that 19 times 13 is 237.';
        await input.fill(question);
        await input.press('Enter');
        await page.waitForTimeout(200);
        assert.deepEqual(confirmations,['confirm']);
        assert.equal(captured.length,0);
        assert.equal(await input.inputValue(),question);
        accept=true;
        await input.press('Enter');
        await page.getByText('Single-model review only',{exact:true}).last().waitFor();
        assert.equal(await mode.inputValue(),'auto');
        assert.equal(captured[0].thinking,'cross');
        await input.fill('Hi');
        await input.press('Enter');
        await page.locator('.msg.bot .bubble').filter({hasText:'The answer is 247.'}).nth(1).waitFor();
        assert.equal(captured[1].thinking,'auto');
        assert.deepEqual(confirmations,['confirm','confirm']);
        for (const [result,label] of [['independent','Reviewed by a second provider'],['not-run','Second review unavailable']]){
          review=result;
          await mode.selectOption('cross');
          await input.fill(question);
          await input.press('Enter');
          await page.getByText(label,{exact:true}).last().waitFor();
          assert.equal(await mode.inputValue(),'auto');
          assert.equal(captured.at(-1).thinking,'cross');
        }
        assert.equal(captured.length,4);
        assert.equal(confirmations.length,4);
        assert.deepEqual(errors,[]);
        console.log('BRAIN_UI PASS',width,'cancel, consent, single, independent, unavailable, auto reset');
      } catch(e) {
        console.error('BRAIN_UI FAIL',width,e.message.slice(0,175),'dialogs',confirmations,'API calls',captured.length,'errors',errors.slice(0,3));
        throw e;
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
}
run().catch(e=>{console.error('BRAIN_BROWSER',String(e).split('\n').filter(x=>!x.includes('<launching>') && !x.includes('--disable-')).join(' ').slice(0,700));process.exitCode=1;});
