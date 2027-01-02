// Real account + SQLite extraction; no provider connection or external request.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const origin=process.env.SPACE_TEST_ORIGIN;
if(!origin||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('Use isolated workspace server');
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:['--no-sandbox']};
 if(process.env.AIRA_CI_BROWSER){const binary=(await import(require.resolve('@sparticuz/chromium'))).default;launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!['--disable-web-security','--allow-running-insecure-content','--single-process'].includes(a))};}
 const browser=await chromium.launch(launch),errors=[];
 try{
  const context=await browser.newContext({viewport:{width:1360,height:900},serviceWorkers:'block'});
  const other=await browser.newContext({viewport:{width:390,height:820},serviceWorkers:'block'});
  const suffix=Date.now();
  for(const [c,name] of [[context,'retrieval-one'],[other,'retrieval-two']]){
   const sign=await c.request.post(origin+'/api/signup',{data:{email:name+'-'+suffix+'@example.invalid',password:'ExamplePassword123!'},headers:{Origin:origin}});assert(sign.ok(),await sign.text());
  }
  async function upload(c,name,body){const r=await c.request.post(origin+'/api/docs',{multipart:{file:{name,mimeType:'text/plain',buffer:Buffer.from(body)}},headers:{Origin:origin}});assert(r.ok(),await r.text());return (await r.json()).doc.id}
  await upload(context,'saved-evidence.txt','unrelated sentence.\n'.repeat(100)+'😀 SECRET_MATCH_6789 तैयारी ગુજરાતી <script>markup</script>');
  await upload(context,'ranking-phrase.txt','Account timeline for exams.');
  await upload(context,'ranking-noise.txt','Accounting accountancy timelinez '.repeat(20));
  const foreign=await upload(other,'other-evidence.txt','SECRET_MATCH_6789 OTHER_ACCOUNT_ONLY');
  const foreignRead=await context.request.post(origin+'/api/docs/retrieve',{data:{query:'SECRET_MATCH_6789',document_ids:[foreign]},headers:{Origin:origin}});assert.equal(foreignRead.status(),404);
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  let requests=0,sentPayload=null;
  await page.route('**/api/chat',async route=>{requests++;sentPayload=route.request().postDataJSON();await route.fulfill({status:503,json:{error:'Provider intentionally not configured'}})});
  for(const [width,path] of [[1360,'/files'],[820,'/research'],[390,'/chat#/plugins'],[360,'/chat']]){
    await page.setViewportSize({width,height:820});await page.goto(origin+path);await page.waitForFunction(()=>window.AiraApp?.state?.user&&window.AiraPrivateRetrieval);
    if(path==='/chat')await page.locator('#chatToolsMenu summary').click();
    const launch=path==='/chat'?page.getByRole('button',{name:'Search saved documents',exact:true}):page.locator('.private-retrieval-entry').getByRole('button',{name:'Search saved documents'});
    await launch.waitFor({timeout:12000}).catch(async e=>{console.error(path,await page.evaluate(()=>({url:location.href,views:[...document.querySelectorAll(".view:not([hidden])")].map(x=>[x.id,x.innerText.slice(0,300)]),entry:document.querySelectorAll(".private-retrieval-entry").length})));throw e});await launch.click();
    const dialog=page.getByRole('dialog',{name:'Search saved documents'});
    await dialog.getByRole('checkbox',{name:'Select saved-evidence.txt'}).waitFor();
    assert.equal(await dialog.getByRole('checkbox',{name:'Select other-evidence.txt'}).count(),0);
    await dialog.getByRole('searchbox',{name:'Search saved document text'}).fill(path==='/research'?'ગુજરાતી':'SECRET_MATCH_6789');
    await dialog.getByRole('button',{name:'Search full saved text'}).click();
    await dialog.locator('pre').filter({hasText:'SECRET_MATCH_6789'}).first().waitFor();
    assert.match(await dialog.innerText(),/sparse term-vector cosine similarity/);assert.equal(await dialog.locator('script').count(),0);assert(!((await dialog.innerText()).includes('OTHER_ACCOUNT_ONLY')));
    const box=await dialog.boundingBox();assert(box.x>=0&&box.x+box.width<=width+1,JSON.stringify(box));
    if(path==='/files'){
      await dialog.getByRole('searchbox',{name:'Search saved document text'}).fill('account timeline');
      await dialog.getByRole('button',{name:'Search full saved text'}).click();
      await dialog.locator('h3').filter({hasText:'ranking-phrase.txt'}).waitFor();
      assert.match(await dialog.locator('.private-retrieval-result h3').first().innerText(),/ranking-phrase.txt/);
    }
    if(path==='/chat'){
      await dialog.getByRole('checkbox',{name:'Select saved-evidence.txt'}).check();
      await dialog.getByRole('button',{name:'Open selected files in Chat'}).click();
      assert((await page.locator('#input').inputValue()).includes('Use only my selected files.'));
      assert((await page.locator('#docAttachLabel').innerText()).includes('saved-evidence.txt'));
    }else await dialog.getByRole('button',{name:'Close',exact:true}).click();
    assert.equal(requests,0);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  }
  await page.locator("#send").click();await page.waitForFunction(()=>!window.AiraApp.state.busy);
  assert.equal(requests,1);assert.equal(sentPayload.retrieval_only,true);assert.equal(sentPayload.search,false);assert.equal(sentPayload.document_ids.length,1);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS private file retrieval via Files, Research, Plugins and Chat; actual stored text beyond preview, exact Unicode match, no provider and no cross-account content, safe DOM and responsive dialog.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
