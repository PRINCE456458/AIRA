/* Evidence-led shopping tools. No commerce API, background monitor or checkout. */
(() => {
  "use strict";
  const modes = [
    ["discovery", "Product discovery", "Find product options"],
    ["prices", "Price & feature comparison", "Compare price features warranty delivery"],
    ["reviews", "Review insights", "Summarize available reviews pros cons concerns"],
    ["advisor", "Product advisor", "Recommend options for needs and budget"],
    ["bargains", "Bargain hunter", "Find documented deals and coupon conditions"],
    ["compatibility", "Compatibility checker", "Check manufacturer compatibility specifications"],
    ["sustainability", "Sustainability evidence", "Find verified sustainability certifications and evidence"],
  ];
  function node(tag, text, cls) { const e=document.createElement(tag); if(text!==undefined)e.textContent=text; if(cls)e.className=cls; return e; }
  function safeUrl(raw) { try { const u=new URL(raw); return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:''; } catch {return ''; } }
  function field(label,opts={}) { const l=node('label',undefined,'sr-field'); l.append(node('span',label)); const i=node(opts.type==='textarea'?'textarea':'input'); for(const [k,v] of Object.entries(opts)){if(k==='type'&&v==='textarea')continue; i.setAttribute(k,v);} l.append(i); return [l,i]; }
  function button(label,click,primary=false) { const b=node('button',label,primary?'primary':'ghost'); b.type='button'; b.addEventListener('click',click); return b; }
  function select(options){const s=node('select'); for(const [value,label] of options){const o=node('option',label);o.value=value;s.append(o);}return s;}
  function wrap(label,i){const l=node('label',undefined,'sr-field');l.append(node('span',label),i);return l;}
  function note(text){return node('p',text,'sr-note');}
  function buildQuery(mode,values){
    const focus=modes.find(x=>x[0]===mode)?.[2]||modes[0][2];
    return `${values.product} ${values.budget?`budget ${values.budget} `:''}${values.region?`${values.region} `:''}${focus} ${values.brand||''}. Use case: ${values.use||'not specified'}. Requirements or compatibility: ${values.requirements||'not specified'}. Based only on cited search snippets; distinguish confirmed facts from inference. Only quote a price, stock, delivery, reviews, discounts or sustainability claims if documented by sources; state unavailable data. Compare options and explain tradeoffs, potential concerns and checks with seller. Do not invent scores, assert fake-review detection or imply exhaustive coverage.`.slice(0,4000);
  }
  function mount(box,config={}) {
    const K=window.AiraKit;
    if(!K||!box)return;
    const active=typeof config.active==='function'?config.active:()=>box.isConnected;
    const root=node('section',undefined,'shopping-research');
    root.append(node('h2','Shopping Research'),note('Research products with sources, then compare the options that matter to you. Confirm prices, stock, delivery and warranties directly with the seller. Results are search snippets, not a live store inventory or comprehensive review database.'));
    const modesRow=node('div',undefined,'sr-modes');
    let mode='discovery';
    for(const [key,label] of modes){const b=button(label,()=>{mode=key; for(const item of modesRow.children)item.setAttribute('aria-pressed',String(item===b));});b.setAttribute('aria-pressed',String(key===mode));modesRow.append(b);}
    const inputs=node('div',undefined,'sr-grid');
    const [pl,p]=field('Product or category',{placeholder:'e.g. gaming phone',maxlength:80});
    const [bl,b]=field('Budget and currency',{placeholder:'e.g. INR 15000',maxlength:25});
    const [rl,r]=field('Region or delivery location',{placeholder:'e.g. India',maxlength:24});
    const [brl,br]=field('Preferred brands or styles',{placeholder:'Optional',maxlength:40});
    const [ul,u]=field('Use case',{placeholder:'e.g. gaming, battery life',maxlength:100});
    const [cl,c]=field('Must-have features / compatibility',{placeholder:'e.g. laptop model, RAM type',maxlength:150});
    inputs.append(pl,bl,rl,brl,ul,cl);
    const results=node('div',undefined,'sr-results');results.setAttribute('aria-live','polite');
    const run=button('Research with sources',async()=>{
      if(!p.value.trim()){results.replaceChildren(note('Enter a product or category.'));p.focus();return;}
      if(K.features?.().search===false){results.replaceChildren(note('Web search is not configured. You can still compare your own quotes below.'));return;}
      run.disabled=true;run.textContent='Researching…';results.replaceChildren(note('Searching available sources…'));
      try {
        const response=await K.call('/api/research','POST',{query:buildQuery(mode,{product:p.value.trim(),budget:b.value.trim(),region:r.value.trim(),brand:br.value.trim(),use:u.value.trim(),requirements:c.value.trim()})});
        if(!active())return;
        results.replaceChildren();
        if(!response.ok){results.append(note(response.data?.error||'Research failed. Try again.'));return;}
        const d=response.data||{};const safeSources=Array.isArray(d.sources)?d.sources:[];
        if(typeof d.answer==='string'&&d.answer.trim()){results.append(node('h3','Research findings'),node('div',d.answer,'sr-answer'));}else results.append(note('No usable research answer returned.'));
        results.append(node('h3','Source references'),note('Open source links to check current facts and seller information.'));
        const invalid=d.citation_check?.invalid;if(Array.isArray(invalid)&&invalid.length)results.append(note(`Unverified reference numbers: ${invalid.join(', ')}.`));
        let n=0;
        safeSources.forEach((s,i)=>{const href=safeUrl(s?.url);if(!href)return;n++;const card=node('div',undefined,'sr-source');const a=node('a',`[${i+1}] ${String(s.title||href).slice(0,400)}`);a.href=href;a.target='_blank';a.rel='noopener noreferrer';card.append(a);if(s.date)card.append(note(`Source-reported date: ${String(s.date).slice(0,80)}`)); if(s.body)card.append(note(String(s.body).slice(0,650))); if(config.saveLink)card.append(button('Save link',async()=>{await config.saveLink({title:String(s.title||href).slice(0,400),url:href});}));results.append(card);});
        if(!n)results.append(note('No usable source links returned. Treat findings as unverified.'));
      }catch(e){if(active())results.replaceChildren(note('Could not complete research. Try again.'));}
      finally{run.disabled=false;run.textContent='Research with sources';}
    },true);
    root.append(modesRow,inputs,run,results);
    // Manual comparison: prices/attributes are explicitly user entered, not inferred or fetched.
    const comparison=node('section',undefined,'sr-panel');comparison.append(node('h3','Compare your own quotes'),note('Enter seller quotes in the same currency. Your entries stay in this view until you leave. Ranking uses only these prices, not delivery fees or product quality. Historical price charts require actual price history and are not available here.'));
    const quoteForm=node('div',undefined,'sr-grid');
    const [nl,n]=field('Product name',{maxlength:100,placeholder:'Product A'}),[qal,qa]=field('Quoted price',{type:'number',min:'0',step:'any',placeholder:'0.00'}),[qcl,qc]=field('Currency',{maxlength:3,placeholder:'INR'}),[qfl,qf]=field('Features, warranty or seller notes',{maxlength:220,placeholder:'Battery, size, shipping, warranty…'});
    quoteForm.append(nl,qal,qcl,qfl);const table=node('div',undefined,'sr-table');const quoteMsg=note('');quoteMsg.setAttribute('aria-live','polite');let quotes=[];
    function draw(){table.replaceChildren();if(!quotes.length){table.append(note('No manual quotes added.'));return;}const t=node('table');const cap=node('caption','User-entered quotes');const head=node('thead');const h=node('tr');for(const text of ['Product','Quote','Features / notes',''])h.append(node('th',text));head.append(h);const tb=node('tbody');const same=quotes.every(x=>x.currency===quotes[0].currency);const lowest=same?Math.min(...quotes.map(x=>x.price)):null;for(const item of quotes){const tr=node('tr');tr.append(node('td',item.name),node('td',`${item.currency} ${item.price.toLocaleString(undefined,{maximumFractionDigits:2})}${same&&item.price===lowest?' · Lowest entered price':''}`),node('td',item.notes||'Not provided'));const td=node('td');td.append(button('Remove',()=>{quotes=quotes.filter(x=>x!==item);draw();}));tr.append(td);tb.append(tr);}t.append(cap,head,tb);table.append(t);if(!same)table.append(note('Different currencies cannot be ranked without exchange-rate data.'));}
    comparison.append(quoteForm,button('Add quote',()=>{if(!n.value.trim()||qa.value===''||!Number.isFinite(Number(qa.value))||Number(qa.value)<0||!/^[A-Za-z]{3}$/.test(qc.value.trim())){quoteMsg.textContent='Enter a name, nonnegative price and three-letter currency.';return;}if(quotes.length>=20){quoteMsg.textContent='Remove a quote before adding more (20 maximum).';return;}quotes.push({name:n.value.trim(),price:Number(qa.value),currency:qc.value.trim().toUpperCase(),notes:qf.value.trim()});n.value='';qa.value='';qf.value='';quoteMsg.textContent='Quote added.';draw();}),quoteMsg,table);draw();
    const reminders=node('section',undefined,'sr-panel');reminders.append(node('h3','Price, stock & release reminders'),note('Set a manual reminder to check prices again, restocks or new model releases. This does not track prices or stock automatically. Alerts are available while AIRA is open, as in Reminders.'));
    const watchType=select([['price','Check price / deals'],['stock','Check stock'],['release','Check a new release']]);const [wl,w]=field('Product to check',{maxlength:80,placeholder:'Product name'}),[dl,due]=field('Date and time',{type:'datetime-local'});const fields=node('div',undefined,'sr-grid');fields.append(wrap('Reminder type',watchType),wl,dl);
    const reminderMsg=note('');reminderMsg.setAttribute('aria-live','polite');
    const reminderBtn=button('Create check reminder',async()=>{
      const product=w.value.trim();const date=new Date(due.value);if(!product||!due.value||!Number.isFinite(date.getTime())||date.getTime()<=Date.now()){reminderMsg.textContent='Enter a product and a future date and time.';return;}
      const title=`Shopping: ${watchType.options[watchType.selectedIndex].text} — ${product}`.slice(0,120);
      if(!window.confirm(`Create this manual reminder?\n${title}\n${due.value.replace('T',' ')}`))return;
      reminderBtn.disabled=true;
      try{const response=await K.call('/api/tasks','POST',{kind:'reminder',title,due:due.value,priority:1});if(!active())return;reminderMsg.textContent=response.ok?'Check reminder added. Open Reminders to manage it.':response.data?.error||'Could not add reminder.';if(response.ok){w.value='';due.value='';}}catch(e){if(active())reminderMsg.textContent='Could not add reminder.';}finally{reminderBtn.disabled=false;}
    },true);
    const reminderLink=node('a','Open Reminders','ghost linkbtn');reminderLink.href='#/reminders';reminders.append(fields,reminderBtn,reminderLink,reminderMsg);
    root.append(comparison,reminders);box.append(root);return root;
  }
  window.AiraShoppingResearch=Object.freeze({mount,buildQuery,safeUrl});
})();
