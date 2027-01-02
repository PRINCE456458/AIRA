const assert=require('node:assert/strict'); const {chromium}=require('playwright-core');
const origin=process.env.AIRA_TEST_BASE;if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('Isolated local server required');
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:['--no-sandbox']};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve('@sparticuz/chromium'))).default;launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!['--disable-web-security','--allow-running-insecure-content','--single-process'].includes(a))}}
 const browser=await chromium.launch(launch);
 try {
 for(const [width,height] of [[1360,850],[820,1100],[390,844],[360,640]]){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});let errors=[];page.on('pageerror',e=>errors.push(e.message));
  if(width<1360)await page.addInitScript(()=>{const old=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){if(t.startsWith('webgl'))return null;return old.call(this,t,...a)}});
  await page.goto(origin+'/');await page.waitForFunction(()=>Number(document.documentElement.dataset.frame)>2);
  const mobile=width/height<.9;
  if(mobile)await page.locator('#menu summary').click();
  await page.getByRole('link',{name:'AIRA Apps',exact:true}).filter({visible:true}).click();
  const dlg=page.getByRole('dialog',{name:'AIRA Apps'});await dlg.waitFor();
  const links=dlg.locator('.aira-app-item');assert.equal(await links.count(),6);
  assert.deepEqual(await links.evaluateAll(els=>els.map(e=>e.getAttribute('href'))),['/chat','/ecosystem/aira-2','/ecosystem/director','/ecosystem/study-planner','/ecosystem/agents','/ecosystem/ceo']);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert(await dlg.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  const f=Number(await page.locator('html').getAttribute('data-frame'));
  await page.waitForFunction(f=>Number(document.documentElement.dataset.frame)>f,f,{timeout:12000});
  if(width===1360||width===390)await page.screenshot({path:'/tmp/aira-ecosystem-'+width+'.png'});
  await page.keyboard.press('Escape');await dlg.waitFor({state:'hidden'});assert(await page.getByRole('button',{name:'Ride the wave'}).isVisible());
  if(mobile)await page.locator('#menu summary').click();
  await page.getByRole('link',{name:'AIRA Apps',exact:true}).filter({visible:true}).click();await dlg.waitFor();await dlg.getByRole('button',{name:'Close AIRA Apps'}).click();await dlg.waitFor({state:'hidden'});
  await page.goto(origin+'/ecosystem');assert.equal(await page.locator('.aira-app-item').count(),6);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
  console.log('AIRA ECOSYSTEM PASS',width,'six routes, open/close, ongoing motion, standalone fallback');await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
