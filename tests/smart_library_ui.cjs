// Isolated SQLite account, plus synthetic sourced research fixture. No paid or live provider calls.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const origin=process.env.SPACE_TEST_ORIGIN;
if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('Use isolated local workspace server');
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:['--no-sandbox']};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve('@sparticuz/chromium'))).default;launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!['--disable-web-security','--allow-running-insecure-content','--single-process'].includes(a))};}
 const browser=await chromium.launch(launch);const errors=[];
 try{
  const context=await browser.newContext({viewport:{width:1360,height:900},serviceWorkers:'block'});
  const other=await browser.newContext({viewport:{width:375,height:820},serviceWorkers:'block'});
  const suffix=Date.now();
  async function post(ctx,path,data){const r=await ctx.request.post(origin+path,{data,headers:{Origin:origin}});assert(r.ok(),path+' '+r.status()+' '+await r.text());return r.json()}
  await post(context,'/api/signup',{email:'lib-'+suffix+'@example.invalid',password:'ExamplePassword123!'});
  await post(other,'/api/signup',{email:'lib2-'+suffix+'@example.invalid',password:'ExamplePassword123!'});
  const note=await post(context,'/api/items',{kind:'note',title:'Private learner note',body:'My own note'});
  const secret=await post(other,'/api/items',{kind:'note',title:'Other account note',body:'Other private content'});
  assert.equal((await context.request.get(origin+'/api/items/'+secret.id)).status(),404);
  await post(context,'/api/study/topics',{subject:'Maths',topic:'Series',question:'What is 1+1?',answer:'2',hint:'',notes:''});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/config',async route=>{const r=await route.fetch();const d=await r.json();d.features.search=true;d.features.imageGen=false;await route.fulfill({response:r,json:d})});
  let queries=[];
  await page.route('**/api/research',async route=>{const q=route.request().postDataJSON();queries.push(q.query);await route.fulfill({json:{answer:'Synthetic answer [1]',sources:[{title:'Fixture source',url:'https://example.org/research',body:'Fixture snippet'}]}})});
  await page.goto(origin+'/library');await page.getByRole('heading',{name:'Smart Library',exact:true}).waitFor();
  await page.locator('.libitem').getByText('Private learner note',{exact:true}).waitFor();
  assert.equal(await page.getByText('Other account note',{exact:true}).count(),0);
  await page.locator('.libitem').getByText('Private learner note',{exact:true}).click();
  await page.getByRole('button',{name:'Toggle favorite'}).click();
  await page.getByText('Added to favorites',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Favorites',exact:true}).click();
  await page.locator('.libitem').getByText('Private learner note',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Discover',exact:true}).click();
  await page.getByPlaceholder('e.g. beginner books on machine learning').fill('machine learning');
  await page.getByRole('button',{name:'Discover resources'}).click();
  await page.getByRole('link',{name:'Fixture source'}).waitFor();assert(queries[0].includes('machine learning'));
  await page.getByRole('button',{name:'Research assistant',exact:true}).click();
  await page.getByPlaceholder('e.g. What are the benefits of retrieval-augmented generation?').fill('हिंदी में मशीन लर्निंग');
  await page.getByRole('button',{name:'Research with sources'}).click();
  await page.getByRole('link',{name:'Fixture source'}).waitFor();assert(queries[1].includes('हिंदी'));
  await page.getByRole('button',{name:'Learning paths',exact:true}).click();
  await page.getByText('0/1 topics complete',{exact:true}).waitFor();
  await page.getByPlaceholder('e.g. learn Python for AI').fill('Python');
  await page.getByPlaceholder('What felt difficult? What have you learned already?').fill('Loops were hard');
  await page.getByRole('button',{name:'Draft my learning path'}).click();
  await page.locator('#input').waitFor();assert((await page.locator('#input').inputValue()).includes('Loops were hard'));
  assert((await page.locator('#input').inputValue()).includes('0/1 topics complete'));
  await page.goto(origin+'/library');
  await page.getByRole('button',{name:'Creative studio',exact:true}).click();
  await page.getByText('Image generation is unavailable until configured.',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Open-source AI',exact:true}).click();
  assert.equal(await page.locator('.smart-resource').count(),6);
  assert.equal(await page.locator('.smart-resource').first().getByRole('link').getAttribute('href'),'https://docs.pytorch.org/tutorials/beginner/basics/intro');
  await page.setViewportSize({width:375,height:820});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.getByRole('button',{name:'Learning paths',exact:true}).click();await page.getByText('0/1 topics complete',{exact:true}).waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const op=await other.newPage();await op.goto(origin+'/library');await op.locator('.libitem').getByText('Other account note',{exact:true}).waitFor();assert.equal(await op.getByText('Private learner note',{exact:true}).count(),0);
  assert.equal((await other.request.get(origin+'/api/items/'+note.id)).status(),404);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS Smart Library 5 sections, real private saved item and favorite, actual study progress, multilingual sourced research fixture, draft handoff, official guides, mobile fit, cross-account denial.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
