// Isolated browser fixture; does not call live providers or write a real user's tasks.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const launch={executablePath:process.env.AIRA_CHROME||undefined,args:['--no-sandbox']};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve('@sparticuz/chromium'))).default;launch.executablePath=await binary.executablePath();launch.args=binary.args.filter(a=>!['--disable-web-security','--allow-running-insecure-content','--single-process'].includes(a));}
 const browser=await chromium.launch(launch);
 try{
  const page=await browser.newPage({viewport:{width:1200,height:850},serviceWorkers:'block'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setContent('<main id="box"><section id="legacy">Existing Wishlist</section></main>');
  await page.addStyleTag({path:path.join(__dirname,'../public/static/shopping-research.css')});
  await page.addScriptTag({path:path.join(__dirname,'../public/static/shopping-research.js')});
  await page.evaluate(()=>{
   window.calls=[];window.saved=[];window.active=true;
   window.AiraKit={features:()=>({search:!window.off}),call:async(url,method,body)=>{window.calls.push({url,method,body});if(url==='/api/tasks')return {ok:true,data:{task:{id:'mock'}}};if(window.fail)return {ok:false,data:{error:'Fixture research unavailable'}};return {ok:true,data:{answer:'Cited fixture [1]. <img src=x onerror="window.bad=true">',sources:[{title:'Seller fixture',url:'https://example.com/product',body:'Fixture evidence',date:'Fixture date'},{title:'Bad URL',url:'javascript:alert(1)'}],citation_check:{invalid:[5]}}};}};
   window.AiraShoppingResearch.mount(document.querySelector('#box'),{active:()=>window.active,saveLink:async s=>window.saved.push(s)});
  });
  await page.getByText('Existing Wishlist',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Compatibility checker',exact:true}).click();assert.equal(await page.getByRole('button',{name:'Compatibility checker'}).getAttribute('aria-pressed'),'true');
  await page.getByLabel('Product or category').fill('RAM');await page.getByLabel('Budget and currency').fill('INR 3000');await page.getByLabel('Region or delivery location').fill('India');await page.getByLabel('Must-have features / compatibility').fill('DDR4 ThinkPad T480');
  await page.getByRole('button',{name:'Research with sources'}).click();await page.getByRole('link',{name:'[1] Seller fixture'}).waitFor();
  assert.equal(await page.getByRole('link',{name:'Bad URL'}).count(),0);assert.equal(await page.locator('.sr-answer img').count(),0);assert.equal(await page.evaluate(()=>window.bad),undefined);
  assert((await page.evaluate(()=>window.calls[0].body.query)).includes('DDR4 ThinkPad T480'));await page.getByText('Unverified reference numbers: 5.').waitFor();
  await page.getByRole('button',{name:'Save link'}).click();assert.equal(await page.evaluate(()=>window.saved[0].url),'https://example.com/product');
  await page.evaluate(()=>window.fail=true);await page.getByRole('button',{name:'Research with sources'}).click();await page.getByText('Fixture research unavailable').waitFor();
  await page.evaluate(()=>window.off=true);await page.getByRole('button',{name:'Research with sources'}).click();await page.getByText('Web search is not configured.',{exact:false}).waitFor();assert.equal(await page.evaluate(()=>window.calls.length),2);
  for(const [name,price,curr] of [['A','2100','INR'],['B','1800','INR']]){await page.getByLabel('Product name',{exact:true}).fill(name);await page.getByLabel('Quoted price').fill(price);await page.getByLabel('Currency',{exact:true}).fill(curr);await page.getByRole('button',{name:'Add quote'}).click();}
  await page.getByText('Lowest entered price',{exact:false}).waitFor();assert((await page.getByText('Lowest entered price',{exact:false}).textContent()).includes('1,800'));
  await page.getByLabel('Product name',{exact:true}).fill('C');await page.getByLabel('Quoted price').fill('20');await page.getByLabel('Currency',{exact:true}).fill('USD');await page.getByRole('button',{name:'Add quote'}).click();await page.getByText('Different currencies cannot be ranked',{exact:false}).waitFor();assert.equal(await page.getByText('Lowest entered price',{exact:false}).count(),0);
  await page.getByLabel('Product to check').fill('Phone');await page.getByLabel('Date and time').fill('2090-01-01T10:00');page.once('dialog',d=>d.dismiss());await page.getByRole('button',{name:'Create check reminder'}).click();assert.equal(await page.evaluate(()=>window.calls.length),2);
  page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Create check reminder'}).click();await page.getByText('Check reminder added.',{exact:false}).waitFor();assert.equal(await page.evaluate(()=>window.calls[2].body.kind),'reminder');
  await page.setViewportSize({width:360,height:800});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
  console.log('PASS Shopping Research fixture: legacy UI preserved; cited/sanitized results and error states, query preferences, user quote ranking (same currency only), confirmed manual reminder and 360px layout.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
