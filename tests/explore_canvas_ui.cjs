// Offline browser fixture; no inference or external actions.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:['--no-sandbox']};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve('@sparticuz/chromium'))).default;launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!['--disable-web-security','--allow-running-insecure-content','--single-process'].includes(a))};}
 const browser=await chromium.launch(launch);
 try{
 for(const width of [1360,390,360]){
  const page=await browser.newPage({viewport:{width,height:824},serviceWorkers:'block'});
  const requests=[],errors=[];let storedCanvas={title:"Existing draft",mode:"Markdown",body:"# Existing draft\n- [x] Keep this item"};
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname;
   if(u.origin!=='http://localhost')return route.abort();
   if(p.startsWith('/static/')&&fs.existsSync('public'+p)&&fs.statSync('public'+p).isFile())return route.fulfill({path:path.resolve('public'+p)});
   if(!p.startsWith('/api/'))return route.fulfill({contentType:'text/html',body:fs.readFileSync('pages/index.html','utf8').replaceAll('__ORIGIN__',u.origin)});
   if(p==='/api/config')return route.fulfill({json:{modes:[{id:'aira',label:'AIRA'}],features:{},chatMode:'configured'}});
   if(p==='/api/me')return route.fulfill({json:{email:'fixture@example.invalid',id:1}});
   if(p==='/api/more/assistants')return route.fulfill({json:{value:[]}});
   if(p==='/api/more/canvas'){
    if(req.method()==='PUT')storedCanvas=req.postDataJSON().value;
    return route.fulfill({json:{value:storedCanvas}});
   }
   if(p==='/api/chat'||(p==='/api/more/assistants'&&req.method()!=='GET'))requests.push(p);
   return route.fulfill({json:{items:[],chats:[],tasks:[],projects:[],email:'fixture@example.invalid',id:1,value:null}});
  });
  await page.goto('http://localhost/chat#/gpts',{waitUntil:'domcontentloaded'});
  await page.locator('.explore-task-card').first().waitFor({state:'visible'});
  assert.equal(await page.locator('.explore-task-card').count(),45);
  assert.equal(await page.locator('.explore-task-category').count(),9);
  await page.getByRole('searchbox',{name:'Search Explore GPT tasks'}).fill('Gujarati to English');
  assert.equal(await page.locator('.explore-task-card').count(),1);
  await page.locator('.explore-task-card').getByRole('button',{name:'Use in AIRA chat'}).click();
  await page.locator('#view-chat').waitFor({state:'visible'});
  assert((await page.locator('#input').inputValue()).includes('Translate my Gujarati text'));
  assert.equal(requests.length,0);
  await page.goto('http://localhost/chat#/canvas',{waitUntil:'domcontentloaded'});
  await page.getByRole('textbox',{name:'Canvas idea'}).waitFor();
  await page.getByRole('textbox',{name:'Canvas idea'}).fill('My AI study app');
  await page.getByRole('button',{name:'Add roadmap template to draft'}).click();
  assert(await page.locator('.canvas-concept-node').count()>5);
  const content=await page.locator('#view-canvas .moreSplit textarea').inputValue();
  assert(content.includes('Existing draft')&&content.includes('My AI study app')&&content.includes('Launch'));
  await page.getByRole('button',{name:'Save draft',exact:true}).click();
  await page.waitForTimeout(100);
  assert(storedCanvas.body.includes('Existing draft'));
  assert(storedCanvas.body.includes('My AI study app'));
  await page.getByRole('button',{name:'Undo edit',exact:true}).click();
  assert.equal(await page.locator('#view-canvas .moreSplit textarea').inputValue(),'# Existing draft\n- [x] Keep this item');
  assert(!errors.length,errors.join(';'));
  console.log('Explore and Canvas browser fixture PASS',width);
  await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
