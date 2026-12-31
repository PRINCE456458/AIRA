(() => {
  'use strict';
  const K=window.AiraKit, V=window.AiraViews, legacy=V.agents, {el,toast}=K;
  const tabs={'discover':'Discover','project-catalog':'AI project catalog','my-agents':'My agents',workspace:'Workspace agents',shared:'Shared with me',favorites:'Favorites',running:'Running',scheduled:'Scheduled',activity:'Activity'};
  const active=['running','queued','paused','approval'];
  const heading=t=>el('h3','',t), note=t=>el('p','',t), text=t=>el('div','daText',t);
  function group(cls,...nodes){const n=el('div',cls);n.append(...nodes.filter(Boolean));return n}
  const row=(...nodes)=>group('daRow',...nodes), panel=(...nodes)=>group('daPanel',...nodes);
  function button(label,fn,cls=''){
    const b=el('button',cls,label);
    b.type='button';
    b.onclick=async e=>{
      e.stopPropagation();b.disabled=true;
      try{await fn(e)}catch(err){toast(err.message,true)}finally{b.disabled=false}
    };
    return b;
  }
  const primary=(t,f)=>button(t,f,'daPrimary');
  const link=(t,p,cls='')=>button(t,()=>go(p),cls);
  function input(v='',hint='',multi=false){
    const n=el(multi?'textarea':'input');n.value=v||'';n.placeholder=hint;n.setAttribute('aria-label',hint||'Value');return n;
  }
  function select(options,value){
    const n=el('select');
    for(const v of options)n.add(new Option(v,v));
    if(options.includes(value))n.value=value;
    return n;
  }
  function field(t,n){const l=el('label','',t);l.append(n);return l}
  function check(label,selected){
    const box=el('input');box.type='checkbox';box.checked=!!selected;
    const l=el('label','daCheck');l.append(box,label);return [l,box];
  }
  const when=t=>new Date(t*1000).toLocaleString();
  const short=t=>t.length>95?t.slice(0,94)+'…':t;
  async function api(path='',body){
    const res=await fetch('/api/agents'+path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',
      headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    const json=await res.json().catch(()=>null);
    if(res.status===401)void window.AiraApp?.sessionIssue?.();
    if(!res.ok||!json)throw Error(json?.error||'Request failed. Please retry.');
    return json;
  }
  let root,serial=0,timer,cache,owner,layout='Grid',draft,query='',filter='All categories',order='Recommended',page=0;
  const path=()=>location.pathname.split('/').filter(Boolean).slice(1);
  function go(p){
    history.pushState({},'', '/agents/'+p+'#/agents');query='';filter='All categories';page=0;
    render();root.scrollTop=0;
  }
  window.addEventListener('popstate',()=>{if(root&&location.hash==='#/agents')render()});
  const refresh=async(p,d={})=>{await api(p,d);await render()};
  function avatar(a){
    const glyphs={Research:'◎',Development:'‹›',Data:'▥',Writing:'✎',Business:'↗',Productivity:'◷',Creative:'◇',Education:'✧'};
    return el('span','daIcon da'+Object.keys(glyphs).indexOf(a.category),glyphs[a.category]||'◈');
  }
  function favorite(a){
    const b=button(a.favorite?'★':'☆',()=>refresh('/'+a.id+'/personal',{favorite:a.favorite?0:1}),'daStar');
    b.title=a.favorite?'Remove favorite':'Add favorite';b.setAttribute('aria-label',b.title);return b;
  }
  function duplicate(a){draft={...a,name:a.name+' copy',id:null};go('create')}
  function card(a){
    const main=button('',()=>go(a.id),'daCardLink');
    main.append(avatar(a),group('daInfo',el('strong','',a.name),note(a.category+(a.rating?' · ★ '+a.rating:''))));
    const details=el('details'),menu=el('summary','','•••');menu.title='More actions';details.append(menu,
      group('daMenu',link('Open agent',a.id),a.role==='Owner'&&link('Edit',a.id+'/edit'),button('Duplicate',()=>duplicate(a)),
        link('Schedule',a.id+'/schedules'),button('Copy link',()=>K.copy(location.origin+'/agents/'+a.id)),
        a.role==='Owner'&&link('Share',a.id+'/permissions')));
    return group('daPanel daCard',row(main,favorite(a)),note(a.description||a.instructions.slice(0,130)),
      row(el('small','',a.role==='Owner'?a.visibility:a.role),details,link('Run',a.id+'/chat')));
  }
  function grid(items){return group(layout==='Grid'?'daGrid':'daList',...items.map(card))}
  function runRow(r){return group('daLine',group('daInfo',el('strong','',short(r.goal)),note(r.name+' · '+when(r.updated))),link(r.status+' ›','runs/'+r.id,'daStatus'))}
  function scheduleRow(j){
    const a=cache.agents.find(a=>a.id===j.agent);
    return panel(heading(short(j.goal)),note((a?.name||'Unavailable')+' · v'+j.rev+' · '+when(j.due)+' · '+({0:'Once',3600:'Hourly',86400:'Daily',604800:'Weekly'})[j.period]),
      row(button(j.enabled?'Disable':'Enable',()=>refresh('/jobs/'+j.id+'/toggle')),button('Delete schedule',()=>confirm('Delete schedule?')&&refresh('/jobs/'+j.id+'/delete'))));
  }
  function analytics(runs){
    const done=runs.filter(r=>r.status==='completed');
    return panel(heading('Run analytics'),row(...['Total','completed','failed','cancelled','approval'].map(s=>
      group('daMetric',el('strong','',String(s==='Total'?runs.length:runs.filter(r=>r.status===s).length)),note(s)))),
      done.length&&note('Average elapsed time including pauses · '+Math.round(done.reduce((v,r)=>v+r.updated-r.created,0)/done.length)+' s'));
  }
  function workerNote(){
    return note((cache.worker?'Worker last seen · '+when(cache.worker):'No continuous worker detected.')+
      (cache.daily?' Daily check · '+when(cache.daily):' Daily check pending.')+' The daily sweep is approximate. For hourly or time-sensitive runs, keep the continuous worker online.');
  }
  // The uploaded MIT directory is descriptive metadata, never executable integrations.
  // All outbound links are explicit clicks; creating a draft does not run or save it.
  function projectCatalog(box){
    const records=Array.isArray(window.AiraAgentProjectCatalog)?window.AiraAgentProjectCatalog:[];
    const categories=[...new Set(records.flatMap(a=>a.categories))].sort();
    const search=input('','Search AI projects by name or capability');
    search.type='search';
    const category=select(['All categories',...categories],'All categories');
    category.setAttribute('aria-label','Project category');
    const sort=select(['Name A–Z','Name Z–A'],'Name A–Z');
    sort.setAttribute('aria-label','Project sort order');
    const count=note('');count.setAttribute('aria-live','polite');
    const list=group('daStack'),size=12;
    let index=0;
    function repository(url,label){
      try{
        const u=new URL(url);
        if(u.protocol!=='https:'||!['github.com','gitlab.com','codeberg.org'].includes(u.hostname)||u.username||u.password||u.port||!/^\/[\w.-]+\/[\w.-]+\/?$/.test(u.pathname))return note('Source link unavailable');
        const a=el('a','daCatalogLink',label);a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';return a;
      }catch{return note('Source link unavailable')}
    }
    function prepare(a){
      // Keep third-party descriptions out of the executable instructions.
      // A user can edit this original AIRA workflow before explicitly saving/running.
      draft={name:('AIRA · '+a.name).slice(0,70),category:(a.categories[0]||'Research').slice(0,40),
        description:('Independent AIRA workflow inspired by '+a.name+'; not a connected external project.').slice(0,300),
        instructions:'Help the user plan and evaluate a task. Clarify requirements, explain limitations, and propose a practical workflow. Do not claim access to any external project or tool unless it is actually connected in AIRA.',
        tools:['Generate'],steps:[{tool:'Generate',instruction:'Create a practical, accurate response to the user’s goal; state limitations.'}],docs:[]};
      go('create');
    }
    function paint(){
      const q=search.value.trim().toLowerCase();
      const matching=records.filter(a=>(category.value==='All categories'||a.categories.includes(category.value))&&
        (a.name+' '+a.description+' '+a.categories.join(' ')).toLowerCase().includes(q))
        .sort((a,b)=>sort.value==='Name Z–A'?b.name.localeCompare(a.name):a.name.localeCompare(b.name));
      const pages=Math.max(1,Math.ceil(matching.length/size));
      index=Math.min(index,pages-1);
      count.textContent=matching.length+' of '+records.length+' projects · Page '+(index+1)+' of '+pages;
      list.replaceChildren();
      if(!matching.length){list.append(panel(note('No projects match your search.')));return}
      const cards=matching.slice(index*size,(index+1)*size).map(a=>{
        const item=group('daPanel daCard daCatalogCard',
          row(group('daInfo',el('strong','',a.name),note('External project · Not connected'))),
          note(a.description),group('daCatalogTags',...a.categories.map(c=>el('span','',c))),
          row(repository(a.url,'View repository ↗'),button('Draft AIRA workflow',()=>prepare(a))));
        return item;
      });
      list.append(group(layout==='Grid'?'daGrid':'daList',...cards));
      const previous=button('Previous page',()=>{index--;paint()}),next=button('Next page',()=>{index++;paint()});
      // Native disabled state is retained by using direct listeners for pagination.
      previous.onclick=()=>{if(index>0){index--;paint()}};
      next.onclick=()=>{if(index+1<pages){index++;paint()}};
      previous.disabled=index===0;next.disabled=index+1>=pages;
      list.append(row(previous,next));
    }
    search.oninput=category.onchange=sort.onchange=()=>{index=0;paint()};
    const source=repository('https://github.com/slavakurilyak/awesome-ai-agents','Awesome AI Agents · MIT ↗');
    box.append(panel(heading('AI project catalog'),note(records.length+' unique projects from the imported directory. Browse agents, frameworks, memory, evaluation, MCP and other AI resources. These projects are not installed or connected to AIRA.'),
      note('Open a source repository or create an independent, editable AIRA workflow draft. Nothing is downloaded, executed, or sent to a provider automatically.'),source,
      el('small','','Catalog attribution: Copyright © 2024 Slava Kurilyak. Source snapshot supplied by the owner. Individual project terms and availability may differ.')),
      group('daFilters',search,category,sort),count,list);
    paint();
  }
  function browse(box,p){
    const {agents,runs,jobs}=cache;
    if(p==='project-catalog'){projectCatalog(box);return}
    if(p==='settings'){
      box.append(panel(heading('Connections'),workerNote(),note(cache.semantic?'Optional semantic document search configured':'Document search · Keywords. Set SPACE_EMBEDDINGS_KEY to enable optional semantic ranking.'),note('Model · '+(cache.ai?'AIRA provider configured':'Configure a text provider in AIRA server settings')),
        note('Search · '+(cache.web?'Available':'Install ddgs on the server')),note('Schedules · Run python agent_worker.py on an always-on host with the same database and provider settings.'),
        note('Web searches ask before sending the first 200 characters of your goal. File search is limited to selected documents.'),
        row(link('Analytics','analytics'),link('Classic workflows','classic'),button('Manage documents',()=>location.assign('/docs')))));
      return;
    }
    if(p==='analytics'){box.append(analytics(runs));return}
    if(p==='scheduled'){
      box.append(heading('Scheduled'),workerNote(),...(jobs.length?jobs.map(scheduleRow):[panel(note('Pick an agent and choose Schedule to plan your first task.'),link('Choose agent','discover'))]));return
    }
    if(p==='running'||p==='activity'){
      const list=runs.filter(r=>p==='activity'||active.includes(r.status));
      box.append(row(heading(tabs[p]),link('Analytics','analytics')),...(list.length?list.map(runRow):[note('No tasks here yet.')]));
      if(p==='running'&&list.length){
        for(const r of list.filter(r=>r.status==='queued').slice(0,2))advance(r.id);
        timer=setTimeout(()=>{if(!root.hidden)render()},5000);
      }
      return;
    }
    const search=input(query,'Search agents by name, skill or task...'),category=select(['All categories',...new Set(agents.map(a=>a.category).filter(Boolean))],filter),
      sort=select(['Recommended','Recently updated','Name','Top rated','Most used'],order),results=group('daStack');
    const count=id=>runs.filter(r=>r.agent===id).length;
    function paint(){
      query=search.value;filter=category.value;order=sort.value;
      const list=agents.filter(a=>({
        'my-agents':a.role==='Owner',workspace:a.visibility==='Workspace',shared:a.role==='Shared',favorites:a.favorite,
        templates:a.role==='Template',discover:a.visibility!=='Archived'
      })[p]&&(filter==='All categories'||filter===a.category)&&[a.name,a.category,a.description,...a.tools].join(' ').toLowerCase().includes(query.toLowerCase()));
      if(order!=='Recommended')list.sort((a,b)=>order==='Name'?a.name.localeCompare(b.name):order==='Recently updated'?b.updated-a.updated:
        order==='Top rated'?(b.rating||0)-(a.rating||0):count(b.id)-count(a.id));
      results.replaceChildren();
      if(p==='discover'&&!query&&filter==='All categories'&&order==='Recommended'){
        const recent=[...new Set(runs.map(r=>r.agent))].map(id=>list.find(a=>a.id===id)).filter(Boolean).slice(0,3);
        const tasks=runs.filter(r=>active.includes(r.status)).slice(0,3);
        if(!page&&tasks.length)results.append(heading('Running tasks'),...tasks.map(runRow));
        const suggested=list.filter(a=>recent.length?recent.some(b=>b.category===a.category)&&!recent.includes(a):['t0','t1','t2'].includes(a.id)).slice(0,3);
        if(!page&&recent.length)results.append(heading('Recently used'),grid(recent));
        if(!page&&suggested.length)results.append(heading(recent.length?'Recommended for you':'Featured agents'),grid(suggested));
        for(const a of [...recent,...suggested])list.splice(list.indexOf(a),1);
      }
      results.append(row(heading(tabs[p]||'Agent templates'),p==='discover'&&link('All templates ›','templates')));
      if(!list.length)results.append(panel(note(query?'No agents match this search.':'No agents here yet.'),link('Browse templates','templates')));
      else results.append(grid(list.slice(page*12,page*12+12)));
      if(list.length>12||page)results.append(row(page&&button('Previous',()=>{page--;paint()}),note('Page '+(page+1)),(page+1)*12<list.length&&button('Next',()=>{page++;paint()})));
    }
    search.oninput=category.onchange=sort.onchange=()=>{page=0;paint()};
    if(p==='discover'){
      const starters=agents.filter(a=>a.role==='Template').slice(0,3);
      const intro=group('tool-agent-copy',el('small','','AIRA AGENTS'),el('h3','','Start with a proven workflow'),note('Choose an existing agent template and customize its instructions, tools and approval steps before running it.'),row(primary('Browse templates',()=>go('templates')),link('Explore AI project catalog','project-catalog')));
      const picks=group('tool-agent-picks',...starters.map(a=>{
        const b=button('',()=>go(a.id),'tool-agent-choice');
        b.append(avatar(a),group('daInfo',el('strong','',a.name),note(a.category+' · Template')));return b;
      }));
      box.append(group('tool-agent-hero',intro,picks));
    }
    box.append(group('daFilters',search,category,sort),results);paint();
  }
  function spacePicker(){
    const picker=el('select');picker.add(new Option('No Space selected',''));
    for(const [sid,name] of Object.entries(cache.spaces))picker.add(new Option(name,sid));
    return picker;
  }
  function editor(box,a,section){
    box.replaceChildren();
    const editorOwner=owner,slot='aira:agentDraft:'+owner+':'+(a.id||'new'),saved=note('Drafts stay in this tab.');
    if(!draft&&!a.recovered){
      try{
        const old=JSON.parse(sessionStorage.getItem(slot));
        if(old&&old.rev===a.rev)box.append(row(button('Recover draft',()=>editor(box,{...old,id:a.id,recovered:true})),
          button('Discard draft',()=>{sessionStorage.removeItem(slot);editor(box,a)})));
      }catch{saved.textContent='Draft recovery unavailable'}
    }
    const editing=!!a.id,form=group('daStack'),fields={};
    const steps=(a.steps||[{tool:'Generate',instruction:'Complete the user’s request.'}]).map(s=>({...s}));
    const tools=new Set(a.tools||['Generate']),docs=new Set(a.docs||[]);
    if(!editing){
      const brief=input('','Describe the agent you want to build',true);
      box.append(panel(heading('Create with AI'),brief,button('Generate design',async()=>{const design=await api('/draft',{goal:brief.value});editor(box,design)})));
    }
    for(const [k,label] of Object.entries({name:'Agent name',category:'Category',description:'Short description',instructions:'Instructions',tone:'Tone',language:'Language'})){
      fields[k]=input(a[k]||(k==='tone'?'Professional':k==='language'?'Match user':''),label,k==='instructions');
    }
    const toolPanel=panel(heading('Tools'),note('Allow only the capabilities this workflow needs.'));
    for(const t of cache.tools){
      const [label,b]=check(t,tools.has(t));b.onchange=()=>b.checked?tools.add(t):tools.delete(t);toolPanel.append(label);
    }
    const files=group('daStack'),upload=el('input');
    upload.type='file';upload.accept='.pdf,.docx,.txt,.md,.csv,.json';upload.setAttribute('aria-label','Upload document');
    function fileList(){
      files.replaceChildren();
      for(const f of cache.docs){
        const [label,b]=check(f.name,docs.has(f.id));b.onchange=()=>b.checked?docs.add(f.id):docs.delete(f.id);files.append(label);
      }
    }
    const photo=el('input'),transcript=input('','Review extracted text before saving',true);
    photo.type='file';photo.accept='image/jpeg,image/png,image/webp';
    const scan=el('details');
    scan.append(el('summary','','Read text from an image'),note('Uses your AI quota and a vision-capable model. Verify text before attaching.'),photo,
      button('Transcribe',async()=>{
        const file=photo.files[0];
        if(!file||file.size>5*1024*1024)throw Error('Choose an image up to 5 MB.');
        const bitmap=await createImageBitmap(file),canvas=el('canvas');
        const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
        canvas.width=bitmap.width*scale;canvas.height=bitmap.height*scale;
        const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
        transcript.value=(await api('/ocr',{image:canvas.toDataURL('image/jpeg',0.86)})).text;
      }),transcript,button('Attach reviewed text',async()=>{
        if(!transcript.value.trim())throw Error('Review the text first.');
        await attach(new File([transcript.value],'transcription.txt',{type:'text/plain'}));
      }));
    upload.onchange=()=>attach(upload.files[0]);
    async function attach(file){
      if(!file)return;
      upload.disabled=true;
      try{
        const data=new FormData();data.append('file',file);
        const r=await fetch('/api/docs',{method:'POST',body:data}),j=await r.json();
        if(!r.ok)throw Error(j.error||'Upload failed');
        cache.docs.push(j.doc);docs.add(j.doc.id);fileList();autosave();toast(j.truncated?'Document truncated at the account limit.':'File attached');
      }catch(e){toast(e.message,true)}finally{upload.disabled=false}
    };
    const knowledge=panel(heading('Knowledge'),note('Private AIRA documents · up to 3 MB each. Selected documents are read in a Knowledge step.'),files,upload,scan);
    fileList();
    const flow=group('daStack');
    function draw(){
      flow.replaceChildren();
      steps.forEach((s,i)=>{
        const tool=select(cache.tools,s.tool),instruction=input(s.instruction,'Step instruction');
        const specialist=el('select');
        for(const a of cache.agents.filter(a=>a.role==='Template'))specialist.add(new Option(a.name,a.id));
        if(s.specialist)specialist.value=s.specialist;
        specialist.onchange=()=>s.specialist=specialist.value;
        tool.onchange=()=>{s.tool=tool.value;specialist.hidden=s.tool!=='Delegate';if(!specialist.hidden)specialist.onchange()};
        tool.onchange();instruction.oninput=()=>s.instruction=instruction.value;
        const move=j=>{steps.splice(j,0,steps.splice(i,1)[0]);draw()};
        flow.append(group('daStep',row(el('strong','',String(i+1)),tool,i>0&&button('↑',()=>move(i-1)),i<steps.length-1&&button('↓',()=>move(i+1)),
          steps.length>1&&button('Remove',()=>{steps.splice(i,1);draw()})),specialist,instruction));
      });
    }
    draw();
    const workflow=panel(heading('Workflow'),note('Each step passes its output to the next. Delegate asks a built-in specialist to contribute without calling extra tools. Finish with Generate or Review.'),flow,button('+ Add step',()=>{steps.push({tool:'Generate',instruction:''});draw()}));
    function value(raw=false){
      const cfg={rev:a.rev,steps:[...steps],docs:[...docs],tools:[...tools]};
      for(const k in fields)cfg[k]=fields[k].value;
      if(!raw&&docs.size&&!steps.some(s=>s.tool==='Knowledge')){
        cfg.steps.unshift({tool:'Knowledge',instruction:'Retrieve relevant passages'});if(!tools.has('Knowledge'))throw Error('Enable Knowledge to use your selected documents.');
      }
      return cfg;
    }
    const test=input('','Try a sample task',true),output=group('daStack');
    form.append(panel(heading(editing?'Edit agent':'Manual setup'),field('Name',fields.name),field('Description',fields.description),field('Category',fields.category),field('Instructions',fields.instructions),row(field('Tone',fields.tone),field('Language',fields.language))),
      toolPanel,knowledge,workflow);
    function autosave(){
      if(editorOwner!==K.user())return;
      try{sessionStorage.setItem(slot,JSON.stringify(value(true)));saved.textContent='Draft saved in this tab.'}
      catch{saved.textContent='Draft unavailable. Save manually.'}
    }
    form.oninput=autosave;
    form.addEventListener('change',autosave);
    form.addEventListener('click',e=>{if(e.target.closest('button'))setTimeout(autosave,0)},true);
    const testSpace=spacePicker();
    const preview=panel(heading('Test your agent'),note('Uses your AI quota. Test runs appear in Activity.'),test,field('Space for Space search',testSpace),button('Run test',async()=>{
      const result=await api('/preview/start',{...value(),goal:test.value,sourceSpace:testSpace.value});watch(output,result.id,serial,true);
    }),output);
    const save=primary('Save agent',async()=>{const result=await api(editing?'/'+a.id+'/save':'',value());try{sessionStorage.removeItem(slot)}catch{}draft=null;go(result.id)});
    box.append(group('daSplit',form,group('daStack',row(save,link('Cancel',a.id||'discover')),saved,preview)));
    const focus={tools:toolPanel,knowledge,workflows:workflow}[section];if(focus)requestAnimationFrame(()=>focus.scrollIntoView());
  }
  async function profile(box,a,section,requestId){
    const id=a.id,own=a.role==='Owner',runs=cache.runs.filter(r=>r.agent===id);
    if(own&&['edit','knowledge','tools','workflows','settings'].includes(section))return editor(box,a,section);
    const nav=(t,s)=>link(t,id+'/'+s,s===section?'daSelected':'');
    box.append(panel(row(avatar(a),heading(a.name),favorite(a)),note(a.description),row(nav('Chat','chat'),nav('Schedule','schedules'),nav('Memory','memory'),nav('Analytics','analytics'),
      own&&nav('Edit','edit'),own&&nav('Share','permissions'),own&&nav('Versions','versions'),button('Duplicate',()=>duplicate(a)))));
    if(section==='analytics'){box.append(analytics(runs),...runs.map(runRow));return}
    if(section==='memory'){
      const memory=input(a.memory,'Personal instructions and facts',true);
      box.append(panel(heading('Private memory'),note('Used for your future steps with this agent. Leave blank to forget.'),memory,
        primary('Save memory',()=>refresh('/'+id+'/personal',{memory:memory.value})),button('Clear memory',()=>confirm('Clear memory?')&&refresh('/'+id+'/personal',{memory:''}))));return
    }
    if(section==='schedules'){
      const task=input('','What should this agent do?',true),date=input('','Start time'),period=select(['Once','Hourly','Daily','Weekly']);
      date.type='datetime-local';
      box.append(panel(heading('Schedule a task'),workerNote(),task,field('Local start time',date),period,note('Requires a server worker. Each web query waits for approval. Editing the agent invalidates this schedule.'),
        primary('Schedule',async()=>{await api('/'+id+'/schedule',{goal:task.value,due:Math.floor(new Date(date.value).getTime()/1000),period:[0,3600,86400,604800][period.selectedIndex]});go('scheduled')})),
        ...cache.jobs.filter(j=>j.agent===id).map(scheduleRow));return
    }
    if(own&&['permissions','versions'].includes(section)){
      const detail=await api('/'+id);if(requestId!==serial)return;
      if(section==='versions'){
        for(const v of detail.versions)box.append(panel(heading('Version '+v.rev),note(when(v.changed)),text(JSON.stringify(v.body,null,2)),
          v.rev!==a.rev&&button('Restore',()=>confirm('Restore this version?')&&refresh('/'+id+'/restore',{rev:a.rev,restore:v.rev}))));
        return
      }
      const email=input('','Registered email'),visibility=select(['Private','Published','Workspace','Archived'],a.visibility),space=el('select');
      for(const [sid,name] of Object.entries(cache.spaces))space.add(new Option(name,sid));
      if(a.space)space.value=a.space;
      visibility.onchange=()=>space.hidden=visibility.value!=='Workspace';visibility.onchange();
      box.append(panel(heading('Access'),note('Anyone with access can read and duplicate instructions and workflows. Private documents and memory stay separate. Published agents are visible to all signed-in users. Direct invitations stay active until revoked.'),
        visibility,space,primary('Update visibility',()=>confirm('Set visibility to '+visibility.value+'?')&&refresh('/'+id+'/visibility',{visibility:visibility.value,space:space.value})),
        email,button('Grant access',()=>refresh('/'+id+'/share',{email:email.value})),...detail.shares.map(email=>row(text(email),button('Revoke',()=>refresh('/'+id+'/revoke',{email})))),
        button('Copy link',()=>K.copy(location.origin+'/agents/'+id)),
        button('Delete agent',async()=>{if(confirm('Delete this agent, its versions and schedules? Personal run history is retained.')){await api('/'+id+'/delete',{});go('my-agents')}})));
      return
    }
    const goal=input('','Give this agent a task…',true);
    const [semanticLabel,semantic]=check('Rerank selected excerpts using OpenAI embeddings',false);
    const attachments=group('daStack'),selected=new Set(a.docs);
    if(a.steps.some(s=>s.tool==='Knowledge')){
      attachments.append(note('Select your own documents for this task.'));
      for(const f of cache.docs){
        const [label,b]=check(f.name,selected.has(f.id));b.onchange=()=>b.checked?selected.add(f.id):selected.delete(f.id);attachments.append(label)
      }
      if(cache.semantic)attachments.append(semanticLabel);
      if(!cache.docs.length)attachments.append(button('Upload in Files',()=>location.assign('/docs')))
    }
    const source=spacePicker();
    if(a.steps.some(s=>s.tool==='Space search'))attachments.append(field('Search this Space for the current task',source),note('Relevant text will be sent to your configured AI model.'));
    const score=select(['Rate agent','1','2','3','4','5'],String(a.stars));
    box.append(panel(heading('New task'),goal,attachments,primary('Run agent',async()=>go('runs/'+(await api('/'+id+'/start',{rev:a.rev,goal:goal.value,docs:[...selected],sourceSpace:source.value,semantic:semantic.checked})).id))),
      panel(heading('How it works'),text(a.instructions),...a.steps.map((s,i)=>note((i+1)+' · '+s.tool+' — '+s.instruction)),
        row(score,button('Save rating',()=>refresh('/'+id+'/personal',{stars:score.selectedIndex})),button('Export configuration',()=>{
          const {name,category,tone,language,instructions,description,tools,steps}=a;
          K.download('agent.json',JSON.stringify({name,category,tone,language,instructions,description,tools,steps},null,2),'application/json')
        }))));
    if(runs.length)box.append(heading('Your conversations'),...runs.map(runRow));
  }
  const inFlight=new Set();
  async function advance(id){
    if(inFlight.has(id))return;
    inFlight.add(id);
    try{await api('/runs/'+id+'/advance',{})}
    catch(err){if(!err.message.includes('already changed'))toast(err.message,true)}
    finally{inFlight.delete(id)}
  }
  async function watch(box,id,seq,preview=false){
    clearTimeout(timer);
    try{
      const path='/runs/'+id,r=await api(path);
      if(seq!==serial||owner!==K.user())return;
      const {steps,name}=r.body,i=r.outputs.length,s=r.status,live=['queued','running'].includes(s);
      const action=(label,op)=>button(label,async()=>{const data=['approve','reject'].includes(op)?{approval_id:r.approval_id}:{};await api(path+'/'+op,data);await watch(box,id,seq,preview)});
      const progress=el('progress');progress.max=steps.length||1;progress.value=i;
      box.replaceChildren(panel(row(heading(name),el('small','daStatus',s)),text(r.goal),progress,note(i+' of '+steps.length+' steps'),
        ...steps.map((step,j)=>note((j<i?'✓ ':j===i?'→ ':'')+step.tool+' · '+step.instruction)),
        row(live&&action('Pause','pause'),s==='paused'&&action('Resume','resume'),s==='failed'&&steps.length>0&&action('Retry','retry'),active.includes(s)&&action('Cancel','cancel'))));
      if(s==='approval')box.append(panel(heading('Approval needed'),text(steps[i].tool==='Web search'?'Send this query to web search?\n'+r.goal.slice(0,200):steps[i].instruction),row(action('Approve','approve'),action('Reject','reject'))));
      if(s==='completed'){
        const answer=r.outputs.at(-1),title=short(r.goal);
        box.append(panel(heading('Result'),text(answer),row(button('Copy',()=>K.copy(answer)),button('PDF',()=>K.makeFile('pdf',title,answer)),
          button('Excel',()=>K.makeFile('xlsx',title,answer)),button('Slides',()=>K.makeFile('pptx',title,answer)),
          button('CSV',()=>K.downloadFrom('/api/agents'+path+'/download/csv','aira-agent.csv')),
          button('ZIP',()=>K.downloadFrom('/api/agents'+path+'/download/zip','aira-agent.zip')),
          button('Word',()=>K.makeFile('docx',title,answer)),button('Markdown',()=>K.download('result.md',answer,'text/markdown')),
          button('Save to library',async()=>{const saved=await api(path+'/library',{});toast(saved.already_saved?'Already saved to library':'Saved to library')}))));
        const art=el('details'),prompt=input(answer.slice(0,500),'Describe your illustration',true),image=el('img');
        image.alt='Generated illustration';image.hidden=true;
        art.append(el('summary','','Create an illustration'),note('Review the prompt before sending it to your image provider. Uses image quota.'),prompt,
          button('Generate image',async()=>{
            const res=await fetch('/api/image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:prompt.value})});
            const data=await res.json();if(!res.ok)throw Error(data.error||'Image generation failed.');
            image.src=data.image||'/api/items/'+data.id+'/image';image.hidden=false;
          }),image);
        box.append(art);
        if(!r.body.test&&cache.agents.some(a=>a.id===r.agent)){
          const follow=input('','Ask a follow-up…',true);
          box.append(panel(follow,primary('Continue',async()=>go('runs/'+(await api('/'+r.agent+'/start',{rev:r.rev,prior:id,goal:follow.value})).id))));
        }
        const grade=input(r.grade,'Evaluation notes',true);
        const rubric=input('','What should a good answer include?');
        box.append(panel(heading('Evaluation'),rubric,button('Review with AI',async()=>{
          const review=await api(path+'/evaluate',{rubric:rubric.value});grade.value=review.evaluation;
        }),grade,button('Save evaluation',async()=>{await api(path+'/grade',{grade:grade.value});toast('Evaluation saved')})));
      }
      if(s==='completed'&&inFlight.has(id)===false&&box.dataset.live===id)toast('Completed · '+name);
      box.dataset.live=live?id:'';
      const log=panel(heading('Activity'),...r.events.map(e=>note(when(e.time)+' · '+e.message)));
      r.outputs.forEach((o,j)=>{
        const details=el('details');details.append(el('summary','',steps[j].tool+' output'),text(o));log.append(details)
      });
      box.append(log);
      if(!active.includes(s)&&!preview)box.append(row(button('Delete run',async()=>{if(confirm('Delete this run?')){await api(path+'/delete',{});go('activity')}})));
      if(live){
        if(s==='queued'||Date.now()/1000-r.updated>180)advance(id);
        timer=setTimeout(()=>watch(box,id,seq,preview),1300);
      }
    }catch(e){if(seq===serial)box.replaceChildren(note(e.message),button('Refresh',()=>watch(box,id,seq,preview)))}
  }
  async function render(){
    const seq=++serial;
    clearTimeout(timer);
    if(owner!==K.user()){owner=K.user();cache=draft=null;query='';page=0;filter='All categories'}
    if(!owner)return K.needLogin(root,'Agents');
    const [p='discover',sub]=path();
    if(p==='classic')return legacy.show(root);
    const box=group('daStack'),main=group('daHub',group('daHeader',group('daInfo',el('h2','','Agents'),note('Create and manage AI agents that work for you.')),
      row(button(layout==='Grid'?'☷ List':'⊞ Grid',()=>{layout=layout==='Grid'?'List':'Grid';render()}),link('Settings','settings'),button('Automation & apps',()=>window.AiraAutomation?.open()),button('+ Create agent',()=>{draft=null;go('create')},'daPrimary'))),
      group('daTabs',...Object.entries(tabs).map(([k,v])=>link(v,k,p===k?'daSelected':''))),box);
    root.replaceChildren(main);box.append(note('Loading agents…'));
    try{
      const data=await api();if(seq!==serial||owner!==K.user())return;
      cache=data;box.replaceChildren();
      const a=data.agents.find(a=>a.id===p);
      if(p==='create')editor(box,draft||{});
      else if(p==='runs'||p==='approvals')await watch(box,sub,seq);
      else if(a)await profile(box,a,sub,seq);
      else if(p in tabs||['settings','analytics','templates'].includes(p))browse(box,p);
      else box.append(note('Agent unavailable.'),link('Discover agents','discover'));
    }catch(e){box.replaceChildren(note(e.message),button('Retry',render))}
  }
  document.addEventListener('aira:update',()=>{
    if(owner&&owner!==K.user()){
      for(const k of Object.keys(sessionStorage))if(k.startsWith('aira:agentDraft:'+owner+':'))sessionStorage.removeItem(k);
      cache=draft=null;
    }
  });
  V.agents={mount(){},show(n){root=n;return render()}};
})();
