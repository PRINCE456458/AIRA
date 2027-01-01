// Run against an isolated local AIRA database. No provider requests.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const origin=process.env.SPACE_TEST_ORIGIN;
if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('Use isolated local server via SPACE_TEST_ORIGIN');
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:['--no-sandbox']};
 if(process.env.AIRA_CI_BROWSER){
   const binary=(await import(require.resolve('@sparticuz/chromium'))).default;
   launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!['--disable-web-security','--allow-running-insecure-content','--single-process'].includes(a))};
 }
 const browser=await chromium.launch(launch);
 const errors=[];
 try{
  const context=await browser.newContext({viewport:{width:1370,height:920},serviceWorkers:'block'});
  const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
  const suffix=Date.now(),email='hub-'+suffix+'@example.invalid',otherEmail='hub2-'+suffix+'@example.invalid';
  const post=async(path,data,req=context.request)=>{
   const r=await req.post(origin+path,{data});assert(r.ok(),path+': '+r.status()+' '+await r.text());return r.json()
  };
  await post('/api/signup',{email,password:'ExamplePassword123!'});
  const own=await post('/api/spaces',{name:'Workspace One',privacy:'Private',memory:true});
  const second=await post('/api/spaces',{name:'Workspace Two',privacy:'Private',memory:true});
  const sid=own.id;
  await post('/api/spaces/'+second.id,{op:'create',kind:'Page',name:'Quarterly roadmap',body:'<p>Sample</p>'});
  const removed=await post('/api/spaces/'+sid,{op:'create',kind:'Document',name:'Deleted draft',body:'<p>Sample</p>'});
  await post('/api/spaces/'+sid,{op:'trash',id:removed.id});
  const other=await browser.newContext({viewport:{width:375,height:820},serviceWorkers:'block'});
  await post('/api/signup',{email:otherEmail,password:'ExamplePassword123!'},other.request);
  const shared=await post('/api/spaces',{name:'Shared collaboration',privacy:'Invite only',memory:true},other.request);
  await post('/api/spaces/'+shared.id,{op:'create',kind:'Sheet',name:'Team budget',body:'[{"name":"Sheet 1","rows":[["Budget","100"]]}]'},other.request);
  await post('/api/spaces/'+shared.id,{op:'member',email,role:'Viewer'},other.request);
  const isolated=await post('/api/spaces',{name:'Other account private',privacy:'Private',memory:true},other.request);
  await post('/api/spaces/'+isolated.id,{op:'create',kind:'Page',name:'Other account secret',body:'<p>Private</p>'},other.request);
  await page.goto(origin+'/spaces?space='+sid);
  await page.locator('.hub-template').first().waitFor();
  assert.equal(await page.locator('.hub-template').count(),3);
  await page.locator('.hub-template').filter({hasText:'To-do list'}).click();
  await page.locator('dialog input').fill('My weekly tasks');await page.locator('dialog .primary').click();
  await page.locator('.editor .paper').waitFor();assert.equal(await page.locator('.paper input[type=checkbox]').count(),3);
  await page.getByRole('button',{name:'Back to files',exact:true}).click();
  await page.locator('.hub-search').fill('Quarterly roadmap');
  await page.locator('.hub-items').getByText('Quarterly roadmap',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Grid view'}).click();
  assert(await page.locator('.hub-grid').count());
  await page.locator('.hub-items').getByText('Quarterly roadmap',{exact:true}).click();await page.locator('.editor .paper').waitFor();
  assert(page.url().includes(second.id));
  await page.getByRole('button',{name:'Back to files',exact:true}).click();
  await page.getByRole('button',{name:'Meetings',exact:true}).click();await page.getByText('No meeting notes yet',{exact:true}).waitFor();
  await page.locator('.hub-create-slot').getByRole('button',{name:'Create meeting notes',exact:true}).click();
  await page.locator('dialog input').fill('Planning sync');
  await page.locator('dialog .primary').click();await page.locator('.editor .paper').waitFor();
  await page.getByRole('button',{name:'Back to files',exact:true}).click();
  await page.getByRole('button',{name:'Meetings',exact:true}).click();
  await page.locator('.hub-items').getByText('Planning sync',{exact:true}).waitFor();
  await page.getByRole('button',{name:'All',exact:true}).click();
  await page.locator('select[aria-label="Item visibility"]').selectOption('Shared with you');
  await page.locator('.hub-items').getByText('Team budget',{exact:true}).waitFor();
  assert.equal(await page.locator('.hub-items').getByText('My weekly tasks',{exact:true}).count(),0);
  await page.locator('select[aria-label="Item visibility"]').selectOption('Trash');
  await page.locator('.hub-items').getByText('Deleted draft',{exact:true}).waitFor();
  await page.locator('select[aria-label="Item visibility"]').selectOption('All');
  await page.locator('.hub-search').fill('Other account secret');
  await page.getByText('No matching items',{exact:true}).waitFor();
  assert.equal(await page.locator('.hub-items').getByText('Other account secret',{exact:true}).count(),0);
  await page.locator('.hub-search').fill('');
  await page.getByRole('button',{name:'Notifications',exact:true}).click();
  await page.getByText('Notifications · Workspace Two',{exact:true}).waitFor();await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.setViewportSize({width:375,height:820});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  // Desktop-to-phone resize must retain fixed drawers and a clickable main grid.
  const nav=page.getByRole('navigation',{name:'Space navigation'});
  const aside=page.getByRole('complementary',{name:'Space assistant'});
  for(const [name,panel] of [['Toggle navigation',nav],['Toggle assistant',aside]]){
   await page.getByRole('button',{name,exact:true}).click();
   await panel.waitFor({state:'visible'});
   assert.equal(await panel.evaluate(el=>getComputedStyle(el).position),'fixed');
   assert(await panel.evaluate(el=>{
    const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+Math.min(35,r.height/2));
    return !!hit&&el.contains(hit)
   }),name+' drawer must be above veil');
   await page.getByRole('button',{name,exact:true}).click();
   await panel.waitFor({state:'hidden'});
  }

  await page.getByRole('button',{name:'Images',exact:true}).click();await page.getByText('No images yet',{exact:true}).waitFor();
  const upload=await context.request.post(origin+'/api/spaces/'+second.id+'/upload',{multipart:{
   parent:'',file:{name:'Test artifact.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgaPgPAAIDAYAkYfWXAAAAAElFTkSuQmCC','base64')}
  }});
  assert(upload.ok(),await upload.text());
  await page.getByRole('button',{name:'Refresh items'}).click();
  await page.locator('.hub-items').getByText('Test artifact.png',{exact:true}).waitFor();
  const thumbnail=page.locator('.hub-items img[alt="Test artifact.png"]');await thumbnail.waitFor();
  assert((await thumbnail.getAttribute('src')).startsWith('/api/spaces/'+second.id+'/file/'));
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS Spaces Hub templates, cross-space inventory, search, list/grid, meeting notes, notifications, sharing/trash and denied other-account data, responsive mobile.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
