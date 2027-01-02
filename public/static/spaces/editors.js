const {sanitize,csv}=window.spDeps;
export function decode(value,fallback){try{return JSON.parse(value)??fallback}catch{return fallback}}
export function saveAs(name,value,type='text/plain'){
 const url=URL.createObjectURL(value instanceof Blob?value:new Blob([value],{type})),a=document.createElement('a');
 a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)
}
function clean(html){
 const doc=sanitize.sanitize(html,{RETURN_DOM_FRAGMENT:true,ALLOWED_TAGS:'p h1 h2 h3 h4 b strong i em u ul ol li font span div table tr td th tbody hr a blockquote pre code img br input'.split(' '),ALLOWED_ATTR:['color','src','href','alt','type','checked'],ALLOW_DATA_ATTR:false});
 doc.querySelectorAll('img').forEach(img=>{if(!/^\/api\/spaces\/[a-f0-9]+\/file\/[a-f0-9]+$/.test(img.getAttribute('src')||''))img.remove()});
 doc.querySelectorAll('a').forEach(a=>{if(!/^(https?:\/\/|\/spaces\?)/.test(a.getAttribute('href')||''))a.removeAttribute('href');a.rel='noreferrer';a.target='_blank'});
 doc.querySelectorAll('input').forEach(i=>{if(i.type!=='checkbox')i.remove()});
 const box=document.createElement('div');box.append(doc);return box.innerHTML
}
const escape=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function convert(k,str){
 if(k==='Sheet')return JSON.stringify([{name:'Sheet 1',rows:csv.parse(str.replace(/^\x60{3}\w*|\x60{3}$/g,'').trim(),{skipEmptyLines:true}).data}]);
 if(k==='Slides')return JSON.stringify(str.split(/^#{1,3} +/m).filter(v=>v.trim()).map(v=>({title:v.split('\n')[0],body:v.split('\n').slice(1).join('\n')})));
 if(k==='Canvas'){
   const nodes=[],edges=[];
   for(const line of str.split('\n').slice(0,25)){
    const ids=line.split(/\s*(?:->|→)\s*/).map(label=>{
     const index=nodes.findIndex(n=>n.text===label);if(index>=0)return nodes[index].id;
     const id='n'+nodes.length;nodes.push({id,text:label,x:25+195*(nodes.length%3),y:35+130*Math.floor(nodes.length/3),kind:'Box'});return id
    });ids.slice(1).forEach((id,i)=>edges.push({kind:'Arrow',from:ids[i],to:id}))
   }return JSON.stringify([...nodes,...edges])
 }
 return str.split('\n').map(line=>{const tag=line.startsWith('#')?'h2':'p';return '<'+tag+'>'+escape(line.replace(/^#+ /,'')).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>')+'</'+tag+'>'}).join('')
}
export function editor(root,x,ctx){
 const {B,I,E,row,menu,ask,modal,input,select,field,read,api,toast,files,request,save}=ctx;
 const tool=E('div','toolbar'),stage=E('div','');
 const value=decode(x.body,null);
 const commit=v=>{if(!read)save(JSON.stringify(v))};
 let output=()=>stage.innerText;
 const itemTitle=E('h2','',x.name);root.append(itemTitle,tool,stage);
 function extra(el){if(!read)tool.append(el);return el}
 function action(name,fn,sym){return extra(B(name,fn,sym))}
 async function office(kind,sheets){
  const r=await fetch(api+'/office',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:x.name,kind,sheets,body:output()})});
  if(!r.ok)throw Error('Export failed. Check file size or formatting.');
  saveAs(x.name+'.'+kind,await r.blob())
 }
 function photo(fn){
  const input=document.createElement('input');input.type='file';input.accept='image/jpeg,image/png';
  input.onchange=async()=>{if(input.files.length){const id=await ctx.attach(input.files[0]);fn(api+'/file/'+id)}};
  input.click()
 }
 async function illustrate(fn){
   const prompt=window.prompt('Describe the picture. It will also be saved to your AIRA image library.');if(!prompt)return;
   toast('Creating illustration…');const r=await request('/api/image',{prompt});
   const img=r.image?new Response(Uint8Array.from(atob(r.image.split(',')[1]),c=>c.charCodeAt(0))):await fetch('/api/items/'+r.id+'/image');
   if(!img.ok)throw Error('Image unavailable.');
   fn(api+'/file/'+await ctx.attach(new File([await img.blob()],'Illustration.png',{type:'image/png'})))
 }
 function ai(){
   if(read)return;
   tool.append(B('AI',e=>menu(e,['Ask AI','Rewrite','Summarize','Improve writing','Fix grammar','Translate','Make shorter','Make longer','Continue writing','Generate content',...(x.kind==='Sheet'?['Clean data','Analyze trends','Generate formulas']:[])].map(v=>[v,()=>{
     const question=['Translate','Ask AI','Generate content'].includes(v)?prompt(v):v;if(!question)return;
     const edit=!['Summarize','Ask AI','Analyze trends'].includes(v);
     ask(v+' · '+question+'. Use the attached file '+x.name+(edit?'. Return the complete revised file.':''),edit?x.kind:'',edit)
   },'Sparkles'])),'Sparkles'))
 }
 if(['Document','Page'].includes(x.kind)){
  const paper=E('div','paper');paper.contentEditable=String(!read);paper.setAttribute('aria-label','Document body');
  paper.innerHTML=clean(x.body||'<p><br></p>');stage.append(paper);
  const outline=E('details','document-outline');
 const headingList=E('div','outline-links');outline.append(E('summary','','Document outline'),headingList);stage.prepend(outline);
 function refreshOutline(){
  const headings=[...paper.querySelectorAll('h1,h2,h3,h4')].slice(0,250);
  const rows=headings.map((heading,i)=>{
   const label=heading.textContent.replace(/\s+/g,' ').trim().slice(0,180)||'Untitled heading';
   const b=B(label,()=>{heading.scrollIntoView({block:'center',behavior:'auto'});if(!read){paper.focus({preventScroll:true});const selection=window.getSelection();if(selection){const range=document.createRange();range.selectNodeContents(heading);range.collapse(true);selection.removeAllRanges();selection.addRange(range)}}},'', 'outline-heading outline-level-'+heading.tagName.slice(1));
   b.setAttribute('aria-label','Jump to heading '+(i+1)+': '+label);return b
  });
  headingList.replaceChildren(...(rows.length?rows:[E('p','muted','Add headings to build your outline.')]))
 }
 refreshOutline();
 function update(){if(!read){save(clean(paper.innerHTML));refreshOutline()}}
  paper.oninput=update;paper.onchange=e=>{if(e.target.type==='checkbox'){e.target.toggleAttribute('checked',e.target.checked);update()}};
  paper.onpaste=e=>{e.preventDefault();exec('insertText',e.clipboardData.getData('text/plain'))};
  const exec=(cmd,arg)=>{paper.focus();document.execCommand(cmd,false,arg);update()};
  const blocks={Paragraph:['formatBlock','p'],Heading:['formatBlock','h2'],'Heading 1':['formatBlock','h1'],'Heading 3':['formatBlock','h3'],'Heading 4':['formatBlock','h4'],Quote:['formatBlock','blockquote'],Code:['formatBlock','pre'],Bullets:['insertUnorderedList'],Numbers:['insertOrderedList'],Checklist:['insertHTML','<input type="checkbox"> Task<br>'],Divider:['insertHorizontalRule'],Table:['insertHTML','<table><tbody><tr><td>Column 1</td><td>Column 2</td></tr><tr><td>Value</td><td>Value</td></tr></tbody></table><p><br></p>']};
  const add=e=>menu(e,Object.keys(blocks).map(k=>[k,()=>exec(...blocks[k])]));
  const blockButton=action('Block',add,'Plus');if(blockButton)blockButton.setAttribute('aria-label','Insert or format block');
  paper.onkeydown=e=>{if(e.key==='/'&&!read&&!window.getSelection().toString()){e.preventDefault();add(e)}};
  for(const [k,v] of [['B','bold'],['I','italic'],['U','underline'],['↶','undo'],['↷','redo']])action(k,()=>exec(v)).title=v;
  const color=extra(input('Text color','#325895','color'));color.onchange=()=>exec('foreColor',color.value);
  action('Link',()=>{const link=prompt('HTTPS address');if(/^https?:\/\//.test(link))exec('createLink',link)},'Link');
  action('Embed',e=>menu(e,Object.values(files).filter(f=>!f.trash&&f.id!==x.id).map(f=>[f.name,()=>exec('insertHTML','<a href="/spaces?space='+api.split('/').pop()+'&item='+f.id+'">'+escape(f.name)+'</a>')])));
  action('Image',()=>photo(src=>exec('insertImage',src)));
  action('Arrange',e=>{
    const on=!paper.classList.toggle('arranging');
    for(const b of paper.children)b.draggable=!on;
    paper.contentEditable=String(on);e.currentTarget.textContent=on?'Arrange':'Done'
  });
  let moving;
  paper.ondragstart=e=>{if(paper.classList.contains('arranging'))moving=e.target};
  paper.ondragover=e=>e.preventDefault();paper.ondrop=e=>{
    e.preventDefault();e.stopPropagation();document.querySelector('main').classList.remove('drop');
    let el=e.target;while(el&&el.parentElement!==paper)el=el.parentElement;
    if(moving&&el&&moving.parentElement===paper){paper.insertBefore(moving,el);update()}moving=null
  };
  tool.onmousedown=e=>{if(e.target.closest('button'))e.preventDefault()};
  ai();
  tool.append(B('Export',e=>menu(e,[['PDF / Print',()=>print()],['Word document',()=>office('docx')],['HTML',()=>saveAs(x.name+'.html','<!doctype html><meta charset="utf-8">'+clean(paper.innerHTML),'text/html')],['Markdown',()=>saveAs(x.name+'.md',[...paper.children].map(el=>(/^H[1-4]$/.test(el.tagName)?'#'.repeat(+el.tagName[1])+' ':'')+el.innerText).join('\n\n')||paper.innerText)]]),'Download'));
  return
 }
 if(x.kind==='Sheet'){
  const sheets=Array.isArray(value)&&value.length?value:[{name:'Sheet 1',rows:[['','','','']]}];
  if(sheets.some(s=>!Array.isArray(s?.rows)||s.rows.some(r=>!Array.isArray(r)))){stage.textContent='Invalid spreadsheet data';return}
  let index=0,filter='',sel=[0,0],sortDir=1;
  const abc='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function render(){
   const s=sheets[index],rows=s.rows;if(!rows.length)rows.push([]);
   const table=E('table','sheet'),width=Math.min(26,Math.max(4,...rows.map(r=>r.length))),height=Math.max(12,rows.length);
   const cache=new Map();
   let budget=200000;
   const at=(r,c,seen=new Set())=>{
    if(--budget<0)return '#LIMIT';
    const id=r+','+c;
    if(!cache.has(id))cache.set(id,calculate(r,c,seen));
    return cache.get(id)
   };
   const calculate=(r,c,seen)=>{
    const id=r+','+c,v=String(rows[r]?.[c]??'');
    if(!v.startsWith('='))return v;
    if(seen.has(id)||seen.size>50)return '#CYCLE';
    const next=new Set(seen);next.add(id);
    const formula=v.slice(1).toUpperCase().replace(/\s/g,''),m=formula.match(/^(SUM|AVERAGE|MIN|MAX|COUNT)\(([A-Z])(\d+):([A-Z])(\d+)\)$/);
    if(m&&+m[5]<=1000){
     const nums=[];for(let i=+m[3]-1;i<+m[5];i++)for(let j=abc.indexOf(m[2]);j<=abc.indexOf(m[4]);j++){
      const val=at(i,j,next);if(String(val).startsWith('#'))return val;if(val!==''&&Number.isFinite(+val))nums.push(+val)
     }
     const sum=nums.reduce((a,b)=>a+b,0);return {SUM:sum,COUNT:nums.length,AVERAGE:nums.length?sum/nums.length:'#DIV/0',MIN:nums.length?Math.min(...nums):0,MAX:nums.length?Math.max(...nums):0}[m[1]]
    }
    const bits=formula.split(/([+*/-])/);
    if(bits.length>99)return '#VALUE';
    const values=[],ops=[];
    for(let i=0;i<bits.length;i+=2){
     const t=bits[i],ref=t.match(/^([A-Z])([1-9]\d*)$/),n=ref?+at(+ref[2]-1,abc.indexOf(ref[1]),next):Number(t);
     if(!Number.isFinite(n)||!t)return '#VALUE';
     if(bits[i-1]==='*')values[values.length-1]*=n;
     else if(bits[i-1]==='/'){if(!n)return '#DIV/0';values[values.length-1]/=n}
     else values.push(bits[i-1]==='-'?-n:n)
    }return values.reduce((a,b)=>a+b,0)
   };
   function refresh(){
    cache.clear();budget=200000;
    for(const el of table.querySelectorAll('input')){
     const r=+el.dataset.r,c=+el.dataset.c,val=at(r,c),fmt=s.formats?.[r+','+c];
     if(document.activeElement!==el)el.value=val;
     el.style.fontWeight=fmt?.bold?'700':'';el.style.color=fmt?.color||'';
     el.style.background=s.threshold!=null&&val!==''&&+val>=s.threshold?'#b2d9ae':'';
    }
   }
   const head=E('tr','',E('th'));for(let c=0;c<width;c++)head.append(E('th','',abc[c]));table.append(head);
   for(let r=0;r<height;r++){
    const line=E('tr','',E('th','',String(r+1)));table.append(line);
    for(let c=0;c<width;c++){
     const el=input('');el.setAttribute('aria-label',abc[c]+(r+1));el.dataset.r=r;el.dataset.c=c;el.readOnly=read;
     el.onfocus=()=>{sel=[r,c];el.value=rows[r]?.[c]??''};el.onblur=()=>{el.value=at(r,c)};
     el.oninput=()=>{while(rows.length<=r)rows.push([]);while(rows[r].length<=c)rows[r].push('');rows[r][c]=el.value;commit(sheets);refresh()};
     line.append(E('td','',el))
    }
   }
   const filterBox=input('Filter rows',filter);filterBox.oninput=()=>{filter=filterBox.value;[...table.rows].slice(2).forEach((tr,i)=>tr.hidden=!(rows[i+1]||[]).join(' ').toLowerCase().includes(filter.toLowerCase()))};filterBox.oninput();
   const tabs=E('div','row wrap',...sheets.map((f,i)=>B(f.name,()=>{index=i;render()},'',index===i?'active':'')),filterBox);
   stage.replaceChildren(tabs,E('div','scroll',table));refresh();
   tool.replaceChildren();
   const update=()=>{commit(sheets);render()};
   action('Tab',()=>{const name=prompt('Sheet name','Sheet '+(sheets.length+1));if(name&&sheets.length<10){index=sheets.length;sheets.push({name,rows:[[]]});update()}},'Plus');
   action('Row',()=>{if(height>=1000)return toast('1,000-row limit');while(rows.length<=height)rows.push([]);update()},'Plus');
   action('Column',()=>{if(width>=26)return toast('26-column limit');while(rows[0].length<=width)rows[0].push('');update()},'Plus');
   action('Sort',()=>{rows.splice(1,rows.length-1,...rows.slice(1).sort((a,b)=>sortDir*String(a[sel[1]]??'').localeCompare(String(b[sel[1]]??''),undefined,{numeric:true})));sortDir*=-1;update()});
   const format=()=>((s.formats??={})[sel.join(',')]??={});
   action('Bold',()=>{format().bold=!format().bold;update()});
   const color=extra(input('Cell color','#345673','color'));color.onchange=()=>{format().color=color.value;update()};
   action('Highlight',()=>{const t=prompt('Highlight values at or above (blank clears)');if(t!==null){s.threshold=t&&isFinite(+t)?+t:null;update()}});
   tool.append(B('Chart',()=>{
    const list=rows.map((r,i)=>[r[0]||i+1,at(i,sel[1])]).filter(([,v])=>v!==''&&isFinite(+v));
    if(!list.length)return toast('Select a numeric column first.');
    const max=Math.max(1,...list.map(a=>Math.abs(a[1])));
    modal('Column '+abc[sel[1]],list.map(([name,val])=>{const bar=E('progress','grow');bar.max=max;bar.value=Math.abs(val);return row(String(name),bar,String(val))}))
   },'ChartColumn'));
   ai();tool.append(B('CSV',()=>saveAs(x.name+'.csv',csv.unparse(rows,{escapeFormulae:true}),'text/csv')),B('XLSX',()=>office('xlsx',sheets)));
   stage.append(E('small','','Select a column to sort or chart. Formulas include =A1+B1 and =SUM(A1:A8).'))
  }
  render();return
 }
 if(x.kind==='Slides'){
  const slides=Array.isArray(value)&&value.length?value:[{title:x.name,body:''}];let pos=0;
  output=()=>slides.map(z=>'## '+z.title+'\n'+z.body).join('\n\n');
  function render(){
   const slide=slides[pos],thumbs=E('div','row scroll'),page=E('div','slide'),title=input('Slide title',slide.title),text=E('textarea'),notes=E('textarea');
   for(const [n,s] of slides.entries()){
    const b=B(String(n+1)+' '+String(s.title).slice(0,15),()=>{pos=n;render()},'',pos===n?'active':'');b.style.flexShrink='0';thumbs.append(b);
    b.draggable=!read;b.ondragstart=e=>e.dataTransfer.setData('slide',String(n));b.ondragover=e=>e.preventDefault();b.ondrop=e=>{e.stopPropagation();e.preventDefault();const i=e.dataTransfer.getData('slide');if(i&&!read){slides.splice(n,0,slides.splice(+i,1)[0]);pos=n;commit(slides);render()}}
   }
   text.value=slide.body||'';text.placeholder='Slide content';notes.value=slide.notes||'';notes.placeholder='Speaker notes';
   for(const [el,k] of [[title,'title'],[text,'body'],[notes,'notes']]){el.readOnly=read;el.oninput=()=>{slide[k]=el.value;commit(slides)}}
   page.append(title,text);if(slide.image?.startsWith(api+'/file/')){const img=E('img','preview');img.src=slide.image;img.style.maxHeight='140px';page.append(img)}
   page.style.background=({Night:'#143a43',Paper:'#fff6df',White:'#ffffff'})[slide.theme]||'#ffffff';page.style.color=slide.theme==='Night'?'#fff':'#142325';
   if(slide.layout==='Centered'){title.style.textAlign=text.style.textAlign='center'}
   if(slide.layout==='Title only')text.hidden=true;
   if(slide.shape){const shape=E('span');shape.style.cssText='display:block;width:50px;height:50px;flex:none;background:#79a5ce;border-radius:'+(slide.shape==='Circle'?'100%':'6px');page.append(shape)}
   stage.replaceChildren(thumbs,page,notes);tool.replaceChildren();
   const update=()=>{commit(slides);render()};
   action('Slide',()=>{slides.splice(++pos,0,{title:'',body:'',theme:slide.theme});update()},'Plus');
   if(slides.length>1)action('Delete',()=>{slides.splice(pos,1);pos=Math.max(0,pos-1);update()});
   extra(select(['White','Night','Paper'],slide.theme,v=>{slide.theme=v;update()},'Theme'));
   extra(select(['Standard','Centered','Title only'],slide.layout,v=>{slide.layout=v;update()},'Layout'));
   extra(select(['No shape','Circle','Square'],slide.shape,v=>{slide.shape=v==='No shape'?'':v;update()},'Shape'));
   const attach=url=>{slide.image=url;update()};action('Image',()=>photo(attach));action('Illustrate',()=>illustrate(attach));
   ai();
   tool.append(B('Present',async()=>{
    const present=E('div','slide');present.style.cssText='position:fixed;inset:0;z-index:100;margin:0;width:100vw;height:100dvh;aspect-ratio:auto';
    function draw(){
     const z=slides[pos];present.style.background=z.theme==='Night'?'#143a43':z.theme==='Paper'?'#fff6df':'white';present.style.color=z.theme==='Night'?'white':'#142325';
     present.replaceChildren(E('h1','',z.title),E('div','reply',z.layout==='Title only'?'':z.body));
     if(z.image?.startsWith(api+'/file/')){const img=E('img','preview');img.src=z.image;present.append(img)}
     present.append(row(B('Previous',()=>{pos=Math.max(0,pos-1);draw()}),B('Next',()=>{pos=Math.min(slides.length-1,pos+1);draw()}),B('Exit',exit)))
    }
    function key(e){if(e.key==='Escape')exit();if(e.key==='ArrowRight'||e.key==='ArrowLeft'){pos=Math.max(0,Math.min(slides.length-1,pos+(e.key==='ArrowRight'?1:-1)));draw()}}
    function exit(){window.removeEventListener('keydown',key);if(document.fullscreenElement)document.exitFullscreen();present.remove();render()}
    document.body.append(present);draw();window.addEventListener('keydown',key);await present.requestFullscreen?.().catch(()=>{})
   },'Play'),B('PPTX',()=>office('pptx')),B('PDF',()=>{const all=E('div');slides.forEach(z=>all.append(E('div','slide',E('h1','',z.title),E('div','reply',z.body))));stage.replaceChildren(all);print();render()}))
  }
  render();return
 }
 if(x.kind==='Canvas')board(stage,tool,ctx,commit,photo,ai,value)
}


function board(stage,tool,ctx,commit,photo,ai,value){
 const {E,B,I,input,select,read,api}=ctx;
 let nodes=Array.isArray(value)?value:[],zoom=1,pan=[0,0],mode=read?'Pan':'Move',drag=null,selected=[],source,undo=[],redo=[];
 const canvas=E('canvas','board'),g=canvas.getContext('2d'),images=new Map();
 stage.append(canvas,E('small','','Shift-click to select several objects. Double-click a label to edit. Use Pan to move around.'));
 const draw=()=>{
  const w=canvas.clientWidth,h=canvas.clientHeight;
  canvas.width=w*2;canvas.height=h*2;g.scale(2,2);g.fillStyle='#fbfbf9';g.fillRect(0,0,w,h);
  g.fillStyle='#dadcdf';for(let i=pan[0]%24;i<w;i+=24)for(let j=pan[1]%24;j<h;j+=24)g.fillRect(i,j,1.8,1.8);
  g.translate(...pan);g.scale(zoom,zoom);g.lineWidth=2;g.font='15px Inter, sans-serif';
  for(const n of nodes){
   g.strokeStyle='#577384';g.beginPath();
   if(n.from){
    const a=nodes.find(o=>o.id===n.from),b=nodes.find(o=>o.id===n.to);if(!a||!b)continue;
    const ang=Math.atan2(b.y-a.y,b.x-a.x),dx=Math.cos(ang),dy=Math.sin(ang);
    const len=Math.min(82/Math.abs(dx),42/Math.abs(dy));
    const x=b.x+80-dx*len,y=b.y+40-dy*len;
    g.moveTo(a.x+80,a.y+40);g.lineTo(x,y);
    if(n.kind==='Arrow'){g.lineTo(x-12*dx+6*dy,y-12*dy-6*dx);g.moveTo(x,y);g.lineTo(x-12*dx-6*dy,y-12*dy+6*dx)}g.stroke()
   }
   if(n.path){for(const p of n.path)g.lineTo(p[0],p[1]);g.stroke()}
  }
  for(const n of nodes.filter(n=>n.id)){
   g.strokeStyle=selected.includes(n)||source===n?'#078979':'#bcc6c9';g.fillStyle=n.kind==='Sticky'?'#fff2b6':'white';g.beginPath();
   if(n.kind==='Circle')g.ellipse(n.x+80,n.y+40,80,40,0,0,Math.PI*2);else g.roundRect(n.x,n.y,160,80,9);
   if(n.kind!=='Text'){g.fill();g.stroke()}
   if(n.src?.startsWith(api+'/file/')){
    if(!images.has(n.src)){const img=new Image();img.onload=draw;img.src=n.src;images.set(n.src,img)}
    const img=images.get(n.src);if(img.naturalWidth)g.drawImage(img,n.x,n.y,160,80)
   }
   g.fillStyle='#263943';String(n.text||'').match(/.{1,18}/g)?.slice(0,3).forEach((t,i)=>g.fillText(t,n.x+10,n.y+24+i*19,140))
  }
 };
 function checkpoint(){undo.push(structuredClone(nodes));if(undo.length>40)undo.shift();redo=[]}
 function change(){commit(nodes);draw()}
 function history(from,to){if(!from.length)return;to.push(nodes);nodes=from.pop();selected=[];source=null;change()}
 function point(e){const r=canvas.getBoundingClientRect();return [(e.clientX-r.left-pan[0])/zoom,(e.clientY-r.top-pan[1])/zoom]}
 const hit=([x,y])=>nodes.slice().reverse().find(n=>n.id&&x>=n.x&&x<=n.x+160&&y>=n.y&&y<=n.y+80);
 const id=()=>crypto.randomUUID();
 canvas.onpointerdown=e=>{
  const [x,y]=point(e),n=hit([x,y]);canvas.setPointerCapture(e.pointerId);
  if(mode==='Pan'){drag={p:[e.clientX-pan[0],e.clientY-pan[1]]};return}
  if(mode==='Draw'){checkpoint();drag={path:[[x,y]]};nodes.push(drag)}
  else if(mode==='Arrow'||mode==='Connector'){
   if(source&&n&&source!==n){checkpoint();nodes.push({kind:mode,from:source.id,to:n.id});source=null;change()}else source=n
  }else if(mode==='Move'){
   if(!e.shiftKey)selected=[];
   if(n){selected=[...new Set([...selected,...nodes.filter(v=>v===n||n.group&&v.group===n.group)])];checkpoint();drag={x,y}}
  }else{
   const text=prompt(mode+' label','');if(text===null)return;checkpoint();nodes.push({id:id(),kind:mode,x,y,text});change()
  }draw()
 };
 canvas.onpointermove=e=>{
  if(!drag)return;
  const [x,y]=point(e);
  if(drag.p)pan=[e.clientX-drag.p[0],e.clientY-drag.p[1]];
  else if(drag.path)drag.path.push([x,y]);
  else{for(const n of selected){n.x+=x-drag.x;n.y+=y-drag.y}drag.x=x;drag.y=y}
  draw()
 };
 canvas.onlostpointercapture=()=>{if(drag&&!drag.p)change();drag=null};
 canvas.ondblclick=e=>{const n=hit(point(e));if(read||!n)return;const t=prompt('Label',n.text);if(t!==null){checkpoint();n.text=t;change()}};
 if(!read){
  tool.append(select(['Move','Pan','Sticky','Box','Circle','Text','Arrow','Connector','Draw'],mode,v=>{mode=v;source=null},'Board tool'),
    I('Undo','Undo',()=>history(undo,redo)),I('Redo','Redo',()=>history(redo,undo)),
    B('Group',()=>{checkpoint();const group=id();selected.forEach(n=>n.group=group);change()}),
    B('Delete',()=>{checkpoint();nodes=nodes.filter(n=>!selected.includes(n)&&!selected.some(o=>o.id===n.from||o.id===n.to));selected=[];source=null;change()}),
    B('Image',()=>photo(src=>{checkpoint();nodes.push({id:id(),kind:'Image',src,x:(50-pan[0])/zoom,y:(50-pan[1])/zoom});change()})),
    B('Mind map',()=>{const name=prompt('Main idea');if(!name)return;checkpoint();const root=id();nodes.push({id:root,x:200,y:160,text:name});['Why','What','How'].forEach((text,i)=>{const key=id();nodes.push({id:key,text,x:i*190,y:10},{from:root,to:key,kind:'Arrow'})});change()}));ai()
 }
 tool.append(B('−',()=>{zoom=Math.max(.2,zoom/1.2);draw()}),B('+',()=>{zoom=Math.min(4,zoom*1.2);draw()}),B('PNG',()=>canvas.toBlob(blob=>saveAs('Canvas.png',blob))),B('PDF',()=>print()));
 const ro=new ResizeObserver(()=>{if(canvas.isConnected)draw();else ro.disconnect()});ro.observe(canvas)
}

