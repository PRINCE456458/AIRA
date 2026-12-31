// Local isolated SQLite only. No model or paid API calls; verifies editable prompts, progress and permissions.
const {chromium}=require('playwright-core');const assert=require('node:assert/strict');
const origin=process.env.SPACE_TEST_ORIGIN;
if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('Use isolated local workspace server');
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:['--no-sandbox']};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve('@sparticuz/chromium'))).default;launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!['--disable-web-security','--allow-running-insecure-content','--single-process'].includes(a))};}
 const browser=await chromium.launch(launch),errors=[];
 try{
 const ctx=await browser.newContext({viewport:{width:1360,height:900},serviceWorkers:'block'}),other=await browser.newContext({viewport:{width:375,height:820},serviceWorkers:'block'});
 async function post(c,path,data){const r=await c.request.post(origin+path,{data,headers:{Origin:origin}});assert(r.ok(),path+' '+r.status()+': '+await r.text());return r.json()}
 const suffix=Date.now();await post(ctx,'/api/signup',{email:'roadmap-'+suffix+'@example.invalid',password:'ExamplePassword123!'});await post(other,'/api/signup',{email:'roadmap2-'+suffix+'@example.invalid',password:'ExamplePassword123!'});
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/chat#/study');
 await page.getByRole('heading',{name:'AI Developer Roadmap',exact:true}).waitFor();
 await page.getByText('0 of 8 stages complete',{exact:true}).waitFor();
 assert.equal(await page.locator('.dev-roadmap-stage').count(),8);
 await page.getByRole('button',{name:'Start learning',exact:true}).waitFor(); // original tutor retained
 const first=page.locator('.dev-roadmap-stage').first();await first.locator('summary').click();
 await first.getByText('What a model learns',{exact:false}).waitFor();
 await first.getByRole('button',{name:'Add to my study tracker'}).click();
 await first.getByText('In progress',{exact:true}).waitFor();
 await first.getByRole('button',{name:'Mark complete'}).click();
 await page.getByText('1 of 8 stages complete',{exact:true}).waitFor();
 const board=await (await ctx.request.get(origin+'/api/study/topics')).json();
 const topic=board.topics.find(t=>t.subject==='AI Developer Roadmap');assert(topic?.done);
 const patch=await other.request.patch(origin+'/api/study/topics/'+topic.id,{data:{revision:topic.revision,done:false},headers:{Origin:origin}});assert.equal(patch.status(),404);
 await page.reload();await page.getByText('1 of 8 stages complete',{exact:true}).waitFor();
 await first.locator('summary').click();await first.getByRole('button',{name:'Mark incomplete'}).click();
 await page.getByText('0 of 8 stages complete',{exact:true}).waitFor();
 const app=page.locator('.dev-roadmap-stage').nth(5);await app.locator('summary').click();
 await app.getByRole('combobox',{name:'AI app idea'}).selectOption('AI tutor');
 await app.getByRole('button',{name:'Learn with AIRA'}).click();
 await page.locator('#input').waitFor();assert((await page.locator('#input').inputValue()).includes('My selected idea: AI tutor'));
 await page.goto(origin+'/chat#/study');await page.getByRole('heading',{name:'AI Developer Roadmap',exact:true}).waitFor();
 await page.setViewportSize({width:375,height:820});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.locator('.dev-roadmap-stage').last().locator('summary').click();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const otherPage=await other.newPage();await otherPage.goto(origin+'/chat#/study');await otherPage.getByText('0 of 8 stages complete',{exact:true}).waitFor();
 const otherBoard=await (await other.request.get(origin+'/api/study/topics')).json();assert(!otherBoard.topics.length);
 assert.equal(errors.length,0,errors.join('\n'));console.log('PASS AI Developer Roadmap 8 stages, existing tutor, account-isolated persistent study progress, mark complete/incomplete, editable prompt handoff, mobile fit.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
