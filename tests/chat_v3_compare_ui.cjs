// Browser fixtures only. Fetch is replaced in the page; no live provider call.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const opts={executablePath:process.env.AIRA_CHROME||undefined,args:['--no-sandbox']};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve('@sparticuz/chromium'))).default;opts.executablePath=await binary.executablePath();opts.args=binary.args.filter(a=>!['--disable-web-security','--allow-running-insecure-content','--single-process'].includes(a));}
 const browser=await chromium.launch(opts);
 try{
  const page=await browser.newPage({viewport:{width:1250,height:800},serviceWorkers:'block'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setContent('<main><div id="styles"></div><div id="compare"></div></main>');
  await page.addStyleTag({path:path.join(__dirname,'../public/static/chat-v3-compare.css')});
  await page.addScriptTag({path:path.join(__dirname,'../public/static/chat-stream.js')});
  await page.addScriptTag({path:path.join(__dirname,'../public/static/chat-v3-compare.js')});
  await page.evaluate(()=>{
    window.payloads=[];window.accepted=[];window.aborted=[];window.owner='7';window.draft=' exact  \nગુજરાતી 😀 ';window.historyRows=[{role:'user',content:'Prior text'},{role:'assistant',content:'Prior reply'}];
    const models=[{id:'fixture/a:free',label:'Model Alpha',enabled:true,free:true},{id:'fixture/b:free',label:'Model Beta',enabled:true,free:true},{id:'fixture/paid',label:'Paid',enabled:true,free:false},{id:'fixture/fake:free',label:'Retired',enabled:false,free:true}];
    window.fetch=async(url,options)=>{
      if(url==='/api/model-hub')return new Response(JSON.stringify({models}),{status:200});
      if(url!=='/api/chat')throw Error('Unexpected fixture fetch');
      const body=JSON.parse(options.body);window.payloads.push({body,owner:options.headers['X-Aira-Owner']});
      if(body.hub_model==='fixture/b:free'&&window.delayBeta){
        return new Promise((resolve,reject)=>{options.signal.addEventListener('abort',()=>{window.aborted.push(body.hub_model);reject(new DOMException('Aborted','AbortError'));},{once:true});});
      }
      const terminal=window.badTerminal?'partial':'completed';
      const events='event: delta\ndata: '+JSON.stringify({text:body.hub_model+' reply <img src=x onerror="window.bad=true">'})+'\n\nevent: done\ndata: '+JSON.stringify({status:terminal,context_omitted:window.omit?1:0})+'\n\n';
      return new Response(events,{status:200,headers:{'Content-Type':'text/event-stream','X-AIRA-Selected-Model':window.badModel?'wrong':body.hub_model,'X-Messages-Left':'78'}});
    };
    window.mountCompare=()=>window.AiraChatV3Compare.mount(document.getElementById('compare'),{getSnapshot:()=>({owner:window.owner,chatId:'chat1',prompt:window.draft,messages:window.historyRows,style:window.AiraChatV3Compare.getStyle(),thinking:'quick'}),active:()=>true,accept:async result=>{window.accepted.push(result);return !window.stale;}});
    window.AiraChatV3Compare.mountPreferences(document.getElementById('styles'));window.mountCompare();
  });
  const go=page.getByRole('button',{name:'Compare · uses up to 2 requests',exact:true});
  await page.getByText('Choose two different verified free models. No paid fallback.',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Model A',{exact:true}).locator('option').count(),3);
  await page.getByLabel('Answer style for next message').selectOption('technical');assert.equal(await page.evaluate(()=>AiraChatV3Compare.getStyle()),'technical');
  await page.getByLabel('Model A',{exact:true}).selectOption('fixture/a:free');await page.getByLabel('Model B',{exact:true}).selectOption('fixture/a:free');await go.click();await page.getByText('Choose two different verified free models.',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>payloads.length),0);
  await page.getByLabel('Model B',{exact:true}).selectOption('fixture/b:free');page.once('dialog',d=>d.dismiss());await go.click();assert.equal(await page.evaluate(()=>payloads.length),0);
  await page.evaluate(()=>window.delayBeta=true);page.once('dialog',d=>d.accept());await go.click();
  await page.getByText('Completed · ready for selection when both requests finish.',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Use Model Alpha answer'}).isEnabled(),false);
  await page.getByRole('button',{name:'Stop Model Beta'}).click();await page.getByText('Stopped; partial text may be visible.',{exact:false}).waitFor();
  await page.getByText('Choose one completed reply to add to your chat, or close without adding either.').waitFor();
  assert.equal(await page.getByRole('button',{name:'Use Model Beta answer'}).isEnabled(),false);
  const calls=await page.evaluate(()=>payloads);assert.equal(calls.length,2);assert.equal(calls[0].owner,'7');
  const [a,b]=calls.map(x=>x.body);assert.notEqual(a.hub_model,b.hub_model);delete a.hub_model;delete b.hub_model;assert.deepEqual(a,b);assert.equal(a.messages[2].content,' exact  \nગુજરાતી 😀 ');assert.equal(a.answer_style,'technical');assert.equal(a.thinking,'quick');assert.equal(a.temporary,true);assert.equal(a.use_history,false);assert.equal(a.search,false);
  assert.equal(await page.evaluate(()=>aborted.length),1);assert.equal(await page.locator('.aira-v3-compare-body img').count(),0);assert.equal(await page.evaluate(()=>window.bad),undefined);
  await page.getByRole('button',{name:'Use Model Alpha answer'}).click();await page.locator('.aira-v3-compare').waitFor({state:'detached'});assert.equal(await page.evaluate(()=>accepted.length),1);assert.equal(await page.evaluate(()=>accepted[0].model),'fixture/a:free');
  await page.evaluate(()=>{AiraChatV3Compare.resetStyle();window.delayBeta=false;window.badTerminal=true;window.mountCompare();});
  assert.equal(await page.getByLabel('Answer style for next message').inputValue(),'auto');
  await page.getByText('Choose two different verified free models. No paid fallback.',{exact:true}).waitFor();await page.getByLabel('Model A').selectOption('fixture/a:free');await page.getByLabel('Model B').selectOption('fixture/b:free');page.once('dialog',d=>d.accept());await go.click();await page.getByText('No complete comparable response.',{exact:false}).waitFor();assert.equal(await page.getByRole('button',{name:'Use Model Alpha answer'}).isEnabled(),false);
  await page.evaluate(()=>{window.badTerminal=false;window.omit=true;});page.once('dialog',d=>d.accept());await go.click();await page.getByText('No complete comparable response.',{exact:false}).waitFor();assert.equal(await page.getByRole('button',{name:'Use Model Alpha answer'}).isEnabled(),false);
  await page.setViewportSize({width:360,height:780});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.getByRole('button',{name:'Close comparison'}).click();assert.equal(await page.evaluate(()=>accepted.length),1);assert.deepEqual(errors,[]);
  console.log('PASS V3 fixture: verified free-only model selection, two-call disclosure/cancel, exact Unicode shared snapshot, distinct independent abort, partial/omitted blocked, one selected history hook, per-turn style and 360px layout.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
