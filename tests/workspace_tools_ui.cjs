// Browser fixture only. No real user files, external network or paid calls.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
(async()=>{
 let launch={executablePath:process.env.AIRA_CHROME||undefined,args:['--no-sandbox']};
 if(process.env.AIRA_CI_BROWSER){
   const binary=(await import(require.resolve('@sparticuz/chromium'))).default;
   launch={executablePath:await binary.executablePath(),args:binary.args.filter(a=>!['--disable-web-security','--allow-running-insecure-content','--single-process'].includes(a))};
 }
 const browser=await chromium.launch(launch);
 try{
  for(const width of [1360,390,360]){
   const page=await browser.newPage({viewport:{width,height:850},serviceWorkers:'block'});
   const errors=[],writes=[];let reminders=[{id:'safe1',title:'Submit physics assignment',kind:'reminder',due:'2027-01-10T10:30',done:false,priority:1}];
   const fixture={id:'t0',name:'Research Agent',category:'Research',description:'Find references',instructions:'Review sources',tools:['Search'],role:'Template',visibility:'Built-in',favorite:false,rev:1,updated:0};
   page.on('pageerror',err=>errors.push(err.message));
   await page.route('**/*',async route=>{
     const request=route.request(),u=new URL(request.url()),p=u.pathname;
     if(u.origin!=='http://localhost')return route.abort();
     if(p.startsWith('/static/')&&fs.existsSync('public'+p)&&fs.statSync('public'+p).isFile())return route.fulfill({path:path.resolve('public'+p)});
     if(!p.startsWith('/api/'))return route.fulfill({contentType:'text/html',body:fs.readFileSync('pages/index.html','utf8').replaceAll('__ORIGIN__',u.origin)});
     if(p==='/api/config')return route.fulfill({json:{features:{imageGen:false,search:true},modes:[{id:'aira',label:'AIRA'}]}});
     if(p==='/api/me')return route.fulfill({json:{email:'fixture@example.invalid',id:1}});
     if(p==='/api/agents')return route.fulfill({json:{agents:[fixture],runs:[],jobs:[],spaces:{},docs:[],tools:['Generate','Review','Knowledge','Web search','Approval','Delegate','Space search'],worker:0,daily:0,ai:false,web:true}});
     if(p==='/api/tasks'){
       if(request.method()==='POST'){const d=request.postDataJSON();writes.push(d);reminders=[...reminders,{...d,id:'safe2',done:false}]}
       return route.fulfill({json:{tasks:reminders}});
     }
     if(p==='/api/image')throw Error('Unexpected generation: service is disabled');
     if(p==='/api/items')return route.fulfill({json:{items:[]}});
     return route.fulfill({json:{items:[],chats:[],projects:[],tasks:[],email:'fixture@example.invalid',id:1}});
   });
   async function open(view,heading){await page.goto('http://localhost/'+(['plugins','maps'].includes(view)?'chat':view)+'#/'+view,{waitUntil:'domcontentloaded'});await page.getByRole('heading',{name:heading,exact:true}).first().waitFor({state:'visible'})}
   async function fit(selector){const b=await page.locator(selector).first().boundingBox();assert(b&&b.x>=-1&&b.x+b.width<=width+1,selector+' overflows at '+width)}
   await open('plugins','Plugins');
   const popular=page.getByRole('heading',{name:'Popular',exact:true});await popular.waitFor();
   assert(await page.getByRole('button',{name:'Gmail is unavailable'}).evaluate(e=>e.disabled));
   await page.getByRole('button',{name:'Skills',exact:true}).click();
   await page.getByText('Socratic tutor',{exact:true}).waitFor();
   await fit('.tool-addon');
   await page.getByRole('button',{name:'Create skill'}).click();
   await page.getByText('Create a skill',{exact:true}).first().waitFor();
   await open('image','Images');
   await page.getByRole('button',{name:'Templates',exact:true}).click();
   await page.getByRole('button',{name:'Poster Use prompt'}).click();
   assert((await page.getByRole('textbox',{name:'Image prompt'}).inputValue()).includes('poster'));
   assert(await page.getByRole('button',{name:'Generate picture'}).evaluate(e=>e.disabled));
   await fit('.tool-gallery-grid');
   await page.getByRole('button',{name:'My images',exact:true}).click();
   await page.getByText('No pictures yet.',{exact:true}).waitFor();
   await open('reminders','Scheduled');
   await page.getByText('Submit physics assignment',{exact:true}).waitFor();
   await page.getByRole('searchbox',{name:'Search scheduled items'}).fill('nonexistent');
   await page.getByText('No matching scheduled items.',{exact:true}).waitFor();
   await page.getByRole('searchbox',{name:'Search scheduled items'}).fill('');
   await page.getByRole('button',{name:'+ Add',exact:true}).click();
   await page.getByPlaceholder('Reminder title').fill('Read chapter 2');
   await page.getByRole('button',{name:'Save reminder',exact:true}).click();
   await page.getByText('Read chapter 2',{exact:true}).waitFor();
   assert.equal(writes.length,1);assert.equal(writes[0].kind,'reminder');
   await fit('.tool-schedule-row:not(.tool-schedule-head)');
   await open('agents','Agents');
   await page.getByRole('heading',{name:'Start with a proven workflow'}).waitFor();
   await page.getByRole('button',{name:'Browse templates',exact:true}).first().click();
   await page.getByRole('heading',{name:'Agent templates',exact:true}).waitFor();
   await page.getByRole('button',{name:'AI project catalog',exact:true}).click();
   await page.getByRole('heading',{name:'AI project catalog',exact:true}).waitFor();
   await page.getByText('698 of 698 projects · Page 1 of 59',{exact:true}).waitFor();
   assert.equal(await page.locator('.daCatalogCard').count(),12);
   await fit('.daCatalogCard');
   assert.equal(await page.locator('.daCatalogCard a').first().getAttribute('rel'),'noopener noreferrer');
   await page.getByRole('button',{name:'Next page',exact:true}).click();
   await page.getByText('698 of 698 projects · Page 2 of 59',{exact:true}).waitFor();
   const projectSearch=page.getByRole('searchbox',{name:'Search AI projects by name or capability'});
   await projectSearch.fill('Open Interpreter');
   await page.locator('.daCatalogCard').filter({has:page.getByText('Open Interpreter',{exact:true})}).waitFor();
   await projectSearch.fill('not-a-real-project-zzzzzz');
   await page.getByText('No projects match your search.',{exact:true}).waitFor();
   await projectSearch.fill('');
   await page.getByRole('combobox',{name:'Project category'}).selectOption('AI Agents');
   await page.getByText('295 of 698 projects · Page 1 of 25',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Draft AIRA workflow',exact:true}).first().click();
   await page.getByPlaceholder('Agent name').waitFor();
   assert((await page.getByPlaceholder('Agent name').inputValue()).startsWith('AIRA · '));
   assert((await page.getByPlaceholder('Instructions',{exact:true}).inputValue()).includes('Do not claim access'));
   await page.getByRole('button',{name:'Save agent',exact:true}).waitFor();
   await open('maps','Maps');
   await page.getByRole('searchbox',{name:'Find a place'}).waitFor();
   await page.getByText('Explore a place',{exact:true}).waitFor();
   await fit('.tool-map-empty');
   await open('research','Deep Research');
   await page.getByRole('textbox',{name:'Research prompt'}).waitFor();
   await page.getByRole('button',{name:'Start research',exact:true}).waitFor();
   assert(!errors.length,errors.join(';'));
   console.log('Workspace tools browser fixture passed',width);
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
