// AIRA unified inventory. Uses the existing authenticated Space and personal Library routes.
// No local persistence, mock items or automatic data mutations.
export function workspaceUI(ctx){
 const {E,B,I,A,input,select,row,small,icon,empty,modal,menu,request,create,spaceForm,openSpace,openItem,fileMenu,toast,canEdit,member,stamp,when}=ctx;
 const state={tab:'Suggested',scope:'All',query:'',grid:null,sort:'Last modified'};
 let generation=0,controller=null;
 const api='/api/spaces',types=['Suggested','All','Files','Spaces','Pages','Slides','Sheets','Images','Sites','Meetings'];
 const icons={Space:'Folder',Page:'FileText',Document:'BookOpen',Sheet:'Table2',Slides:'Presentation',Canvas:'Palette',Folder:'Folder',Link:'Link',File:'File',Chat:'MessageCircle',Image:'Palette'};
 const meeting=x=>['Page','Document'].includes(x.kind)&&(!!x.meeting||/^meeting notes\b/i.test(x.name||''));
 const templates=[
  {title:'To-do list',kind:'Page',icon:'Check',desc:'Capture your priorities and check off completed tasks.',body:'<h1>To-do list</h1><h2>Today</h2><p><input type="checkbox"> First priority</p><p><input type="checkbox"> Next action</p><h2>Later</h2><p><input type="checkbox"> Follow-up</p>'},
  {title:'Weekly business review',kind:'Page',icon:'FileText',desc:'Review results, goals and next steps.',body:'<h1>Weekly business review</h1><h2>Highlights</h2><p>What went well this week?</p><h2>Metrics</h2><p>Revenue, costs and key indicators</p><h2>Challenges and decisions</h2><p>What needs attention?</p><h2>Next week</h2><p><input type="checkbox"> Set the next priority</p>'},
  {title:'Project tracker',kind:'Sheet',icon:'Table2',desc:'Keep milestones, owners and deadlines together.',body:JSON.stringify([{name:'Project tracker',rows:[['Task','Owner','Status','Due date','Notes'],['Define scope','','Not started','',''],['Milestone 1','','Not started','',''],['Review and deliver','','Not started','','']]}])},
  {title:'Meeting notes',kind:'Page',icon:'CalendarClock',desc:'Save decisions, attendees and action items as a page.',body:'<h1>Meeting notes</h1><h2>Date and attendees</h2><p><br></p><h2>Agenda</h2><p><br></p><h2>Discussion and decisions</h2><p><br></p><h2>Action items</h2><p><input type="checkbox"> Action · owner · due date</p>'}
 ];
 function cancel(){controller?.abort();controller=null;generation++}
 function reset(){cancel();Object.assign(state,{tab:'Suggested',scope:'All',query:'',grid:null,sort:'Last modified'})}
 function useTemplate(t){if(!canEdit())return toast('Choose a space you own or can edit first.');create(t.kind,t.body,t.title)}
 function browseTemplates(){
  modal('Browse all templates',templates.map(t=>{
   const b=B('',()=>{ctx.closeDialog();useTemplate(t)},t.icon,'hub-template-dialog wide');
   b.append(E('div','',E('strong','',t.title),small(t.desc)));return b
  }))
 }
 function templateSection(){
  const cards=E('div','hub-templates');
  for(const t of templates.slice(0,3)){
   const card=B('',()=>useTemplate(t),'','hub-template');
   card.append(E('div','template-art '+t.kind,icon(t.icon,29),E('span','template-lines','')),E('strong','',t.title),small(t.desc));cards.append(card)
  }
  return E('section','hub-template-section',E('div','hub-section-heading',E('div','',E('h2','','Start with a template'),small('Ready-to-edit starting points for this space.')),B('Browse all templates',browseTemplates,'ChevronRight','border')),cards)
 }
 function createMenu(e){
  const entries=[['Create space',()=>spaceForm(),'Plus']];
  if(canEdit())entries.push(['Create page',()=>create('Page'),'FileText'],['Create slides',()=>create('Slides'),'Presentation'],
   ['Create sheet',()=>create('Sheet'),'Table2'],['Create meeting notes',()=>useTemplate(templates[3]),'CalendarClock'],
   ['Upload files',ctx.upload,'Upload'],['Add site link',()=>create('Link'),'Link'],['New folder',()=>create('Folder'),'Folder'],['New AI chat',ctx.newChat,'MessageCircle'],['More file types and tools',ctx.moreMenu,'Ellipsis']);
  entries.push(['Create site',()=>location.assign('/chat#/builder'),'Globe'],['Create image',()=>location.assign('/chat#/image'),'Palette']);
  menu(e,entries)
 }
 function notifications(){
  const s=ctx.space(),p=ctx.prefs();
  const events=s.activity.slice(0,30).map(a=>E('div','hub-activity',icon('History'),E('div','grow',E('strong','',a.event),small(member(a.by)+' · '+stamp(a.at)))));
  modal('Notifications · '+s.name,[small('Recent activity in this space.'),...(events.length?events:[empty('No notifications yet','Recent activity will appear here.','Bell')]),B(p.notify===false?'Enable activity alerts':'Disable activity alerts',async e=>{await ctx.setPref('notify',ctx.prefs().notify===false);e.currentTarget.textContent=ctx.prefs().notify===false?'Enable activity alerts':'Disable activity alerts'},'Bell','border')])
 }
 const spaceEntry=x=>({sid:x.id,id:x.id,name:x.name,kind:'Space',updated:x.updated,spaceName:'Workspace',owner:x.owner,trash:!!x.trash,spaceTrash:!!x.trash,archived:!!x.archived});
 const itemEntry=(space,x)=>({sid:space.id,id:x.id,name:x.name,kind:x.kind,meeting:['Page','Document'].includes(x.kind)&&/^\s*<h1>\s*Meeting notes\s*<\/h1>/i.test(x.body||''),updated:x.updated,created:x.created,spaceName:space.name,owner:space.owner,trash:!!(space.trash||x.trash),itemTrash:!!x.trash,spaceTrash:!!space.trash,archived:!!space.archived,mime:x.mime||'',blob:!!x.blob});
 function localItems(){const s=ctx.space();return [...ctx.user().spaces.map(spaceEntry),...Object.values(s.items).map(x=>itemEntry(s,x))]}
 async function inventory(signal,valid,previous=null){
  let entries=localItems(),failures=0,remaining=0,loaded=new Set();const account=ctx.user().me,active=ctx.space().id;
  const fail=e=>{if(e.status===401&&valid())ctx.sessionLost();else if(e.name!=='AbortError')failures++};
  try{
   const latest=await request(api,undefined,signal);
   if(!valid())return null;
   if(latest.me!==account){ctx.sessionLost();return null}
   if(!latest.spaces.some(x=>x.id===active)){location.replace('/spaces');return null}
   entries=latest.spaces.map(spaceEntry);
   const current=latest.spaces.find(x=>x.id===active);
   entries.push(...Object.values(ctx.space().items).map(x=>itemEntry({...ctx.space(),trash:current.trash,archived:current.archived},x)));
   const allowed=new Map(latest.spaces.map(x=>[x.id,x]));
   if(previous){
    loaded=new Set([...previous.loaded].filter(id=>allowed.has(id)));
    // Only counters/metadata are kept, and newly revoked memberships disappear.
    for(const x of previous.entries)if(x.kind!=='Space'&&x.sid!==active&&allowed.has(x.sid)&&loaded.has(x.sid)){
     const newest=allowed.get(x.sid);entries.push({...x,spaceName:newest.name,owner:newest.owner,trash:!!(newest.trash||x.itemTrash),spaceTrash:!!newest.trash,archived:!!newest.archived})
    }
   }
   const others=latest.spaces.filter(x=>x.id!==active&&!loaded.has(x.id));
   const batch=others.slice(0,10);remaining=Math.max(0,others.length-batch.length);
   for(let i=0;i<batch.length;i+=3){
    await Promise.all(batch.slice(i,i+3).map(async x=>{
     loaded.add(x.id);
     try{
      const data=await request(api+'/'+x.id,undefined,signal);
      if(valid())for(const item of Object.values(data.space.items||{}))entries.push(itemEntry(data.space,item))
     }catch(e){fail(e);if(e.status===403||e.status===404)entries=entries.filter(y=>y.sid!==x.id)}
    }));
    if(!valid())return null
   }
   // Library images belong to the authenticated account, not the current Space.
   const images=await request('/api/items?kind=image',undefined,signal);
   if(!valid())return null;
   for(const x of images.items||[]){
    const updated=typeof x.created==='number'?x.created:Date.parse(x.created)/1000;
    entries.push({id:x.id,name:x.title,kind:'Image',spaceName:'Private image library',owner:account,libraryImage:true,updated:Number.isFinite(updated)?updated:0,trash:false})
   }
  }catch(e){fail(e)}
  return valid()?{entries,failures,remaining,loaded}:null
 }
 function matches(x){
  if(state.scope==='Trash'?!x.trash:x.trash||x.archived)return false;
  if(state.scope==='Shared with you'&&(x.owner===ctx.user().me||x.libraryImage))return false;
  switch(state.tab){
   case 'Files':if(x.kind==='Space'||x.kind==='Link'||x.libraryImage)return false;break;
   case 'Spaces':if(x.kind!=='Space')return false;break;
   case 'Pages':if(!['Page','Document'].includes(x.kind)||meeting(x))return false;break;
   case 'Slides':if(x.kind!=='Slides')return false;break;
   case 'Sheets':if(x.kind!=='Sheet')return false;break;
   case 'Images':if(x.kind!=='Image'&&!x.mime?.startsWith('image/'))return false;break;
   case 'Sites':if(x.kind!=='Link')return false;break;
   case 'Meetings':if(!meeting(x))return false;break;
  }
  return !state.query.trim()||(x.name+' '+x.spaceName+' '+x.kind).toLowerCase().includes(state.query.trim().toLowerCase())
 }
 const typeOf=x=>x.kind==='Link'?'Site link':meeting(x)?'Meeting notes':x.libraryImage||x.mime?.startsWith('image/')?'Image':x.kind;
 async function open(x){
  if(x.trash)return;
  if(x.libraryImage){
   const img=E('img','preview');img.src='/api/items/'+encodeURIComponent(x.id)+'/image';img.alt=x.name;
   modal(x.name,[small('Private image library. Not shared with this space.'),img,A('Open Images','/chat#/image','Palette')]);return
  }
  if(x.kind==='Space')return openSpace(x.sid);
  if(x.sid===ctx.space().id)return openItem(x.id);
  // Fetch and verify the source Space again before opening an item.
  await openSpace(x.sid,x.id)
 }
 async function manageTrash(x){
  // Existing trash controls are owner-checked. Do not extend the toggle-only
  // mutation to cross-space inventory rows, where a stale status could reverse it.
  if(!x.trash||x.owner!==ctx.user().me)return;
  await openSpace(x.sid);
  if(x.kind!=='Space'&&!ctx.space().trash)await ctx.openTrash();
 }
 function list(root,entries,failures,loading){
  const sorted=entries.filter(matches).sort((a,b)=>state.sort==='Name'?a.name.localeCompare(b.name):state.sort==='File type'?typeOf(a).localeCompare(typeOf(b)):state.sort==='Space'?a.spaceName.localeCompare(b.spaceName):state.sort==='Date created'?((b.created||0)-(a.created||0)):((b.updated||0)-(a.updated||0)));
  const result=state.tab==='Suggested'&&!state.query&&state.scope==='All'?sorted.slice(0,10):sorted;
  root.replaceChildren();
  if(loading)root.append(E('p','hub-status','Loading items you can access…'));
  if(failures)root.append(E('p','hub-status danger','Some items could not be loaded. Refresh to try again.'));
  if(!result.length&&!loading){
   const messages={Meetings:['No meeting notes yet','Create a meeting notes page to record decisions.','CalendarClock'],Images:['No images yet','Saved generated images and space uploads appear here.','Palette'],Sites:['No site links yet','Open Site Builder to create a site or add a link to this space.','Globe'],Trash:['Trash is empty','Trashed files and spaces you own appear here.','Trash2']};
   const info=messages[state.scope==='Trash'?'Trash':state.tab]||['No items yet','Items you can access will appear here.','FolderOpen'];
   root.append(empty(state.query?'No matching items':info[0],state.query?'Try another name or space.':info[1],info[2]));return
  }
  const group=E('div',(state.grid??!!ctx.prefs().grid)?'hub-items hub-grid':'hub-items hub-list');
  for(const x of result){
   const type=typeOf(x),symbol=icons[x.kind]||'File';
   let art=E('span','tint '+(x.kind==='Space'?'Folder':x.kind),icon(symbol,20));
   if(x.libraryImage||x.mime?.startsWith('image/')&&x.blob){
    const img=E('img','hub-thumb');img.src=x.libraryImage?'/api/items/'+encodeURIComponent(x.id)+'/image':api+'/'+x.sid+'/file/'+x.id;img.alt=x.name;img.loading='lazy';art=img;
   }
   const openButton=B('',()=>open(x),'','hub-item-open');openButton.append(art,E('span','hub-item-copy',E('strong','cut',x.name),small(type+' · '+x.spaceName)));openButton.disabled=x.trash;
   const line=E('div','hub-item',openButton,small(x.updated?when(x.updated):''));
   if(x.trash&&x.owner===ctx.user().me)line.append(B('Manage trash',()=>manageTrash(x),'Trash2','border'));
   else if(!x.libraryImage&&!x.trash&&x.kind!=='Space'&&x.sid===ctx.space().id&&ctx.space().items[x.id]){
    line.append(I('Ellipsis','Options for '+x.name,e=>fileMenu(e,ctx.space().items[x.id])));
    line.oncontextmenu=e=>fileMenu(e,ctx.space().items[x.id])
   }
   group.append(line)
  }
  root.append(E('div','hub-count',small(result.length+' '+(result.length===1?'item':'items')+(state.tab==='Suggested'?' suggested':''))),group)
 }
 function view(){
  const root=E('section','hub-workspace'),tabs=E('div','hub-tabs'),panel=E('div','hub-results'),note=E('p','hub-status');
  tabs.setAttribute('aria-label','Workspace item types');panel.setAttribute('aria-label','Workspace items');
  panel.id='hubResults';panel.setAttribute('aria-live','polite');
  let entries=localItems(),loading=true,failures=0,snapshot=null;
  const more=E('div','hub-load-more'),createSlot=E('div','hub-create-slot');
  function drawCreate(){
   const action={
    Files:['Upload files',ctx.upload,'Upload'],Spaces:['Create space',()=>spaceForm(),'Plus'],
    Pages:['Create page',()=>create('Page'),'Plus'],Slides:['Create slides',()=>create('Slides'),'Plus'],
    Sheets:['Create sheet',()=>create('Sheet'),'Plus'],Images:['Create image',()=>location.assign('/chat#/image'),'Plus'],
    Sites:['Create site',()=>location.assign('/chat#/builder'),'Plus'],Meetings:['Create meeting notes',()=>useTemplate(templates[3]),'Plus']
   }[state.tab]||['Create',createMenu,'Plus'];
   const b=B(action[0],action[1],action[2],'primary');
   b.disabled=state.scope==='Trash'||(['Files','Pages','Slides','Sheets','Meetings'].includes(state.tab)&&!canEdit());
   createSlot.replaceChildren(b)
  }
  const draw=()=>{drawCreate();list(panel,entries,failures,loading);note.textContent=state.tab==='Meetings'?'Meeting notes are saved pages; live recording is not connected.':state.tab==='Sites'?'Saved Space links appear here; websites may be created using Site Builder.':'';
   more.replaceChildren();if(snapshot?.remaining){const b=B('Load more spaces',()=>refresh(true),'FolderOpen','border');b.disabled=loading;more.append(small('Item search includes loaded spaces. '+snapshot.remaining+' more spaces remain.'),b)}
  };
  const makeTabs=()=>{tabs.replaceChildren();for(const name of types){
   const b=B(name,()=>{state.tab=name;makeTabs();draw()},'','hub-tab '+(state.tab===name?'active':''));
   b.setAttribute('aria-pressed',String(state.tab===name));b.setAttribute('aria-controls','hubResults');tabs.append(b)
  }};
  const needle=input('Search all your items',state.query);needle.className='hub-search';needle.type='search';
  needle.oninput=()=>{state.query=needle.value;if(state.query&&state.tab==='Suggested'){state.tab='All';makeTabs()}draw()};
  const scope=select(['All','Shared with you','Trash'],state.scope,v=>{state.scope=v;if(v!=='All'&&state.tab==='Suggested'){state.tab='All';makeTabs()}draw()},'Item visibility');
  const order=select(['Last modified','Name','Date created','File type','Space'],state.sort,v=>{state.sort=v;draw()},'Sort items');
  const layouts=E('div','hub-view-buttons');
  const drawLayout=()=>{layouts.replaceChildren(...[['List','List view',false],['Grid2x2','Grid view',true]].map(([sym,label,val])=>{
   const b=I(sym,label,()=>{state.grid=val;drawLayout();draw()});b.setAttribute('aria-pressed',String((state.grid??!!ctx.prefs().grid)===val));return b
  }))};
  const account=ctx.user().me,active=ctx.space().id;
  async function refresh(append=false){
   cancel();controller=new AbortController();const token=generation,signal=controller.signal;
   const valid=()=>!signal.aborted&&token===generation&&root.isConnected&&ctx.user().me===account&&ctx.space().id===active&&!ctx.lost();
   loading=true;draw();const result=await inventory(signal,valid,append?snapshot:null);
   if(!result||!valid())return;
   snapshot=result;entries=result.entries;failures=result.failures;loading=false;draw()
  }
  root.append(E('div','hub-items-heading',E('div','',E('h2','','All your items'),small('Spaces, files and private images in one view.')),createSlot),tabs,
   E('div','hub-filters',E('div','hub-searchbox',icon('Search'),needle),scope,order,layouts,I('RefreshCw','Refresh items',()=>refresh(false))),note,panel,more);
  makeTabs();drawLayout();draw();queueMicrotask(()=>{if(root.isConnected)refresh().catch(ctx.error)});
  return root
 }
 return {state,reset,cancel,templateSection,createMenu,notifications,view}
}
