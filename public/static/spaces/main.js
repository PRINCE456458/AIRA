import {editor,convert,saveAs,decode} from './editors.js?v=workspace-tabs-20270102';
import {workspaceUI} from './hub.js';
const {icons,csv}=window.spDeps;
const $=s=>document.querySelector(s),body=document.body,header=$('header'),nav=$('nav'),main=$('main'),aside=$('aside'),dialog=$('dialog'),popup=$('#menu');
const kinds={Page:'FileText',Document:'BookOpen',Sheet:'Table2',Slides:'Presentation',Canvas:'Palette',Folder:'Folder',Link:'Link',File:'File',Chat:'MessageCircle'};
const labels={Page:'Pages',Document:'Documents',Sheet:'Sheets',Slides:'Slides',Canvas:'Canvas',File:'Files',Link:'Links',Chat:'Chats',Folder:'Folders'};
const E=(tag,cls='',...children)=>{const e=document.createElement(tag);e.className=cls;e.append(...children.filter(x=>x!=null));return e};
const row=(...x)=>E('div','row',...x),small=t=>E('small','',t),h=t=>E('h3','',t),cut=t=>E('span','cut',t);
const when=n=>new Date(n*1000).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
const stamp=n=>new Date(n*1000).toLocaleString();
function icon(name,size=17){
 const create=t=>document.createElementNS('http://www.w3.org/2000/svg',t),svg=create('svg');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
 for(const [type,attrs] of icons[name]||icons.File){const item=create(type);for(const k in attrs)item.setAttribute(k,attrs[k]);svg.append(item)}
 return svg;
}
function B(label,action,sym,cls=''){
 const b=E('button',cls,sym?icon(sym):null,label);b.type='button';b.onclick=action;return b
}
function I(name,title,action){const b=B('',action,name,'icon');b.setAttribute('aria-label',title);b.title=title;return b}
function A(text,href,sym){const a=E('a','',sym?icon(sym):null,text);a.href=href;return a}
function input(placeholder='',value='',type='text'){const e=E('input');e.type=type;e.value=value;e.placeholder=placeholder;e.setAttribute('aria-label',placeholder);return e}
function select(list,value,fn,title='Options'){
 const s=E('select');s.setAttribute('aria-label',title);
 for(const v of list)s.add(Array.isArray(v)?new Option(v[1],v[0]):new Option(v,v));
 if(value!=null)s.value=value;
 s.onchange=()=>fn?.(s.value);return s
}
const field=(name,e)=>E('label','',name,e);
let toastTimer;
function toast(msg){const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,3800)}
function error(e){if(e.name==='AbortError')return;const msg=e.message||String(e);if(dialog.open){dialog.querySelector('.danger')?.remove();dialog.append(E('p','danger',msg))}else toast(msg)}
window.addEventListener('unhandledrejection',e=>{error(e.reason);e.preventDefault()});
function modal(title,children,submit,label='Save'){
 dialog.close();const f=E('form','',E('h2','',title),...children);
 const cancel=B(submit?'Cancel':'Close',()=>dialog.close(),'','border'),ok=E('button','primary',label);
 f.append(E('div','row actions',cancel,submit?ok:null));
 f.onsubmit=async e=>{e.preventDefault();if(!submit)return;ok.disabled=true;try{await submit();if(dialog.contains(f))dialog.close()}catch(e){error(e)}finally{ok.disabled=false}};
 dialog.replaceChildren(f);dialog.showModal()
}
function menu(e,entries){
 e.preventDefault();const rect=e.currentTarget?.getBoundingClientRect()||{left:e.clientX,bottom:e.clientY};popup.replaceChildren();
 for(const entry of entries.filter(Boolean)){
  const [title,fn,sym]=entry;
  popup.append(B(title,ev=>{popup.hidden=true;return fn(ev)},sym,'wide'))
 }
 popup.hidden=false;
 popup.style.left=Math.max(6,Math.min(innerWidth-popup.offsetWidth-8,e.clientX||rect.left))+'px';
 popup.style.top=Math.max(6,Math.min(innerHeight-popup.offsetHeight-8,e.clientY||rect.bottom))+'px'
}
document.addEventListener('pointerdown',e=>{if(!popup.contains(e.target))popup.hidden=true});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){popup.hidden=true;closeSides()}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&s&&!dialog.open){e.preventDefault();search()}});
let user,s,sessionEmail='',prefs={},files={},current='',folder='',filter='',library='',tab='AI',sort='Last modified',chat='',draft=[],pending,saveTimer,saving,aiRequest,online=[],size=0,activeEditor;
// Open tabs are ephemeral and scoped to the currently authorized Space.
let openTabs=[];
const tabEligible=x=>x&&!x.trash&&!['Folder','Chat'].includes(x.kind);
function rememberTab(id){if(tabEligible(files[id])&&!openTabs.includes(id))openTabs.push(id)}
function pruneTabs(){openTabs=openTabs.filter(id=>tabEligible(files[id]));if(!sessionLost)rememberTab(current)}
const api='/api/spaces',path=()=>api+'/'+s.id,smallScreen=()=>innerWidth<=1020;
const member=id=>id===s.owner?s.ownerName:s.members[id]?.name||'Former member';
const canEdit=()=>['Owner','Admin','Editor'].includes(s.role)&&!s.archived&&!s.trash;
const owner=()=>s.role==='Owner';
const details=(title,open=true)=>{const e=E('details','',E('summary','',title));e.open=open;return e};
async function request(url,data,signal){
 const r=await fetch(url,data===undefined?{signal}:{method:'POST',body:data instanceof FormData?data:JSON.stringify(data),headers:data instanceof FormData?{}:{'Content-Type':'application/json'},signal});
 const value=await r.json().catch(()=>({error:'Unexpected server response'}));
 if(!r.ok){const e=Error(value.error||'Request failed');e.status=r.status;throw e}return value
}
const hub=workspaceUI({E,B,I,A,input,select,row,small,icon,empty,modal,menu,request,create,spaceForm,openSpace,openItem,fileMenu,toast,canEdit,member,stamp,when,
 space:()=>s,user:()=>user,prefs:()=>prefs,setPref,error,refresh:()=>showMain(),lost:()=>sessionLost,sessionLost:()=>{sessionLost=true;showSessionPanel(true)},
 openTrash:()=>goLibrary('Trash'),closeDialog:()=>dialog.close(),upload:()=>$('#uploads').click(),moreMenu:newMenu,newChat:()=>{chat='';draft=[];side('AI');aside.querySelector('textarea')?.focus()}});
function assign(next){s=next;files=next.items}
async function change(op,d={}){
 const id=s.id;
 const r=await request(path(),{...d,op});
 if(s.id!==id)throw Error('Space changed');
 if(r.space&&r.space.rev>=s.rev)assign(r.space);
 return r
}
function closeSides(){body.classList.remove('showLeft','showRight')}
function toggle(which,force=false){
 if(smallScreen()){const visible=body.classList.contains('show'+which);closeSides();if(force||!visible)body.classList.add('show'+which)}
 else if(force)body.classList.remove('hide'+which);else body.classList.toggle('hide'+which)
}
$('#veil').onclick=closeSides;
for(const side of ['left','right']){
 const bar=$('#'+side);
 bar.onpointerdown=e=>{bar.setPointerCapture(e.pointerId);bar.onpointermove=ev=>{
 const w=Math.min(Math.min(innerWidth*.37,540),Math.max(210,side==='left'?ev.clientX:innerWidth-ev.clientX));
 body.style.setProperty(side==='left'?'--a':'--b',w+'px')
 }};
 bar.onlostpointercapture=()=>bar.onpointermove=null
}
function scheduleSave(value){
 if(!canEdit())return;
 const x=files[current];
 pending={id:x.id,body:value,rev:pending?.rev??x.rev,merge:true};
 const status=$('#saveStatus');if(status)status.textContent='Unsaved';
 clearTimeout(saveTimer);saveTimer=setTimeout(()=>flush().catch(error),850)
}
async function flush(){
 clearTimeout(saveTimer);
 if(saving)await saving;
 if(!pending)return;
 const p=pending;
 saving=(async()=>{
   try{
    const result=await change('save',p);
    if(result.merged){
     if(pending!==p)throw Object.assign(Error('Edit continued during merge. Save a conflict copy.'),{status:409});
     pending=null;showMain();toast('Merged your changes with another editor’s changes.')
    }
    if(pending===p)pending=null;else if(pending?.id===p.id)pending.rev=result.space.items[p.id].rev;
    if($('#saveStatus'))$('#saveStatus').textContent=pending?'Unsaved':'Saved';
   }catch(e){
    if($('#saveStatus'))$('#saveStatus').textContent='Save failed';
    if(e.status===409&&confirm('A newer version exists. Save your draft as a separate copy?')){
      const x=files[p.id],r=await change('create',{name:x.name+' (conflict copy)',kind:x.kind,body:pending.body,parent:x.parent});
      pending=null;current=r.id;render()
    }else throw e
   }finally{saving=null}
 })();await saving;if(pending)await flush()
}
window.addEventListener('beforeunload',e=>{if(pending){e.preventDefault();e.returnValue=true}});
async function presence(save=false){
 if(!s)return;
 const id=s.id;
 try{
 const r=await request(path()+'/presence',save?{prefs}:{});if(id!==s?.id)return;
 online=r.online;for(const a of document.querySelectorAll('.avatar'))a.classList.toggle('online',online.includes(+a.dataset.id));
 if(r.rev>s.rev&&!pending&&!saving&&!dialog.open&&!aiRequest){
  const v=await request(path());if(id!==s?.id||pending||saving||v.space.rev<=s.rev)return;
  const changed=files[current]?.rev!==v.space.items[current]?.rev||files[current]?.name!==v.space.items[current]?.name||s.role!==v.space.role||s.archived!==v.space.archived;
  assign(v.space);if(current&&(!files[current]||files[current].trash))current='';
  if(chat&&files[chat]?.trash){chat='';draft=[]}
  if(changed||!current)render();else{renderOpenTabs();navigation();if(!aside.contains(document.activeElement))assistant()}
  if(prefs.notify!==false)toast(s.activity[0]?.event||'Space updated')
 }
 }catch(e){
  if(e.status===401){aiRequest?.abort();sessionLost=true;showSessionPanel(true);return}
  if(e.status===403||e.status===404){aiRequest?.abort();pending=null;location.replace('/spaces')}else throw e
 }
}
let checking=false,sessionLost=false;
async function sync(){
 if(!checking&&!sessionLost&&!document.hidden&&s){
  checking=true;try{await presence()}catch{}finally{checking=false}
 }
 setTimeout(sync,current&&s&&Object.keys(s.members).length?1600:5000)
}
setTimeout(sync,2000);
function setPref(key,value){prefs[key]=value;return presence(true)}
function route(id='',file=''){history.replaceState(null,'','/spaces?space='+encodeURIComponent(id)+(file?'&item='+encodeURIComponent(file):''))}
let switching=0;
async function openSpace(id,file=''){
 const sequence=++switching;
 await flush();aiRequest?.abort();aiRequest=null;closeSides();popup.hidden=true;
 mentions.clear();proposal=null;question='';options={web:false,deep:false,out:''};
 if(voice){voice.onresult=voice.onend=voice.onerror=null;voice.abort();voice=null}
 if(!/^[a-f0-9]{20}$/.test(id))throw Error('Invalid Space link.');
 const result=await request(api+'/'+id);
 const listing=await request(api);if(sequence!==switching)return;await flush();if(sequence!==switching)return;if(s?.id!==id)openTabs=[];user=listing;assign(result.space);prefs=result.prefs;size=result.size;
 folder=current=filter=library=chat='';draft=[];tab='AI';sort='Last modified';hub.reset();
 if(file&&files[file]&&!files[file].trash){if(files[file].kind==='Folder')folder=file;else if(files[file].kind==='Chat')chat=file;else current=file}
 if(current){folder=files[current].parent;rememberTab(current)}
 route(id,file);render();presence();
}
function render(){
 header.replaceChildren(I('PanelLeft','Toggle navigation',()=>toggle('Left')));
 const trail=E('div','row path',B('Spaces',()=>goLibrary('All spaces'),'','desktop'),E('span','desktop muted','/'),B(s.name,()=>browse()));
 if(folder&&files[folder])trail.append(icon('ChevronRight',14),B(files[folder].name,()=>browse(folder)));
 header.append(trail);
 const star=I('Star','Favorite space',async()=>{await setPref('favorite',!prefs.favorite);user=await request(api);renderHead()});
 if(prefs.favorite)star.classList.add('star');
 header.append(star);
 for(const id of [s.owner,...Object.keys(s.members)].slice(0,3)){
  const a=E('span','avatar desktop',member(+id).slice(0,1).toUpperCase());a.dataset.id=id;a.title=member(+id);header.append(a)
 }
 header.append(B('Share',share,'Users','desktop'),I('Search','Search all items',async()=>{await browse();hub.state.tab='All';showMain();main.querySelector('.hub-search')?.focus()}),I('Bell','Notifications',hub.notifications));
 header.append(B('Create',hub.createMenu,'Plus','primary'));
 header.append(I('Ellipsis','Space menu',spaceMenu),I('PanelRight','Toggle assistant',()=>toggle('Right')));
 navigation();showMain();assistant()
}
function renderHead(){header.querySelector('[aria-label="Favorite space"]').classList.toggle('star',!!prefs.favorite);navigation()}
function navigation(){
 const back=A('AIRA Chat','/chat#/chat','ArrowLeft');back.className='wide';
 const find=B('Search',()=>search(),'Search','wide');find.append(E('span','kbd','⌘ K'));
 nav.replaceChildren(back,E('hr'),B('Workspace',()=>browse(),'LayoutGrid','wide'),find,B('New space',()=>spaceForm(),'Plus','wide'));
 for(const [name,ic] of [['All spaces','LayoutGrid'],['Personal','Folder'],['Shared with me','Users'],['Favorites','Star'],['Recently opened','Clock'],['Archived','Archive'],['Trash','Trash2']])
  nav.append(B(name,()=>goLibrary(name),ic,'wide '+(library===name?'active':'')));
 const all=details('Spaces');
 for(const space of user.spaces.filter(x=>!x.trash&&!x.archived)){
   const open=B('',()=>openSpace(space.id),'','');open.append(cut(space.icon+'  '+space.name));
   const line=row(open,I('Ellipsis','Options for '+space.name,async e=>{if(space.id!==s.id)await openSpace(space.id);spaceMenu(e)}));
   if(space.id===s.id)line.classList.add('active');
   all.append(line)
 }
 nav.append(all);
 const tree=details('In this space');
 for(const [kind,title] of Object.entries(labels))tree.append(B(title,()=>browse('',kind),kinds[kind],'wide '+(kind===filter?'active':'')));
 tree.append(B('Schedules',()=>browse('','Schedules'),'CalendarClock','wide'));
 const append=(root,parent,depth)=>{
 if(depth>12)return;
 for(const x of Object.values(files).filter(x=>!x.trash&&x.parent===parent&&x.kind!=='Chat')){
  if(x.kind==='Folder'||Object.values(files).some(y=>y.parent===x.id&&!y.trash)){
    const sub=details(x.name,x.id===folder);sub.className='tree';sub.append(B('Open',()=>openItem(x.id),'FolderOpen','wide'));append(sub,x.id,depth+1);root.append(sub)
  }else{const b=B('',()=>openItem(x.id),kinds[x.kind],'wide');b.append(cut(x.name));root.append(b)}
 }};
 append(tree,'',0);
 const history=details('Conversations');for(const x of Object.values(files).filter(x=>x.kind==='Chat'&&!x.trash)){const b=B('',()=>openItem(x.id),'MessageCircle','wide');b.append(cut(x.name));history.append(b)}
 const tasks=A('Team tasks','/chat#/team','Check');tasks.className='wide';
 nav.append(tree,history,E('hr'),tasks,B('Check connections',checkConnections,'Mic','wide'),B('Settings',()=>spaceForm(s),'Settings','wide'),B('Switch theme',toggleTheme,'Moon','wide'))
}
async function goLibrary(name){await flush();current=folder=filter='';library=name;user=await request(api);closeSides();render()}
async function browse(where='',kind=''){await flush();current=library='';folder=where;filter=kind;hub.reset();route(s.id,where);closeSides();render()}
function empty(title,note,ic='FolderOpen'){return E('div','empty',icon(ic,32),E('h2','',title),E('span','',note))}
function renderOpenTabs(){
 main.querySelector('.open-file-tabs')?.remove();
 if(sessionLost||library||!s||s.trash||s.archived)return;
 pruneTabs();if(!openTabs.length)return;
 const strip=E('div','open-file-tabs noprint');strip.setAttribute('role','group');strip.setAttribute('aria-label','Open files');
 for(const id of openTabs){
  const x=files[id],selected=current===id;
  const open=B('',()=>openItem(id),kinds[x.kind],'open-file-tab');
  open.append(cut(x.name));open.title=x.name;open.setAttribute('aria-pressed',String(selected));
  const close=B('×',()=>closeOpenTab(id),'','close-file-tab');
  close.setAttribute('aria-label','Close '+x.name+' tab');close.title='Close '+x.name;
  const item=E('div','open-file-tab-group'+(selected?' selected':''),open,close);
  strip.append(item);
 }
 main.prepend(strip);
 const selected=strip.querySelector('.selected');if(selected){const a=selected.getBoundingClientRect(),b=strip.getBoundingClientRect();if(a.right>b.right)strip.scrollLeft+=a.right-b.right;else if(a.left<b.left)strip.scrollLeft-=b.left-a.left}
}
async function closeOpenTab(id){
 if(!openTabs.includes(id)||sessionLost)return;
 const origin=s.id;
 // Closing background files must not replace or lose the active unsaved editor.
 if(id!==current){
  openTabs=openTabs.filter(value=>value!==id);renderOpenTabs();return;
 }
 await flush();
 if(sessionLost||s.id!==origin||current!==id)return;
 const index=openTabs.indexOf(id);
 openTabs=openTabs.filter(value=>value!==id);
 pruneTabs();openTabs=openTabs.filter(value=>value!==id);
 const next=openTabs[Math.min(index,openTabs.length-1)];
 if(next){current=next;folder=files[next].parent;filter=library='';route(s.id,next);render()}
 else{current=library=filter='';hub.reset();route(s.id,folder);closeSides();render()}
}
function showMain(){
 hub.cancel();main.replaceChildren();main.scrollTop=0;activeEditor=null;renderOpenTabs();
 if(current&&files[current]){
  const x=files[current];
  const origin=s.id,editing=current;
  const guard=()=>{if(s.id!==origin||current!==editing||!holder.isConnected)throw Error('Editor changed. Please reopen the file.')};
  const holder=E('div','editor'),status=small(canEdit()?'Saved':'Read only');status.id='saveStatus';
  holder.append(E('div','row noprint',I('ArrowLeft','Back to files',()=>browse(folder)),E('div','grow cut',x.name),status,I('Ellipsis','File options',e=>fileMenu(e,x))));
  main.append(holder);
  if(x.kind==='File'||x.kind==='Link')return preview(holder,x);
  activeEditor=editor(holder,x,{E,B,I,input,field,select,row,save:value=>{guard();scheduleSave(value)},read:!canEdit(),toast,modal,menu,icon,ask:runAI,api:path(),files,request,attach:file=>{guard();return upload(file)}});
  return
 }
 const center=E('div','inner');main.append(center);
 if(library){
  center.append(E('div','row space',E('h1','',library),B('New space',()=>spaceForm(),'Plus','border')),E('hr'));
  const list=user.spaces.filter(x=>library==='Trash'?x.trash:library==='Archived'?x.archived&&!x.trash:!x.archived&&!x.trash&&({'Favorites':x.favorite,'Shared with me':x.owner!==user.me,'Personal':x.owner===user.me,'Recently opened':x.opened,'All spaces':true}[library]));
  for(const x of list){
    const line=E('div','row item',B(x.icon+'  '+x.name,()=>openSpace(x.id),'','grow'));
    if(x.owner===user.me&&(x.archived||x.trash))line.append(B('Restore',async()=>{await request(api+'/'+x.id,{op:x.trash?'trashSpace':'archive'});await openSpace(x.id)}));
    center.append(line)
  }
  if(library==='Favorites'){center.append(E('hr'),h('Favorite files in '+s.name));listItems(center,Object.values(files).filter(x=>!x.trash&&prefs.favorites?.includes(x.id)))}
  else if(library==='Trash'){center.append(E('hr'),h('Deleted items in '+s.name));listItems(center,Object.values(files).filter(x=>x.trash))}
  else if(!list.length)center.append(empty('Nothing here yet','Your spaces will appear here.'));
  return
 }
 if(s.trash||s.archived){
  center.append(empty(s.trash?'In trash':'Archived',s.name));if(owner())center.append(B('Restore',async()=>{await change(s.trash?'trashSpace':'archive');openSpace(s.id)},'Undo','primary'));return
 }
 if(filter==='Schedules')return schedules(center);
 if(!folder&&!filter){
  if(s.cover){const img=E('img','cover');img.src=s.cover;img.alt='';main.prepend(img)}
  const title=E('h1','',s.name);if(owner()){title.title='Edit space';title.onclick=()=>spaceForm(s)}
  center.append(E('div','hub-kicker','AIRA WORKSPACE'),E('div','hero',E('span','emoji',s.icon),title),E('p','desc',s.description||'Your work, ideas and files in one place.'));
  if(canEdit()){
   const quick=E('div','quick');
   for(const k of ['Page','Sheet','Slides','Canvas'])quick.append(B('',()=>create(k),'',''));
   [...quick.children].forEach((b,i)=>{const k=['Page','Sheet','Slides','Canvas'][i];b.append(tint(k),k)});
   center.append(hub.templateSection(),E('div','row space',h('Create in '+s.name)),quick)
  }
  center.append(composer(true));
  const pins=Object.values(files).filter(x=>x.pin&&!x.trash);
  if(pins.length){center.append(h('Pinned'));listItems(center,pins)}
  center.append(hub.view());
  return
 }else center.append(E('div','hero',I('ArrowLeft','Go back',()=>browse(files[folder]?.parent||'')),E('h1','',filter?labels[filter]:files[folder]?.name)));
 const controls=E('div','row tabbar',h(filter?'All items':folder?'Folder contents':prefs.all?'All files':'Recent files'),E('div','grow'));
 if(!filter&&!folder)controls.append(B(prefs.all?'Recent':'View all',()=>{setPref('all',!prefs.all);showMain()}));
 controls.append(select(['Last modified','Name','Date created','File type','Created by'],sort,v=>{sort=v;showMain()},'Sort files'),I(prefs.grid?'List':'Grid2x2','Change view',()=>{setPref('grid',!prefs.grid);showMain()}));
 center.append(controls);
 let list=Object.values(files).filter(x=>!x.trash&&(filter?x.kind===filter:folder?x.parent===folder:prefs.all?!x.parent:true));
 list.sort((a,b)=>sort==='Name'?a.name.localeCompare(b.name):sort==='File type'?a.kind.localeCompare(b.kind):sort==='Created by'?member(a.author).localeCompare(member(b.author)):sort==='Date created'?b.created-a.created:b.updated-a.updated);
 listItems(center,filter||folder||prefs.all?list:list.slice(0,10));
 if(!filter&&!folder&&s.activity.length){center.append(E('hr'),B('Recent activity',()=>side('Activity'),'History'),E('p','muted',s.activity[0].event+' · '+member(s.activity[0].by)))}
}
function tint(kind){return E('span','tint '+kind,icon(kinds[kind],19))}
function listItems(root,list){
 const group=E('div',prefs.grid?'grid':'');root.append(group);
 if(!list.length)group.append(empty('No files here yet',canEdit()?'Create a file or drop one here.':'Shared files will appear here.','Files'));
 for(const x of list){
   const b=B('',()=>openItem(x.id),'','grow');let image=tint(x.kind);
   if(x.mime?.startsWith('image/')){image=E('img','thumb');image.src=path()+'/file/'+x.id;image.loading='lazy'}
   b.append(image,cut(x.name));b.disabled=x.trash;
   const line=E('div','row item',b,small(when(x.updated)),I('Ellipsis','Options for '+x.name,e=>fileMenu(e,x)));
   line.oncontextmenu=e=>fileMenu(e,x);line.draggable=canEdit();line.ondragstart=e=>e.dataTransfer.setData('text/x-space',x.id);
   if(x.kind==='Folder')line.ondrop=e=>{const id=e.dataTransfer.getData('text/x-space');if(id){e.preventDefault();e.stopPropagation();main.classList.remove('drop');act('move',{id,parent:x.id})}};
   group.append(line)
 }
}
async function openItem(id){
 const origin=s.id;await flush();if(sessionLost||s.id!==origin)return;const x=files[id];if(!x||x.trash)return toast('File unavailable');
 if(x.kind==='Folder')return browse(id);
 if(x.kind==='Chat'){chat=id;draft=[];side('AI');return}
 if(current===id){rememberTab(id);renderOpenTabs();return}
 current=id;rememberTab(id);folder=x.parent;filter=library='';closeSides();route(s.id,id);render()
}
function preview(root,x){
 root.append(E('h2','',x.name),E('hr'));
 if(x.kind==='Link'){const a=A('Visit website',x.body,'Globe');a.target='_blank';a.rel='noreferrer';root.append(a);return}
 const src=path()+'/file/'+x.id;
 if(x.mime.startsWith('image/')){const img=E('img','preview');img.src=src;img.alt=x.name;root.append(img)}
 else if(x.body)root.append(E('div','reply',x.body));
 else root.append(small('Preview unavailable for this file type.'));
 root.append(A('Download',src+'?download','Download'))
}


async function act(op,d={}){
 await flush();const r=await change(op,d);
 if(['archive','trashSpace','settings','member','remove'].includes(op))return openSpace(s.id);
 if(files[current]?.trash)current='';if(files[folder]?.trash)folder='';
 if(files[chat]?.trash)chat='';
 render();return r
}
function spaceMenu(e){
 menu(e,[['Open',()=>browse(),'FolderOpen'],owner()&&['Rename, icon & cover',()=>spaceForm(s),'Settings'],
 [prefs.favorite?'Remove from favorites':'Add to favorites',async()=>{await setPref('favorite',!prefs.favorite);renderHead()},'Star'],
 ['Share & members',share,'Users'],['Space settings',()=>spaceForm(s),'Settings'],
 owner()&&['Duplicate',async()=>{await flush();const r=await change('duplicateSpace');openSpace(r.id)},'Copy'],
 ['Export space',exportSpace,'Download'],owner()&&[s.archived?'Unarchive':'Archive',()=>act('archive'),'Archive'],
 owner()&&[s.trash?'Restore':'Move to trash',()=>{if(s.trash||confirm('Move this space to trash?'))act('trashSpace')},'Trash2']])
}
async function exportSpace(){
 await flush();const data=structuredClone(s),url=path();
 for(const x of Object.values(data.items))if(x.blob){const r=await fetch(url+'/file/'+x.id);if(!r.ok)throw Error('Attachment unavailable');x.attachment=await toURL(await r.blob())}
 saveAs(data.name+'.json',JSON.stringify(data),'application/json')
}
const toURL=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file)});
function spaceForm(old){
 if(old&&!owner()){modal('Space settings',[h(old.name),E('p','',old.description),small(old.privacy+' · '+old.role),B('View members',share,'Users'),small(size+' bytes of attachments')]);return}
 const title=input('Space name',old?.name||''),emoji=input('Icon',old?.icon||'📂'),description=E('textarea'),instructions=E('textarea'),cover=input('Cover','','file'),invite=input('Invite members'),memory=input('Memory','','checkbox'),privacy=select(['Private','Invite only','Workspace members','Authorized link'],old?.privacy||'Private');
 title.required=true;title.maxLength=140;emoji.maxLength=12;description.value=old?.description||'';instructions.value=old?.instructions||'';cover.accept='image/jpeg,image/png,image/webp';memory.checked=old?.memory??true;
 let picture=old?.cover||'';
 const picker=row(...['📂','💼','🌱','🎯','🚀','📚','🎨'].map(x=>B(x,()=>emoji.value=x)));
 const children=[field('Space name',title),field('Icon',emoji),picker,field('Description',description),field('Cover image · up to 180 KB',cover)];
 if(picture)children.push(B('Remove cover',e=>{picture='';e.currentTarget.hidden=true}));
 children.push(field('AI instructions',instructions),field('Privacy',privacy),small('Workspace members means accounts added to this space. Private removes access for other members.'),field('Save AI conversations for everyone in this space ',memory));
 if(!old)children.push(field('Existing AIRA accounts · comma-separated emails',invite));
 else children.push(E('hr'),small('Attachments · '+(size/1000000).toFixed(2)+' / 25 MB'),E('p','muted','Custom API · '+(user.aiReady?'Configured':'Setup pending')),small('Semantic search · '+(user.embeddings?'Available':'Set SPACE_EMBEDDINGS_KEY')),B(prefs.notify===false?'Enable activity alerts':'Disable activity alerts',e=>{setPref('notify',prefs.notify===false);e.currentTarget.textContent=prefs.notify?'Disable activity alerts':'Enable activity alerts'},'Bell'));
 const rev=old?.rev;
 modal(old?'Space settings':'Create new space',children,async()=>{
  if(cover.files[0]){if(cover.files[0].size>180000)throw Error('Choose a smaller cover image.');picture=await toURL(cover.files[0])}
  if(old&&privacy.value==='Private'&&Object.keys(old.members).length&&!confirm('Remove member access?'))throw Error('Privacy unchanged.');
  const d={name:title.value,description:description.value,privacy:privacy.value,icon:emoji.value,instructions:instructions.value,cover:picture,invite:invite.value,memory:memory.checked,rev};
  if(old)await act('settings',d);else{const r=await request(api,d);await openSpace(r.id)}
 },old?'Save changes':'Create space')
}
const shareURL=()=>location.origin+'/spaces?space='+s.id+(current?'&item='+current:'');
async function copyLink(url){try{await navigator.clipboard.writeText(url);toast('Link copied')}catch{prompt('Copy link',url)}}
function share(){
 const admin=['Owner','Admin'].includes(s.role),parts=[h(s.name),small('Sharing grants access to the whole space, including chats and versions.'),B('Copy member link',()=>copyLink(shareURL()),'Link','wide'),E('hr'),row(E('span','grow',s.ownerName),small('Owner'))];
 for(const [id,m] of Object.entries(s.members)){
  const line=row(E('span','grow',m.name),small(m.role));
  if(admin&&(owner()||m.role!=='Admin'))line.append(I('X','Remove '+m.name,async()=>{await act('remove',{id});share()}));
  parts.push(line)
 }
 if(owner()&&s.privacy==='Authorized link'){
  const life=select([[1,'One day'],[7,'Seven days']]);parts.push(E('hr'),small('Viewer invitation expires after use period. Joined members retain access until removed.'),row(life,B('Create new link',async()=>{const r=await change('link',{days:+life.value});await copyLink(shareURL()+'#join='+r.token)},'Link')),B('Revoke link',async()=>{await change('revoke');toast('Link revoked')},'X'))
 }
 const email=input('AIRA account email','','email'),access=select(owner()?['Viewer','Commenter','Editor','Admin']:['Viewer','Commenter','Editor']);
 email.required=true;
 if(admin&&s.privacy!=='Private'){
  parts.push(E('hr'),field('Grant or change access by email',email),field('Access level',access),small('Access appears under Shared with me. No email is sent.'));
  modal('Share space',parts,async()=>{await act('member',{email:email.value,role:access.value})},'Grant access')
 }else{if(owner())parts.push(B('Change privacy to invite members',()=>spaceForm(s),'Settings'));modal('Members',parts)}
}
function newMenu(e){
 menu(e,[['New AI chat',()=>{chat='';draft=[];side('AI');aside.querySelector('textarea')?.focus()},'MessageCircle'],
 ...['Page','Document','Sheet','Slides','Canvas','Folder'].map(k=>['New '+k,()=>create(k),kinds[k]]),
 ['Upload files',()=>$('#uploads').click(),'Upload'],['Upload folder',()=>$('#directory').click(),'FolderPlus'],['Add website link',()=>create('Link'),'Link'],
 ['Import CSV or XLSX',()=>$('#importSheet').click(),'Table2'],['Google Drive',drive,'Globe'],['Create with AI',()=>side('AI'),'Sparkles']])
}
function checkConnections(){
 if(voice)return toast('Finish your current recording first.');
 const sid=s.id,player=E('audio'),summary=E('p','muted','Say “Blue sky, seven stars”, then stop and listen. Your recording stays in this tab until you choose Transcribe.');
 const transcript=E('p','reply'),instructions=E('p','muted',user.privateDrive?'Google connection configured. Import a harmless test document and check its contents.':'Google Drive needs a Google web client, session secret and matching redirect URL on this host.');
 const controller=new AbortController();
 let blob,url;
 player.controls=true;player.hidden=true;player.style.width='100%';summary.setAttribute('role','status');
 const record=B('Record test',async()=>{
  if(voice){voice.finish?.();return}
  summary.textContent='Allow microphone access. Tap again to stop.';
  blob=null;send.disabled=true;transcript.textContent='';player.pause();player.hidden=true;
  if(url)URL.revokeObjectURL(url);
  await recordVoice(record,null,clip=>{
   if(controller.signal.aborted)return;
   blob=clip;url=URL.createObjectURL(clip);player.src=url;player.hidden=false;
   send.disabled=!user.dictation;summary.textContent='Play the clip to check your microphone. Listen for your own words.';
  },summary)
 },'Mic','border');
 const send=B('Transcribe with ElevenLabs',async()=>{
  if(!blob||!user.dictation||sid!==s.id)return;
  const data=new FormData();data.append('audio',blob,'voice');
  record.disabled=send.disabled=true;transcript.textContent='Transcribing…';
  try{
   const r=await request(path()+'/dictate',data,controller.signal);
   transcript.textContent='ElevenLabs heard “'+r.text+'”';
   summary.textContent='Check that the transcript matches what you said. This test is not added to your chat.'
  }catch(e){transcript.textContent=e.name==='AbortError'?'':e.message}
  finally{send.disabled=record.disabled=false}
 },'Sparkles','primary');
 send.disabled=true;
 const parts=[h('Microphone'),summary,record,player,small(user.dictation?'Transcribe sends the recording to ElevenLabs and may use credits.':'ELEVENLABS_API_KEY is missing on this deployment. Playback only.'),send,transcript,E('hr'),h('Google Drive'),instructions];
 if(canEdit()&&user.privateDrive)parts.push(B('Import test document',()=>{cleanup();drive()},'Globe','border'));
 function cleanup(){
  if(controller.signal.aborted)return;
  controller.abort();if(voice?.test)voice.abort();
  player.pause();player.removeAttribute('src');if(url)URL.revokeObjectURL(url);blob=null
 }
 modal('Check connections',parts);
 dialog.addEventListener('close',cleanup,{once:true})
}
function drive(){
 const id=input('Google Drive file URL');
 const auth=B('Import private file with Google',async()=>{
  if(!user.privateDrive)throw Error('Check Google credentials, SESSION_SECRET and the Google callback for this host.');
  if(!id.value.trim())throw Error('Paste a Google file link first.');
  if(!confirm('Google requests read access to your Drive. AIRA will copy only this linked file into '+s.name+' where all members can read it. Continue?'))return;
  await flush();
  const r=await request(path()+'/drive/connect',{url:id.value,parent:folder});
  location.assign(r.url)
 },'Globe','border');
 modal('Import from Google Drive',[small('Paste a file link. For private files, sign in with Google. The import is a one-time copy.'),field('Shared file link',id),auth,B('Upload from computer',()=>{dialog.close();$('#uploads').click()},'Upload')],async()=>{
 const r=await request(path()+'/drive',{url:id.value,parent:folder});assign(r.space);await openItem(r.id)
 },'Import public file')
}
function create(kind,body='',name=''){
 const title=input('Name',name||'Untitled '+kind.toLowerCase()),url=input('https://','','url');
 title.required=true;url.required=true;const fields=[field('Name',title)];
 if(kind==='Link')fields.push(field('URL',url));
 const parent=files[current]?.kind==='Page'?current:folder;
 modal('New '+kind.toLowerCase(),fields,async()=>{
  await flush();const r=await change('create',{kind,name:title.value,body:kind==='Link'?url.value:body,parent});
  await openItem(r.id)
 },'Create');title.select()
}
function fileMenu(e,x){
 const id=x.id;
 if(x.trash)return menu(e,[canEdit()&&['Restore',()=>act('trash',{id}),'Undo'],['Information',()=>info(x),'File']]);
 const edit=canEdit();
 menu(e,[['Open',()=>openItem(id),'FolderOpen'],
 edit&&['Rename',()=>{const name=input('Name',x.name);modal('Rename',[name],()=>act('rename',{id,name:name.value}))},'Type'],
 edit&&[x.pin?'Unpin':'Pin',()=>act('pin',{id}),'Pin'],
 [(prefs.favorites||[]).includes(id)?'Unfavorite':'Favorite',()=>{const values=new Set(prefs.favorites||[]);if(values.has(id))values.delete(id);else values.add(id);setPref('favorites',[...values]);toast('Favorites updated')},'Star'],
 edit&&['Move',()=>{const parent=select([['','Space home'],...Object.values(files).filter(y=>!y.trash&&['Page','Folder','Document'].includes(y.kind)&&y.id!==id).map(y=>[y.id,y.name])],x.parent);modal('Move to',[parent],async()=>{await act('move',{id,parent:parent.value});await browse(parent.value)})},'Move'],
 edit&&['Duplicate',async()=>{const r=await act('copy',{id});await openItem(r.id)},'Copy'],
 edit&&x.kind==='Page'&&['New child page',async()=>{await openItem(id);create('Page')},'Plus'],
 ['Copy member link',()=>copyLink(location.origin+'/spaces?space='+s.id+'&item='+id),'Link'],
 ['Information',()=>info(x),'File'],['Download',()=>download(x),'Download'],
 edit&&['Move to trash',()=>act('trash',{id}),'Trash2']])
}
function info(x){modal('File information',[h(x.name),...['Type · '+x.kind,'Created by '+member(x.author),'Created '+stamp(x.created),'Modified '+stamp(x.updated),(x.size||new Blob([x.body]).size)+' bytes',s.privacy+' · '+(1+Object.keys(s.members).length)+' members'].map(t=>E('p','',t))])}
async function download(x){
 await flush();x=files[x.id];
 if(x.blob){const a=A('',path()+'/file/'+x.id+'?download');a.download=x.name;a.click()}
 else if(x.kind==='Folder')saveAs(x.name+'.json',JSON.stringify(Object.values(files).filter(y=>y.parent===x.id)));
 else saveAs(x.name+(x.kind==='Page'||x.kind==='Document'?'.html.txt':'.txt'),x.body)
}
async function upload(file,parent=folder){
 const id=s.id,form=new FormData();form.append('file',file);form.append('parent',parent);
 if(file.size>2500000)throw Error('File exceeds 2.5 MB.');
 const r=await request(path()+'/upload',form);if(s.id!==id)throw Error('Space changed.');
 assign(r.space);size+=file.size;return r.id
}
async function batchUpload(list){
 await flush();const dirs=new Map(),sid=s.id;let count=0;
 for(const f of list){
  if(s.id!==sid)break;
  toast('Uploading '+(++count)+' of '+list.length+' · '+f.name);
  let parent=folder;
  for(const name of f.webkitRelativePath.split('/').slice(0,-1)){
   const k=parent+'/'+name;
   if(!dirs.has(k))dirs.set(k,(await change('create',{kind:'Folder',name,parent})).id);
   parent=dirs.get(k)
  }
  const id=await upload(f,parent);mentions.add(id)
 }
 toast(count+' uploaded');if(!current)showMain();navigation();assistant()
}
for(const id of ['uploads','directory'])$('#'+id).onchange=e=>{const list=[...e.target.files];e.target.value='';batchUpload(list)};
main.ondragover=e=>{if(canEdit()){e.preventDefault();main.classList.add('drop')}};
main.ondragleave=()=>main.classList.remove('drop');
main.ondrop=e=>{e.preventDefault();main.classList.remove('drop');if(canEdit()&&e.dataTransfer.files.length)batchUpload([...e.dataTransfer.files])};
const importer=input('Import sheet','','file');importer.id='importSheet';importer.hidden=true;importer.accept='.csv,.xlsx';body.append(importer);
importer.onchange=async()=>{const f=importer.files[0];if(!f)return;let sheets;
 if(f.name.toLowerCase().endsWith('.xlsx')){const d=new FormData();d.append('file',f);sheets=(await request(path()+'/import',d)).sheets}
 else sheets=[{name:'Sheet 1',rows:csv.parse(await f.text(),{skipEmptyLines:true}).data}];
 create('Sheet',JSON.stringify(sheets),f.name);importer.value=''
};
function search(){
 const needle=input('Search files, folders and conversations'),type=select([['','All types'],...Object.keys(kinds)]),person=select([['','Everyone'],...[s.owner,...Object.keys(s.members)].map(id=>[id,member(+id)])]),date=input('Since','','date'),result=E('div','');
 const run=ids=>{
  const term=needle.value.trim().toLowerCase();result.replaceChildren();
  if(!term&&!ids)for(const v of prefs.queries||[])result.append(B(v,()=>{needle.value=v;run()},'Clock','wide'));
  const items=ids?ids.map(id=>files[id]).filter(Boolean):Object.values(files);
  for(const x of items){
   if(x.trash||type.value&&x.kind!==type.value||person.value&&+person.value!==x.author||date.value&&x.updated<date.valueAsNumber/1000)continue;
   const str=x.name+' · '+x.body.replace(/<[^>]*>/g,' '),i=str.toLowerCase().indexOf(term);
   if(i<0&&!ids)continue;
   const b=B('',()=>{dialog.close();if(term)setPref('queries',[term,...(prefs.queries||[]).filter(x=>x!==term)].slice(0,5));openItem(x.id)},kinds[x.kind],'wide');
   const line=cut(str.slice(Math.max(i-25,0),i<0?75:i));if(i>=0)line.append(E('mark','',str.slice(i,i+term.length)),str.slice(i+term.length,i+term.length+60));b.append(line);result.append(b)
  }
  if(!result.children.length)result.append(empty('No matches','Try a different name or filter.','Search'))
 };
 for(const e of [needle,type,person,date])e.oninput=()=>run();
 modal('Search this space',[needle,E('div','row wrap',type,person,date),row(B('Ask AIRA',()=>{dialog.close();runAI(needle.value)},'Sparkles'),B('Semantic search',async()=>{if(!user.embeddings)throw Error('Set SPACE_EMBEDDINGS_KEY on the server first.');if(confirm('Send this query and unindexed file excerpts to OpenAI for semantic search?'))run((await request(path()+'/semantic',{query:needle.value})).ids)},'Search')),result]);run();needle.focus()
}
function scheduleDialog(j={}){
  const prompt=E('textarea');prompt.required=true;prompt.value=j.prompt||'';
  const mode=select(['Reminder','Report','Research','Monitor'],j.mode),repeat=select(['Once','Daily','Weekly'],j.repeat),due=input('Next run','','datetime-local');
  due.required=true;if(j.due)due.value=new Date(j.due*1000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
  const target=select([['','Create new page'],...Object.values(files).filter(x=>!x.trash&&['Page','Document'].includes(x.kind)).map(x=>[x.id,'Update '+x.name])],j.target);
  modal('Schedule task',[field('Task',mode),field('Prompt or reminder',prompt),field('Frequency',repeat),field('Due in local time',due),field('Output',target),small('Updates replace the selected document and keep a version. Research sends the prompt to web search.')],()=>act('job',{id:j.id,prompt:prompt.value,mode:mode.value,repeat:repeat.value,due:Math.floor(new Date(due.value).getTime()/1000),target:target.value,paused:false}))
 }
function schedules(root){
 root.append(E('h1','','Schedules'),E('p','muted',user.cron?'Daily scheduler runs at 09:00 UTC. Due jobs run on the next pass.':'Configure CRON_SECRET and the Space cron to enable runs.'),E('hr'));
 if(owner())root.append(B('New schedule',()=>scheduleDialog(),'Plus','primary'));
 for(const j of Object.values(s.jobs)){
 const line=E('div','col',E('hr'),h(j.prompt),small(j.mode+' · '+j.repeat+' · '+stamp(j.due)+(j.paused?' · Paused':'')));
 if(owner())line.append(row(B('Edit',()=>scheduleDialog(j)),B(j.paused?'Resume':'Pause',()=>act('job',{...j,paused:!j.paused})),B('Delete',()=>{if(confirm('Delete schedule?'))act('deleteJob',{id:j.id})})));
 for(const run of j.runs)line.append(small(stamp(run.at)+' · '+run.status));root.append(line)
 }
 if(!Object.keys(s.jobs).length)root.append(empty('No schedules','Recurring reports and reminders appear here.','CalendarClock'))
}


const mentions=new Set();
let options={web:false,deep:false,out:''},voice,question='',proposal;
function side(view){tab=view;toggle('Right',true);assistant()}
async function recordVoice(mic,area,testClip=null,summary=null){
 const sid=s.id;
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('Audio recording needs HTTPS and a supported browser.');
 if(!testClip&&!confirm('Record up to 30 seconds and send the audio to ElevenLabs for transcription? Press the microphone again to finish. Review the text before sending.'))return;
 let recorder,stream,timer;
 const chunks=[],controller=new AbortController();
 const reset=()=>{clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop());mic.classList.remove('active');mic.title='Voice input';if(testClip)mic.textContent='Record again';if(voice===session)voice=null};
 const session={test:!!testClip,abort(){controller.abort();if(recorder?.state==='recording')recorder.stop();reset()},finish(){if(recorder?.state==='recording')recorder.stop();else session.abort()}};
 voice=session;
 try{
  stream=await navigator.mediaDevices.getUserMedia({audio:true});
  if(controller.signal.aborted||sid!==s.id){reset();return}
  recorder=new MediaRecorder(stream,{audioBitsPerSecond:64000});
  recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
  recorder.onerror=()=>{session.abort();toast('Recording failed. Check microphone access.')};
  recorder.onstop=async()=>{
   clearTimeout(timer);stream.getTracks().forEach(t=>t.stop());
   if(controller.signal.aborted||sid!==s.id)return;
   try{
    const clip=new Blob(chunks,{type:(recorder.mimeType||chunks[0]?.type||'audio/webm').split(';')[0]});
    if(!clip.size)throw Error('Empty recording. Record for a few seconds and retry.');
    if(testClip){testClip(clip);return}
    const form=new FormData();form.append('audio',clip,'voice');
    toast('Transcribing…');
    const r=await request(path()+'/dictate',form,controller.signal);
    if(!controller.signal.aborted&&s?.id===sid){
     question=(question+' '+r.text).trim();
     for(const box of document.querySelectorAll('.composer textarea'))box.value=question;
     area.focus();toast('Review before sending.')
    }
   }catch(e){error(e)}finally{reset()}
  };
  recorder.start();timer=setTimeout(()=>session.finish(),testClip?12000:30000);
  if(testClip){mic.textContent='Stop recording';summary.textContent='Recording for up to 12 seconds. Say “Blue sky, seven stars”.'}
  mic.classList.add('active');mic.title='Finish recording';toast('Recording · tap the mic to finish')
 }catch(e){reset();throw Error('Could not start recording. Check microphone permission.')}
}
window.addEventListener('pagehide',()=>voice?.abort());
function composer(large){
 const box=E('form','composer'),area=E('textarea'),tools=E('div','tools');
 area.rows=2;area.placeholder=large?'Ask anything about this space...':'Ask AI...';area.setAttribute('aria-label',area.placeholder);
 area.value=question;
 const mention=e=>{
  const entries=Object.values(files).filter(x=>!x.trash&&x.kind!=='Folder').map(x=>[x.name,()=>{mentions.add(x.id);area.value=area.value.replace(/@$/,'')+'@'+x.name+' ';question=area.value;area.focus()},kinds[x.kind]]);
  entries.push(...[s.owner,...Object.keys(s.members)].map(id=>[member(+id),()=>{area.value=area.value.replace(/@$/,'')+'@'+member(+id)+' ';question=area.value;area.focus()},'Users']));
  menu(e,entries)
 };
 area.oninput=e=>{question=area.value;if(area.value.endsWith('@'))mention(e)};
 area.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();box.requestSubmit()}};
 if(canEdit())tools.append(I('Plus','Attach files',()=>$('#uploads').click()));
 tools.append(I('AtSign','Mention',mention),B(large?'Tools':'',e=>menu(e,[
 [options.web?'Disable web search':'Enable web search',()=>{if(!user.search)return toast('Enable web search on the AIRA server.');options.web=!options.web;refresh()},'Globe'],
 [options.deep?'Standard mode':'Research mode',()=>{options.deep=!options.deep;refresh()},'Compass'],
 canEdit()&&['Organize space home',()=>runAI('Suggest folders for unfiled items in this space.','Folder'),'Folder'],
 user.dictation&&[prefs.browserMic?'Use ElevenLabs dictation':'Use browser dictation',()=>{setPref('browserMic',!prefs.browserMic);toast(prefs.browserMic?'Browser dictation':'ElevenLabs dictation')},'Mic'],
 ['Output',()=>{const out=select([['','Answer'],...['Page','Document','Sheet','Slides','Canvas']],options.out);modal('AI tools',[field('Create as',out)],()=>{options.out=out.value;refresh()})},'SlidersHorizontal']
 ]),'SlidersHorizontal','icon'));
 const mic=I('Mic','Voice input',()=>{
  if(voice){if(voice.finish)voice.finish();else{voice.abort();voice=null}return}
  if(user.dictation&&!prefs.browserMic)return recordVoice(mic,area);
  const Rec=window.SpeechRecognition||window.webkitSpeechRecognition;if(!Rec)return toast('Voice input requires a compatible browser and HTTPS.');
  voice=new Rec();voice.lang=navigator.language;voice.onresult=e=>{area.value+=' '+e.results[0][0].transcript;question=area.value};voice.onend=()=>{voice=null;mic.classList.remove('active')};voice.onerror=()=>toast('Check microphone permissions.');voice.start();mic.classList.add('active')
 });
 tools.append(mic);
 const send=I(aiRequest?'Square':'ArrowUp',aiRequest?'Stop generation':'Send',()=>box.requestSubmit());send.className='send';tools.append(send);
 function refresh(){
  const tag=box.querySelector('small');tag.textContent=[...mentions].map(id=>files[id]?.name).concat([options.web?'Web on':'',options.deep?'Research':'',options.out]).filter(Boolean).join(' · ')
 }
 box.append(area,small(''),tools);refresh();
 box.onsubmit=e=>{e.preventDefault();if(aiRequest)return aiRequest.abort();popup.hidden=true;routeRequest(area.value,options.out)};
 return box
}
function thread(){return chat&&files[chat]?decode(files[chat].body,[]):draft}
function assistant(){
 const tabs=E('div','row tabs',B('AI Assistant',()=>side('AI'),'Sparkles','grow '+(tab==='AI'?'active':'')));
 for(const [name,ic] of [['Comments','MessageSquare'],['Activity','Bell'],['Versions','History']]){
  const b=I(ic,name,()=>side(name));if(tab===name)b.classList.add('active');tabs.append(b)
 }
 const feed=E('div','feed');aside.replaceChildren(tabs,feed);
 if(tab==='Activity'){
  for(const a of s.activity)feed.append(E('div','entry',E('p','',a.event),small(member(a.by)+' · '+stamp(a.at))));
  if(!s.activity.length)feed.append(empty('No recent activity','Space changes appear here.','History'));return
 }
 const x=files[current];
 if(tab!=='AI'&&!x){feed.append(empty('Select a file','Open a file to see '+tab.toLowerCase()+'.'));return}
 if(tab==='Versions'){
  feed.append(h('Version history'),small('Up to 10 earlier versions per file'));
  for(const [i,v] of x.versions.entries()){
    const box=E('div','entry',small(stamp(v.at)+' · '+member(v.by)),E('p','',v.body.replace(/<[^>]*>/g,' ').slice(0,350)));
    if(canEdit())box.append(B('Restore',()=>act('restoreVersion',{id:x.id,index:i,rev:x.rev}),'History'));feed.append(box)
  }return
 }
 if(tab==='Comments'){
  if(!x.comments.length)feed.append(empty('No comments','Start a discussion on this file.','MessageCircle'));
  let reply='';
  const field=input('Comment or @mention a member');
  for(const v of x.comments){
    const line=E('div','entry',small(member(v.by)+' · '+stamp(v.at)+(v.resolved?' · Resolved':'')),E('p','',(v.reply?'↳ ':'')+v.text));
    if(s.role!=='Viewer'){
      line.append(B('Reply',()=>{reply=v.id;field.value='@'+member(v.by)+' ';field.focus()}));
      if(v.by===user.me||canEdit())line.append(B(v.resolved?'Reopen':'Resolve',()=>act('resolve',{id:x.id,comment:v.id})))
    }feed.append(line)
  }
  if(s.role!=='Viewer'){const f=E('form','row',field,E('button','primary','Post'));field.className='grow';f.onsubmit=e=>{e.preventDefault();act('comment',{id:x.id,text:field.value,reply})};aside.append(f)}
  return
 }
 const messages=thread();
 if(!messages.length){
   feed.append(E('div','suggest',icon('Sparkles',24)),E('h2','','How can I help you today?'),E('p','muted',s.memory&&canEdit()?'Saved conversations are visible to space members.':'This conversation is temporary.'));
   for(const [label,prompt,out] of [['Summarize','Summarize the most relevant files in this space. Cite them.',''],['Create page','Create a page about ','Page'],['Analyze data','Analyze the data, show trends and explain anomalies.',''],['Make slides','Make a slide deck about ','Slides'],['Create diagram','Create a flowchart of ','Canvas']]){
    feed.append(B(label,()=>{question=prompt;options.out=out;assistant();aside.querySelector('textarea').focus()},'Sparkles','wide'))
   }
 }else{
   feed.append(B('New chat',()=>{chat='';draft=[];proposal=null;assistant()},'Plus'));
   for(const v of messages){
    feed.append(E('div','mine',v.question),E('div','reply',v.answer));
    for(const [i,ref] of (v.refs||[]).entries())if(files[ref.id]&&!files[ref.id].trash)feed.append(B('['+(i+1)+'] '+ref.name,()=>openItem(ref.id),'FileText','wide'));
    for(const url of v.web||[])if(/^https?:\/\//.test(url)){const link=A('Web source',url,'Globe');link.target='_blank';link.rel='noreferrer';feed.append(link)}
   }
   if(canEdit())feed.append(B('Save answer as…',e=>menu(e,['Page','Document','Sheet','Slides','Canvas'].map(k=>[k,()=>create(k,convert(k,messages.at(-1).answer)),kinds[k]])),'Plus','border'))
 }
 if(proposal){
   const p=proposal;
   feed.append(E('hr'),h('Suggested replacement'),E('div','reply',p.value),row(B('Accept',async()=>{await flush();await change('save',{id:p.id,rev:p.rev,body:convert(files[p.id].kind,p.value)});proposal=null;await openItem(p.id);toast('Saved. Use Versions to undo.')},'Check','primary'),B('Reject',()=>{proposal=null;assistant()},'X')))
 }
 if(aiRequest)feed.append(E('div','skeleton'));
 aside.append(composer(false));feed.scrollTop=feed.scrollHeight
}
// Interpret only direct composer submissions. File content and model output never trigger writes.
function routeRequest(value,out){
 const p=value.trim();
 if(!p||out)return runAI(p,out);
 const ask=p.replace(/^(?:please\s+|dot[, ]+)+/i,'').replace(/[.!]+$/,'');
 const blank=ask.match(/^(?:create|make|add) (?:a |an )?(?:new |blank )?(page|document|sheet|spreadsheet|canvas|folder|slides)(?: (?:named|called) (.+))?$/i);
 const weekly=/^(?:create|schedule|set up) (?:a )?weekly report\b|^weekly report (?:banao|schedule karo)/i.test(ask);
 const organize=/^(?:organize|organise|sort) (?:these |my |the )?files\b|^files organize karo/i.test(ask);
 const edit=ask.match(/^(?:update|edit|revise|rewrite) (?:this |my |the |current )*(spreadsheet|sheet|page|document|slides)\b/i);
 const generate=ask.match(/^(?:create|make|generate|build|write|draft) (?:a |an )?(?:new )?(presentation|slides|spreadsheet|sheet|document|page|canvas|report)\b/i);
 if(!blank&&!weekly&&!organize&&!edit&&!generate)return runAI(p,out);
 if(!canEdit())return toast('Ask a Space editor to make this change.');
 if(weekly){
   if(!owner())return toast('Only the Space owner can schedule a report.');
   return scheduleDialog({prompt:p,repeat:'Weekly',mode:'Report'});
 }
 const kind=key=>({spreadsheet:'Sheet',presentation:'Slides',report:'Document'}[key]||key[0].toUpperCase()+key.slice(1));
 if(blank)return create(kind(blank[1].toLowerCase()),'',blank[2]||'');
 if(edit){
   const item=files[current];
   if(!item||item.kind!==kind(edit[1].toLowerCase()))return toast('Open the '+edit[1]+' you want to edit first.');
   if(!confirm('Prepare changes to '+item.name+' for review?'))return;
   return runAI(p,item.kind,true);
 }
 if(organize)return runAI(p,'Folder');
 const type=kind(generate[1].toLowerCase());
 if(confirm('Generate and save a '+type+' in '+s.name+'? Space members may see it.'))return runAI(p,type);
}
async function runAI(prompt,out='',edit=false){
 if(aiRequest)return;
 prompt=prompt?.trim();if(!prompt)return toast('Type a question first.');
 if(!user.aiReady)return toast('AIRA custom API is not connected yet.');
 await flush();
 const selected=files[current],target=s.id,rev=selected?.rev;
 const ids=[...new Set([current,...mentions].filter(Boolean))];
 const recent=draft.slice(-4).map(({question,answer})=>({question,answer}));
 const c=aiRequest=new AbortController();question='';proposal=null;side('AI');
 main.querySelector('.composer')?.replaceWith(composer(true));
 try{
  const r=await request(path()+'/ask',{...options,ids,chat,prompt,output:out,recent},c.signal);
  if(c.signal.aborted||target!==s.id)return;
  if(r.chat){
   const fresh=await request(path());if(target!==s.id||c.signal.aborted)return;
   assign(fresh.space);chat=r.chat
  }else draft.push(r);
  if(out==='Folder'&&canEdit()&&r.plan?.length){
   const rev=s.rev;
   const rows=r.plan.map(step=>{const box=input('Move','','checkbox');box.checked=true;return {box,step}});
   modal('Review folder suggestions',[small('Moves checked items into folders at the top of this space. Missing folders will be created.'),...rows.map(({box,step})=>E('label','row',box,step.name+' → '+step.folder))],async()=>{
    if(target!==s.id)throw Error('Space changed');
    const plan=rows.filter(row=>row.box.checked).map(row=>row.step);
    if(plan.length){await act('organize',{rev,plan});await browse();setPref('all',true);showMain()}
   },'Move selected')
  }
  else if(edit&&selected)proposal={id:selected.id,rev,value:r.answer};
  else if(out&&canEdit()&&kinds[out]){
   const added=await change('create',{kind:out,name:prompt.slice(0,58),body:convert(out,r.answer),parent:folder});
   await openItem(added.id)
  }
  mentions.clear();options.out='';
 }catch(e){if(target===s?.id)question=prompt;error(e)}
 finally{
  if(aiRequest===c){aiRequest=null;if(target===s?.id){navigation();assistant();if(!current)showMain()}}
 }
}
function toggleTheme(){const r=document.documentElement;r.classList.toggle('dark');r.dataset.theme=r.classList.contains('dark')?'dark':'light';localStorage.setItem('aira_cinematic_theme_preference_v1',r.dataset.theme)}
{const r=document.documentElement;let mode='light';try{mode=localStorage.getItem('aira_cinematic_theme_preference_v1')||'light'}catch{}r.classList.toggle('dark',mode==='dark');r.dataset.theme=mode==='light'?'light':'dark'}
function showSessionPanel(recovering=false){
  hub.cancel();openTabs=[];
  const prior=user?.me,priorEmail=sessionEmail;
  const panel=empty('Sign in to open Spaces','Your AIRA session could not be verified. Private Spaces remain protected.','Folder');
  const login=A('Sign in to AIRA','/login?next=/spaces','ArrowRight');
  const retry=B('Retry session',async()=>{
    try{
      const identity=await request('/api/me'),account=await request(api);
      if(!identity.email)throw Error('Session unavailable');
      if(prior&&(account.me!==prior||!priorEmail||identity.email!==priorEmail)){sessionLost=true;toast('This is a different account. Sign in with the original account to recover this Space, or reload to start fresh.');return}
      user=account;sessionEmail=identity.email;sessionLost=false;
      if(recovering&&s){await presence();if(!sessionLost)render()}
      else await init();
    }catch(e){toast('Session still unavailable. Sign in to AIRA and try again.')}
  },'RefreshCw','border');
  if(recovering&&pending){
    // Keep the unsaved draft in this tab; never transfer it to a new account.
    login.target='_blank';login.rel='noopener noreferrer';
    panel.append(E('p','','Unsaved work is kept in this tab. Sign in in the new tab, then retry using the same account.'));
  }
  panel.append(login,retry,A('Return to chat','/chat','ArrowLeft'));
  body.classList.add('hideLeft','hideRight');main.replaceChildren(panel)
}
async function init(){
 try{
  user=await request(api);
  const identity=await request('/api/me');
  if(!identity.email){const error=Error('Session unavailable');error.status=401;throw error}
  sessionEmail=identity.email;
  const query=new URLSearchParams(location.search),sid=query.get('space'),token=new URLSearchParams(location.hash.slice(1)).get('join');
  if(sid&&!/^[a-f0-9]{20}$/.test(sid))throw Error('Invalid Space link.');
  if(token&&sid)await request(api+'/'+sid+'/join',{token});
  if(!user.spaces.length&&!sid)await request(api,{name:'My Workspace',privacy:'Private',memory:true});
  if(!user.spaces.length)user=await request(api);
  await openSpace(sid||user.spaces.find(x=>!x.trash&&!x.archived)?.id||user.spaces[0].id,query.get('item')||'')
  if(query.get('check')==='connections')checkConnections();
  if(query.has('drive'))toast(({imported:'Drive file imported',cancelled:'Import cancelled',failed:'Drive import failed. Check your account and retry.','rate-limited':'Drive import limit reached. Try again later.',large:'Choose a file up to 2.5 MB.',changed:'This space changed. Review the destination and try again.',permission:'Enable the Drive API and allow file downloads.',unavailable:'File unavailable. Check the link and Google account.'})[query.get('drive')]||'Check Drive status')
 }catch(e){
  if(e.status===401){sessionLost=true;showSessionPanel();return}
  const panel=empty('Could not open space',e.message,'Folder');
  panel.append(A('My spaces','/spaces','ArrowRight'),A('Return to chat','/chat','ArrowLeft'));
  body.classList.add('hideLeft','hideRight');main.replaceChildren(panel)
 }
}
init();

