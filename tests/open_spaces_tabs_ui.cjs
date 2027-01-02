/* Real browser regression against a fresh local SQLite account. */
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const origin=process.env.SPACE_TEST_ORIGIN;
if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('Use isolated local server');
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:['--no-sandbox']};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve('@sparticuz/chromium'))).default;launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!['--disable-web-security','--allow-running-insecure-content','--single-process'].includes(a))}}
 const browser=await chromium.launch(launch);
 const errors=[];
 try{
 const ctx=await browser.newContext({viewport:{width:1360,height:900},serviceWorkers:'block'}),page=await ctx.newPage();
 page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
 const req=ctx.request,suffix=Date.now();
 const post=async(path,data,rq=req)=>{const r=await rq.post(origin+path,{data});assert(r.ok(),await r.text());return r.json()};
 await post('/api/signup',{email:'tabs-'+suffix+'@example.invalid',password:'ExamplePassword123!'});
 const one=await post('/api/spaces',{name:'Tab Workspace One',privacy:'Private',memory:true});
 const two=await post('/api/spaces',{name:'Tab Workspace Two',privacy:'Private',memory:true});
 const f1=await post('/api/spaces/'+one.id,{op:'create',kind:'Page',name:'First outline',body:'<h1>Intro</h1><p>old body</p><h2>Next chapter</h2><h3>Details</h3><h4>Conclusion</h4>'});
 const f2=await post('/api/spaces/'+one.id,{op:'create',kind:'Document',name:'Second document',body:'<p>Second body</p>'});
 const otherFile=await post('/api/spaces/'+two.id,{op:'create',kind:'Page',name:'Outside Space',body:'<p>Do not leak</p>'});
 const read=async(id,s=one.id)=>{const r=await req.get(origin+'/api/spaces/'+s);assert(r.ok());return (await r.json()).space.items[id]};
 await page.goto(origin+'/spaces?space='+one.id+'&item='+f1.id);
 const paper=page.locator('.paper');await paper.waitFor();
 const tabs=page.getByRole('group',{name:'Open files'});
 await tabs.getByRole('button',{name:'First outline',exact:true}).waitFor();
 await page.getByText('Document outline',{exact:true}).click();
 const heading=page.getByRole('button',{name:'Jump to heading 2: Next chapter'});await heading.click();
 assert.equal(await page.evaluate(()=>window.getSelection().anchorNode?.textContent),'Next chapter');
 // Existing document body can be edited and a new heading appears in the outline.
 await paper.evaluate(el=>{el.insertAdjacentHTML('beforeend','<h2>New draft chapter</h2><p>Autosave before switch</p>');el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}))});
 await page.getByRole('button',{name:'Jump to heading 5: New draft chapter'}).waitFor();
 await page.getByRole('navigation',{name:'Space navigation'}).getByRole('button',{name:'Second document',exact:true}).click();
 await tabs.getByRole('button',{name:'Second document',exact:true}).waitFor();
 assert.equal(await tabs.getByRole('button',{name:'Second document',exact:true}).getAttribute('aria-pressed'),'true');
 assert((await read(f1.id)).body.includes('Autosave before switch'));
 // A failed autosave must block tab navigation and retain the current editor.
 await paper.evaluate(el=>{el.insertAdjacentHTML('beforeend','<p>Recover this failed draft</p>');el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}))});
 const rejectSave=route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Fixture save unavailable'})});
 await page.route(origin+'/api/spaces/'+one.id,rejectSave);
 await tabs.getByRole('button',{name:'First outline',exact:true}).click();
 await page.getByText('Save failed',{exact:true}).waitFor();
 assert((await paper.innerText()).includes('Recover this failed draft'));
 assert.equal(await tabs.getByRole('button',{name:'Second document',exact:true}).getAttribute('aria-pressed'),'true');
 await page.unroute(origin+'/api/spaces/'+one.id,rejectSave);

 await paper.evaluate(el=>{el.__instanceSentinel=true;el.insertAdjacentHTML('beforeend','<p>Active unsaved text</p>');el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}))});
 await tabs.getByRole('button',{name:'Close First outline tab'}).click();
 assert.equal(await paper.evaluate(el=>el.__instanceSentinel),true,'Closing inactive tab must not replace active editor');
 assert((await paper.innerText()).includes('Active unsaved text'));
 await tabs.getByRole('button',{name:'Close Second document tab'}).click();
 await page.locator('.hub-items').waitFor();
 assert((await read(f2.id)).body.includes('Active unsaved text'));
 // Reopen another two tabs then change Space.
 await page.getByRole('navigation',{name:'Space navigation'}).getByRole('button',{name:'First outline',exact:true}).click();
 await page.getByRole('navigation',{name:'Space navigation'}).getByRole('button',{name:'Second document',exact:true}).click();
 await tabs.getByRole('button',{name:'Second document',exact:true}).waitFor();
 const otherSpace=page.getByRole('navigation',{name:'Space navigation'}).getByRole('button',{name:/^📂 Tab Workspace Two$/});await otherSpace.click();
 await page.getByText('Tab Workspace Two',{exact:true}).first().waitFor();
 await page.getByRole('navigation',{name:'Space navigation'}).getByRole('button',{name:'Outside Space',exact:true}).click();
 await tabs.getByRole('button',{name:'Outside Space',exact:true}).waitFor();
 assert.equal(await tabs.getByRole('button',{name:'First outline',exact:true}).count(),0);
 assert.equal(await tabs.getByRole('button',{name:'Second document',exact:true}).count(),0);
 // Account isolation: forged direct URL cannot expose the previous account's files.
 const isolated=await browser.newContext({viewport:{width:390,height:820},serviceWorkers:'block'});
 await post('/api/signup',{email:'tabs-other-'+suffix+'@example.invalid',password:'ExamplePassword123!'},isolated.request);
 const forbidden=await isolated.request.get(origin+'/api/spaces/'+one.id);assert.equal(forbidden.status(),404);
 const denied=await isolated.newPage();await denied.goto(origin+'/spaces?space='+one.id+'&item='+f1.id);
 await denied.getByText('Could not open space',{exact:true}).waitFor();assert.equal(await denied.locator('.open-file-tabs').count(),0);
 // Mobile tab controls stay tappable without expanding the page viewport.
 await page.setViewportSize({width:390,height:820});await page.getByRole('button',{name:'Toggle navigation'}).click();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.getByRole('button',{name:'Toggle navigation'}).click();
 await tabs.getByRole('button',{name:'Close Outside Space tab'}).click();await page.locator('.hub-items').waitFor();
 // Auth loss removes previous tabs from the DOM; no hidden stale document labels.
 await page.getByRole('button',{name:'Toggle navigation'}).click();
 await page.getByRole('navigation',{name:'Space navigation'}).getByRole('button',{name:'Outside Space',exact:true}).click();
 await tabs.getByRole('button',{name:'Outside Space',exact:true}).waitFor();
 await page.route(origin+'/api/spaces/'+two.id+'/presence',route=>route.fulfill({status:401,contentType:'application/json',body:'{"error":"Fixture session expired"}'}));
 await page.getByText('Sign in to open Spaces',{exact:true}).waitFor();
 assert.equal(await page.locator('.open-file-tabs').count(),0);assert.equal(await page.locator('.paper').count(),0);

 assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS Spaces tabs and outline, save before switch/active close, inactive draft preserved, Space/account isolation and mobile.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
