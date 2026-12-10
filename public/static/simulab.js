(() => {
  "use strict";
  const V = window.AiraViews = window.AiraViews || {};
  const $ = (tag, cls, text) => { const n=document.createElement(tag); if(cls)n.className=cls; if(text!==undefined)n.textContent=text; return n; };
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const fmt=(v)=>Number(v).toLocaleString(undefined,{maximumFractionDigits:2});
  const presets = {
    population:{name:"Population growth",unit:"people",steps:40,params:[["Starting population",1000,100,10000,100],["Growth rate (%)",2,0,10,.1],["Capacity",5000,500,20000,100]],describe:"Model how a population changes over time with a growth rate and a carrying capacity.",run:(p)=>{let x=p[0],out=[x];for(let i=0;i<40;i++){x=clamp(x+x*(p[1]/100)*(1-x/p[2]),0,p[2]);out.push(x);}return out;}},
    traffic:{name:"Traffic flow",unit:"vehicles",steps:40,params:[["Initial queue",20,0,200,1],["Arrivals per step",18,0,60,1],["Service capacity",20,1,60,1]],describe:"Explore how arrivals and road capacity affect a simplified traffic queue.",run:(p)=>{let q=p[0],out=[q];for(let i=0;i<40;i++){q=Math.max(0,q+p[1]-p[2]);out.push(q);}return out;}},
    network:{name:"Network load",unit:"% capacity",steps:40,params:[["Initial load (%)",25,0,100,1],["Incoming load per step",3,0,15,.5],["Processing capacity per step",2,0,15,.5]],describe:"Test how incoming demand and processing capacity affect network utilization.",run:(p)=>{let x=p[0],out=[x];for(let i=0;i<40;i++){x=clamp(x+p[1]-p[2],0,250);out.push(x);}return out;}},
    study:{name:"Study progress",unit:"topics",steps:30,params:[["Topics remaining",20,1,60,1],["Topics completed per day",2,.1,10,.1],["Days per week",5,1,7,1]],describe:"Estimate study completion under a simple consistent-work schedule.",run:(p)=>{let x=p[0],out=[x];for(let i=0;i<30;i++){x=Math.max(0,x-(i%7<p[2]?p[1]:0));out.push(x);}return out;}}
  };
  function simulate(key,params){return presets[key].run(params);}
  function canvasChart(canvas,series,labels){
    const ctx=canvas.getContext("2d"),w=canvas.width= Math.max(320,canvas.clientWidth*2),h=canvas.height=260;
    ctx.clearRect(0,0,w,h);const pad={l:48,r:18,t:18,b:34},all=series.flatMap(s=>s.data),max=Math.max(1,...all),min=Math.min(0,...all),x0=pad.l,y0=h-pad.b,cw=w-pad.l-pad.r,ch=h-pad.t-pad.b;
    ctx.font="22px system-ui";ctx.strokeStyle="rgba(180,160,220,.18)";ctx.fillStyle="#a99dbb";ctx.lineWidth=1;
    for(let i=0;i<=4;i++){const y=y0-ch*i/4;ctx.beginPath();ctx.moveTo(x0,y);ctx.lineTo(x0+cw,y);ctx.stroke();ctx.fillText(fmt(min+(max-min)*i/4),4,y+7);}
    series.forEach((s,idx)=>{ctx.beginPath();ctx.lineWidth=4;ctx.strokeStyle=idx?"#38bdf8":"#b58cff";s.data.forEach((v,i)=>{const x=x0+cw*i/Math.max(1,s.data.length-1),y=y0-ch*(v-min)/Math.max(1,max-min);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});ctx.stroke();});
    ctx.fillStyle="#a99dbb";ctx.fillText("Step 0",x0,y0+26);ctx.fillText("Step "+(series[0].data.length-1),x0+cw-100,y0+26);
  }
  V.simulab={
    mount(){},
    show(root){
      root.replaceChildren();root.classList.add("simulab-view");
      const head=$("div","sim-head");head.append($("div","sim-eyebrow","AIRA RESEARCH & EXPERIMENTATION"),$("h2","","SIMULAB"),$("p","","Build a model, change its assumptions, run experiments and compare outcomes."));
      const layout=$("div","sim-layout"),side=$("aside","sim-panel"),main=$("div","sim-main");
      const modelTitle=$("h3","","Choose a simulation"),modelPick=$("div","sim-models");
      let key="population",params=[],baseline=[],current=[],timer=null,step=0,compare=false;
      const controls=$("div","sim-controls"),chartCard=$("section","sim-panel sim-chart-card"),canvas=$("canvas","sim-chart"),legend=$("div","sim-legend"),metrics=$("div","sim-metrics"),status=$("p","sim-status","Ready to run.");
      const actionRow=$("div","sim-actions"),run=$("button","sim-primary","▶ Run simulation"),pause=$("button","sim-button","Ⅱ Pause"),reset=$("button","sim-button","↺ Reset"),compareBtn=$("button","sim-button","⇄ Compare scenario"),save=$("button","sim-button","Save experiment"),csv=$("button","sim-button","Export CSV");
      const scenario=$("section","sim-panel sim-scenario"),scenarioHead=$("div","sim-section-head");scenarioHead.append($("h3","","What-if laboratory"),$("span","sim-chip","SCENARIO B"));
      const scenarioText=$("p","sim-muted","Change one or more assumptions to see how the outcome differs from the baseline.");
      const report=$("section","sim-panel sim-report");
      function paramsFor(k){return presets[k].params.map(x=>x[1]);}
      function renderControls(){
        controls.replaceChildren($("h3","","Model parameters"),$("p","sim-muted",presets[key].describe));
        params=presets[key].params.map(x=>x[1]);
        presets[key].params.forEach((spec,i)=>{
          const wrap=$("label","sim-field"),top=$("span","",spec[0]),val=$("strong","sim-value",fmt(params[i])),range=$("input","sim-range");
          range.type="range";range.min=spec[2];range.max=spec[3];range.step=spec[4];range.value=params[i];
          range.addEventListener("input",()=>{params[i]=Number(range.value);val.textContent=fmt(params[i]);refresh(false);});
          wrap.append(top,val,range);controls.appendChild(wrap);
        });
        refresh(true);
      }
      function refresh(resetBase){
        current=simulate(key,params);if(resetBase||!baseline.length)baseline=current.slice();
        canvasChart(canvas,[{data:current}],[]);updateMetrics();
      }
      function updateMetrics(){
        const start=current[0],end=current[current.length-1],delta=end-start,pct=start?delta/start*100:0;
        metrics.replaceChildren();
        [["Initial",fmt(start)],["Final",fmt(end)],["Change",fmt(delta)],["Change %",fmt(pct)+"%"]].forEach(([a,b])=>{const m=$("div","sim-metric");m.append($("span","",a),$("b","",b));metrics.appendChild(m);});
        legend.replaceChildren($("span","","● Scenario A"));
      }
      function stop(){if(timer){clearInterval(timer);timer=null;}pause.disabled=true;run.disabled=false;}
      function drawFull(){
        const a=baseline.length?baseline:simulate(key,params),b=simulate(key,params);
        canvasChart(canvas,compare?[{data:a},{data:b}]:[{data:current}],[]);
        legend.replaceChildren($("span","","● "+(compare?"Baseline":"Current run")));if(compare)legend.appendChild($("span","sim-blue","● Scenario B"));
      }
      function setStatus(s){status.textContent=s;}
      function runStep(){if(step>=current.length-1){stop();setStatus("Simulation completed.");return;}step++;canvasChart(canvas,[{data:current.slice(0,step+1)}],[]);setStatus("Running · step "+step+" / "+(current.length-1));}
      run.addEventListener("click",()=>{stop();step=0;current=simulate(key,params);baseline=baseline.length?baseline:current.slice();run.disabled=true;pause.disabled=false;setStatus("Simulation running…");timer=setInterval(runStep,120);});
      pause.disabled=true;pause.addEventListener("click",()=>{if(timer){clearInterval(timer);timer=null;pause.textContent="▶ Resume";setStatus("Paused at step "+step+".");}else if(step<current.length-1){pause.textContent="Ⅱ Pause";timer=setInterval(runStep,120);setStatus("Simulation resumed.");}});
      reset.addEventListener("click",()=>{stop();step=0;pause.textContent="Ⅱ Pause";refresh(true);drawFull();setStatus("Reset. Baseline updated.");});
      compareBtn.addEventListener("click",()=>{stop();compare=!compare;compareBtn.textContent=compare?"Hide comparison":"⇄ Compare scenario";drawFull();setStatus(compare?"Comparing baseline with current assumptions.":"Comparison hidden.");});
      save.addEventListener("click",()=>{const item={id:Date.now(),name:presets[key].name,key,params:params.slice(),created:new Date().toISOString()};try{const all=JSON.parse(localStorage.getItem("aira_simulab_experiments_v1")||"[]");all.unshift(item);localStorage.setItem("aira_simulab_experiments_v1",JSON.stringify(all.slice(0,30)));setStatus("Experiment saved on this device.");}catch(e){setStatus("Could not save locally. Export the CSV instead.");}});
      csv.addEventListener("click",()=>{const rows=["step,value",...current.map((v,i)=>i+","+v)].join("\n"),blob=new Blob([rows],{type:"text/csv"}),url=URL.createObjectURL(blob),a=$("a");a.href=url;a.download="aira-simulab-"+key+".csv";a.click();URL.revokeObjectURL(url);});
      actionRow.append(run,pause,reset,compareBtn,save,csv);
      chartCard.append($("div","sim-section-head"),canvas,legend,metrics,actionRow,status);
      const selectModel=$("select","sim-select");Object.entries(presets).forEach(([k,v])=>{const o=$("option","",v.name);o.value=k;selectModel.appendChild(o);});
      selectModel.addEventListener("change",()=>{stop();key=selectModel.value;baseline=[];compare=false;compareBtn.textContent="⇄ Compare scenario";renderControls();drawFull();setStatus("Model changed. Ready.");});
      side.append(modelTitle,selectModel,controls);
      const reportTitle=$("h3","","Experiment designer"),reportDesc=$("p","sim-muted","AIRA creates a test plan from the selected model and your current assumptions.");
      const generate=$("button","sim-primary","Generate experiment plan"),reportBody=$("div","sim-report-body");
      generate.addEventListener("click",()=>{const specs=presets[key].params;reportBody.replaceChildren($("p","","Objective: "+presets[key].describe),$("p","","Variables: "+specs.map(s=>s[0]).join(", ")),$("p","","Method: Run a baseline, vary one parameter at a time, then compare the final value and percentage change."),$("p","","Limitations: This is a simplified deterministic model. Results depend on the assumptions and are not real-world predictions."));});
      report.append(reportTitle,reportDesc,generate,reportBody);
      scenario.append(scenarioHead,scenarioText);
      main.append(chartCard,scenario,report);
      layout.append(side,main);root.append(head,layout);
      renderControls();drawFull();
      if(typeof ResizeObserver!=="undefined"){const ro=new ResizeObserver(()=>drawFull());ro.observe(canvas);}
    }
  };
})();