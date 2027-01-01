// Verify whole-workspace presentation against a fresh, isolated local account.
// This intentionally exercises the original UI and first-party routes rather
// than disabling interactions or using screenshots only.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const base=process.env.AIRA_AUDIT_ORIGIN;assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base||''),'Use disposable local origin only');
const routes='home chat projects write image voice files builder codelab repair research docs datastudio planner agents life calendar opportunities tasks reminders expenses library memory team cloudsync offline toolbox vision hologram knowledge simulab digitaltwin guardian sentinel settings backup pro help dot plugins maps apps gpts canvas study shopping personalization knowledge-hub create activity'.split(' ');
const dark=process.env.AIRA_POLISH_DARK==='1';
(async()=>{const browser=await chromium.launch({executablePath:process.env.AIRA_CHROME||'/tmp/chromium',headless:true,args:['--no-sandbox']});try{
 for(const [width,height] of (dark?[[1360,850],[390,850]]:[[1360,850],[820,1180],[390,850],[360,640]])){
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'allow'}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
  const signup=await context.request.post(base+'/api/signup',{data:{email:'polish-'+width+'-'+Date.now()+'@example.invalid',name:'Design QA',password:'Fixture-password-123!'},headers:{Origin:base}});assert(signup.ok(),await signup.text());
  await page.goto(base+'/chat#/chat');await page.waitForFunction(()=>window.AiraApp?.state.user);
  assert.equal(await page.locator('html').getAttribute('data-aira-workspace-polished'),'1');
  if(dark){await page.locator('#themeToggle').click();await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark')}
  for(const name of routes){await page.evaluate(v=>location.hash='#/'+v,name);const el=page.locator('#view-'+name+':visible');await el.waitFor({timeout:10000});await page.waitForTimeout(100);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),name+' horizontal overflow at '+width);
   if(name==='files')assert.equal(await page.locator('#viewTitle').textContent(),'Files');
   if(name==='plugins'){assert(await el.getByRole('button',{name:'Gmail is unavailable'}).isDisabled());assert(await el.getByRole('button',{name:'Open Google Drive'}).isEnabled())}
  }
  assert.deepEqual(errors,[]);console.log('WORKSPACE POLISH PASS',width,dark?'dark':'light',routes.length,'routes');await context.close();
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
