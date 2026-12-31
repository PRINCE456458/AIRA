// Real local account + SQLite. No provider calls; uses pre-seeded saved transcripts.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const origin=process.env.SPACE_TEST_ORIGIN;
if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('Use isolated workspace server');
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:['--no-sandbox']};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve('@sparticuz/chromium'))).default;launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!['--disable-web-security','--allow-running-insecure-content','--single-process'].includes(a))};}
 const browser=await chromium.launch(launch),errors=[];
 try{
  const context=await browser.newContext({viewport:{width:1360,height:900},serviceWorkers:'block'});
  const sign=await context.request.post(origin+'/api/signup',{data:{email:'v3-context-'+Date.now()+'@example.invalid',password:'ExamplePassword123!'},headers:{Origin:origin}});assert(sign.ok(),await sign.text());
  const id='af0123456789',saved=await context.request.put(origin+'/api/chats/'+id,{data:{title:'Context fixture',mode:'aira',messages:[{role:'user',content:'Use port 8000.'},{role:'assistant',content:'SQLite or PostgreSQL? 🌈 નમસ્તે'}]},headers:{Origin:origin}});assert(saved.ok(),await saved.text());
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/chat');await page.waitForFunction(()=>window.AiraApp?.state?.user&&window.AiraV3Context);
  await page.evaluate(id=>window.AiraApp.openSaved(id),id);
  const control=page.getByRole('button',{name:'Manage branch context'});
  async function openContext(){
    if(!await control.isVisible()){
      const alternate=page.getByRole('button',{name:'Branch context',exact:true});
      if(!await alternate.isVisible())await page.locator('#chatToolsMenu summary').click();
      if(await alternate.isVisible()){await alternate.click();return}
    }
    await control.waitFor();await control.click();
  }
  await openContext();
  const dlg=page.getByRole('dialog',{name:'Branch context'});
  await dlg.getByRole('heading',{name:'Pinned context',exact:true}).waitFor();
  await dlg.getByRole('textbox',{name:'Pin text'}).fill('Use port 8000 locally.');
  await dlg.getByRole('button',{name:'Pin & use in chat'}).click();
  await dlg.getByText('Use port 8000 locally.',{exact:true}).waitFor();
  assert(await page.evaluate(()=>window.AiraV3Context.enabled()));
  await dlg.getByRole('combobox',{name:'Select a saved message'}).selectOption('1');
  await dlg.getByRole('button',{name:'Preview exact revision'}).click();
  const exact=dlg.getByRole('textbox',{name:'Exact message preview'});await page.waitForFunction(()=>document.querySelector('.chat-v3-context-dialog textarea[aria-label="Exact message preview"]')?.value.includes('🌈'));
  await exact.evaluate(n=>n.setSelectionRange(0,6));
  await dlg.getByRole('button',{name:'Quote selected text'}).click();
  await dlg.getByText('Message 2 · 6 characters',{exact:true}).waitFor();
  await dlg.getByRole('combobox',{name:'Select a saved message'}).selectOption('0');
  await dlg.getByRole('button',{name:'Preview exact revision'}).click();
  await page.waitForFunction(()=>document.querySelector('.chat-v3-context-dialog textarea[aria-label="Exact message preview"]')?.value==='Use port 8000.');
  await dlg.getByRole('button',{name:'Fork from selected message'}).click();
  await page.waitForFunction(id=>window.AiraApp.state.currentChatId!==id,id);
  assert(await page.evaluate(()=>window.AiraV3Context.enabled()));
  await openContext();await dlg.getByText('Forked at message 1',{exact:true}).waitFor();
  // Pin was created after message 2; fork at message 1 must not carry it.
  assert.equal(await dlg.getByText('Use port 8000 locally.',{exact:true}).count(),0);
  await dlg.getByRole('button',{name:'Parent: Context fixture'}).click();
  await page.waitForFunction(id=>window.AiraApp.state.currentChatId===id,id);
  await openContext();await dlg.getByText('Use port 8000 locally.',{exact:true}).waitFor();
  await page.setViewportSize({width:360,height:820});const bounds=await dlg.boundingBox();assert(bounds.x>=0&&bounds.x+bounds.width<=361);
  await dlg.getByRole('button',{name:'Close',exact:true}).click();
  await page.evaluate(()=>window.AiraApp.toggleTemporary());assert.equal(await page.evaluate(()=>window.AiraV3Context.enabled()),false);
  assert(await page.locator('.chat-v3-context-button').evaluate(e=>e.hidden));assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS V3 context UI: private pin, exact Unicode revision preview, quote, user-turn fork, parent switch, per-chat opt-in, temporary suppression, 360px fit.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
