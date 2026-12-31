// Browser fixture: no vendor calls or real credentials.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright-core');
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:["--no-sandbox"]};
 if(process.env.AIRA_CI_BROWSER){
    const binary=(await import(require.resolve("@sparticuz/chromium"))).default;
    launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content","--single-process"].includes(a))};
 }
 const browser=await chromium.launch(launch);
 try{
  for(const width of [1360,390,360]){
   const page=await browser.newPage({viewport:{width,height:824},serviceWorkers:'block'});
   const sent=[],errors=[];let configured=true;
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url()),p=u.pathname;
    if(u.origin!=='http://localhost')return route.abort();
    if(p==='/chat')return route.fulfill({contentType:'text/html',body:fs.readFileSync('pages/index.html','utf8').replaceAll('__ORIGIN__',u.origin)});
    if(/^\/static\/[a-zA-Z0-9_.-]+$/.test(p)&&fs.existsSync('public'+p))return route.fulfill({path:path.resolve('public'+p)});
    if(p==='/api/config')return route.fulfill({json:{chatMode:"configured",modelHubEnabled:configured,modelHubRequested:[{id:"openai/gpt-4o",label:"GPT-4o"},{id:"qwen/qwen3-32b",label:"Qwen3 32B"}],features:{},modes:[{id:"aira",label:"AIRA"}]}});
    if(p==='/api/me')return route.fulfill({json:{email:"fixture@example.invalid",id:1}});
    if(p==='/api/model-hub')return route.fulfill({json:{models:[{id:"qwen/qwen3-32b:free",label:"Qwen3 32B",status:"Free",enabled:true},{id:"openai/gpt-4o",label:"GPT-4o",status:"Not free-verified",enabled:false}]}});
    if(p==='/api/chat'){
      const payload=req.postDataJSON();sent.push(payload);assert.equal(req.headers()['x-aira-owner'],'1');
      assert.equal(req.headers()['accept'],'text/event-stream');
      const last=payload.messages.at(-1).content,limited=last==='Generate partial sample',failed=last==='  Fail before streaming  ';
      const reply=limited?'Fixture partial code':last.startsWith('Continue from the exact point')?'Fixture continuation reply':'Fixture selected model reply';
      const terminal={status:failed?'failed':limited?'length_limited':'completed',context_omitted:0,...(failed?{message:'Fixture provider error'}:{})};
      const stream=(failed?'':'event: delta\ndata: '+JSON.stringify({text:reply})+'\n\n')+'event: done\ndata: '+JSON.stringify(terminal)+'\n\n';
      return route.fulfill({contentType:'text/event-stream',headers:{'X-AIRA-Selected-Model':'qwen/qwen3-32b:free'},body:stream});}
    if(p.startsWith('/api/'))return route.fulfill({json:{items:[],chats:[],projects:[],tasks:[],email:"fixture@example.invalid",id:1}});
    return route.abort();
   });
   await page.goto('http://localhost/chat',{waitUntil:'domcontentloaded'});
   const selector=page.locator('#modelHub');
   await selector.locator('option[value="qwen/qwen3-32b:free"]').waitFor({state:'attached'});
   assert(await selector.isVisible());
   assert(await selector.locator('option[value="openai/gpt-4o"]').evaluate(el=>el.disabled));
   const trigger=page.locator('#modelHubTrigger');
   await trigger.click();
   await page.getByRole('dialog',{name:'Choose a model'}).waitFor({state:'visible'});
   assert(await page.locator('.mh-option').filter({hasText:'GPT-4o'}).isDisabled());
   await page.getByRole('searchbox',{name:'Search chat models'}).fill('Qwen');
   const chosen=page.locator('.mh-option').filter({hasText:'Qwen3 32B'});
   assert.equal(await chosen.locator('.mh-icon').textContent(),'Q');
   await chosen.click();
   assert.equal(await selector.inputValue(),'qwen/qwen3-32b:free');
   assert.equal(await trigger.locator('.mh-icon').textContent(),'Q');
   const box=await trigger.boundingBox();assert(box.x>=0&&box.x+box.width<=width+1,'model selector overflows');
   await page.locator('#input').fill("  Hello selected model 😀\n  ");
   await page.locator('#send').click();
   await page.getByText('Fixture selected model reply',{exact:true}).waitFor();
   assert.equal(sent.length,1);
   assert.equal(sent[0].hub_model,"qwen/qwen3-32b:free");
   assert.equal(sent[0].messages.at(-1).content,"  Hello selected model 😀\n  ");
   assert(!("provider" in sent[0])&&!('model' in sent[0]));
   if(width===1360){
       await page.locator('#input').fill("Generate partial sample");
       await page.locator('#send').click();
       await page.getByRole('button',{name:'Continue generating',exact:true}).waitFor();
       assert(await page.getByText('Fixture partial code',{exact:true}).isVisible());
       await page.getByRole('button',{name:'Continue generating',exact:true}).click();
       await page.getByText('Fixture continuation reply',{exact:true}).waitFor();
       assert(sent.at(-1).messages.some(m=>m.role==='assistant'&&m.content==='Fixture partial code'));
       assert.equal(sent.at(-1).continuation,true);
       assert.equal(sent.at(-1).hub_model,"qwen/qwen3-32b:free");
       await page.locator('#input').fill("  Fail before streaming  ");
       await page.locator('#send').click();
       await page.getByText('Fixture provider error',{exact:true}).waitFor();
       assert.equal(await page.locator('#input').inputValue(),"  Fail before streaming  ");
       assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("aira_chat_draft_v1")).text),"  Fail before streaming  ");
       await page.locator("#railAccount").click();
       await page.locator("#railAccountMenu").waitFor({state:"visible"});
       assert(await page.locator("#railAccountMenu").getByText("Settings",{exact:true}).isVisible());
       await page.locator("#railProfileAction").click();
       await page.locator("#accountDialog").waitFor({state:"visible"});
       await page.locator("#accountClose").click();
   }
   configured=false;
   await page.reload({waitUntil:"domcontentloaded"});
   const disconnected=page.locator('#modelHub');
   await disconnected.locator('option[value="openai/gpt-4o"]').waitFor({state:'attached'});
   assert(await disconnected.isVisible());
   assert(await disconnected.locator('option[value="openai/gpt-4o"]').evaluate(el=>el.disabled));
   assert.equal(await disconnected.inputValue(),"");
   await page.locator('#modelHubTrigger').click();
   assert(await page.locator('.mh-option').filter({hasText:'GPT-4o'}).isDisabled());
   assert.equal(await page.locator('.mh-option').filter({hasText:'GPT-4o'}).locator('.mh-icon').textContent(),'O');
   await page.keyboard.press('Escape');
   assert(!await page.locator('#modelHubDialog').isVisible());
   assert(!errors.length,errors.join(';'));
   console.log("Model Hub browser fixture passed",width);
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
