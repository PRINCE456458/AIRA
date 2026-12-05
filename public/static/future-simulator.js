(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const scenarios = {
    startup: {
      brief: "Build a useful AI product with limited time and resources. Balance speed, trust and product quality.",
      rounds: [
        {phase:"01 · FIND THE SIGNAL",title:"What problem will you solve?",story:"You have a small team and four weeks. Everyone has a different idea. What is your first move?",choices:[
          ["Talk to real users","Interview a few potential users and identify one painful problem.",[-4,12,5]],
          ["Build a flashy demo","Create an impressive prototype first and attract attention.",[-12,-2,15]],
          ["Study the market","Map competitors and identify a focused gap before building.",[-7,7,2]]
        ]},
        {phase:"02 · BUILD THE CORE",title:"Your first product decision",story:"You understand the problem. Now decide how to spend your limited build time.",choices:[
          ["One feature, done well","Ship one reliable feature and test it with early users.",[-8,12,7]],
          ["Many features at once","Build a wide feature set to look more complete.",[-18,-5,12]],
          ["No-code prototype","Use simple tools to validate the workflow before investing heavily.",[-3,5,9]]
        ]},
        {phase:"03 · EARN TRUST",title:"A difficult quality trade-off",story:"A demo is ready, but testing reveals confusing outputs. Your launch date is close.",choices:[
          ["Delay and improve","Fix the confusing parts and explain current limitations.",[-8,15,-4]],
          ["Launch with clear limits","Release a small beta with transparent warnings and feedback.",[-3,8,10]],
          ["Hide the rough edges","Focus the launch on the best-looking demo screens.",[5,-16,8]]
        ]},
        {phase:"04 · GROW WITH PURPOSE",title:"The first growth opportunity",story:"A popular community notices your product. You can grow quickly, but support capacity is limited.",choices:[
          ["Invite a small beta group","Grow slowly, collect feedback and improve onboarding.",[-4,10,6]],
          ["Open the doors","Make it public immediately and learn from the traffic.",[-12,-4,16]],
          ["Partner with a community","Work with a relevant group and set clear expectations.",[-6,8,11]]
        ]}
      ]
    },
    creator: {
      brief: "Build a trusted tech creator identity. Choose what to publish, how to learn and how to grow sustainably.",
      rounds: [
        {phase:"01 · DEFINE YOUR VOICE",title:"What will people remember?",story:"You want to start creating tech content. There are many topics you could cover.",choices:[
          ["Teach what you are learning","Share beginner-friendly lessons and honest progress.",[-2,12,7]],
          ["Chase viral trends","Post whatever is trending, even when it is outside your interests.",[-5,-5,14]],
          ["Pick a clear niche","Choose one topic and make a simple content promise.",[-3,10,5]]
        ]},
        {phase:"02 · CREATE THE FIRST SERIES",title:"Your first 5 posts",story:"You have limited time and no professional setup. How do you make your first series?",choices:[
          ["Simple screen recordings","Show one useful concept per post with clear explanations.",[-3,9,8]],
          ["Wait for perfect gear","Spend time planning a polished setup before publishing.",[-14,2,-4]],
          ["Build a repeatable format","Create a consistent template you can improve each week.",[-6,8,10]]
        ]},
        {phase:"03 · HANDLE FEEDBACK",title:"A post gets critical comments",story:"Some viewers point out a mistake in your explanation. Others are supportive.",choices:[
          ["Correct it publicly","Thank viewers, fix the information and share the correction.",[-2,16,2]],
          ["Ignore all feedback","Keep posting without reviewing what people say.",[0,-12,5]],
          ["Turn it into a lesson","Explain what changed and how you verified the facts.",[-4,14,8]]
        ]},
        {phase:"04 · BUILD COMMUNITY",title:"Your audience starts growing",story:"You now have a small audience asking for more. What is your next move?",choices:[
          ["Create a useful free resource","Offer notes or a checklist that genuinely helps viewers.",[-5,12,9]],
          ["Post more than you can manage","Increase output sharply to maximise reach.",[-10,-4,13]],
          ["Ask the audience","Use a poll to choose the next topic and set a realistic schedule.",[-2,11,10]]
        ]}
      ]
    },
    hackathon: {
      brief: "Take a hackathon idea from rough concept to a working demo. Make smart scope, teamwork and presentation decisions.",
      rounds: [
        {phase:"01 · PICK THE PROBLEM",title:"The clock starts now",story:"Your team has a short build window. You need a problem that matters and can be demonstrated.",choices:[
          ["Solve one narrow pain point","Choose a small problem with a clear user and measurable result.",[-2,11,9]],
          ["Build a huge platform","Aim for a complete product with many connected features.",[-15,-3,12]],
          ["Validate with a quick survey","Ask a few likely users what they actually need.",[-4,13,4]]
        ]},
        {phase:"02 · PLAN THE BUILD",title:"The team has different strengths",story:"One teammate knows frontend, another likes data, and you are learning AI. How do you organise?",choices:[
          ["Define clear ownership","Split tasks by strengths and agree on one integration point.",[-2,10,12]],
          ["Everyone builds everything","Let everyone work independently and combine it later.",[-8,-5,4]],
          ["Make a tiny end-to-end slice","Get one complete user journey working before expanding.",[-5,9,11]]
        ]},
        {phase:"03 · PROVE IT WORKS",title:"A demo issue appears",story:"The prototype works in some cases but fails on an edge case. Presentation time is close.",choices:[
          ["Fix the core flow","Prioritise the main user journey and test it again.",[-8,10,8]],
          ["Add more features","Keep building and hope the demo path is smooth.",[-12,-5,10]],
          ["Prepare an honest fallback","Show the working flow and explain known limitations clearly.",[-3,8,7]]
        ]},
        {phase:"04 · TELL THE STORY",title:"The judges arrive",story:"You have a working prototype. The final challenge is explaining why it matters.",choices:[
          ["Lead with the user problem","Show the pain point, your solution and a live user journey.",[-2,12,11]],
          ["Lead with technical jargon","Explain the architecture before showing the result.",[0,-3,3]],
          ["Show evidence and next steps","Demo the product, share what you tested and what comes next.",[-3,13,8]]
        ]}
      ]
    }
  };
  let active = null, round = 0, selected = -1, totals = {budget:70,trust:50,momentum:50}, decisions = [];
  const clamp = n => Math.max(0,Math.min(100,n));
  function setBar(id,value){$(id).textContent=value;window.AiraProgress($("futureSim"+id.replace("futureSim","")+"Bar"),value);}
  function updateHud(){
    [["Budget","budget"],["Trust","trust"],["Momentum","momentum"]].forEach(([label,key])=>{
      $("futureSim"+label).textContent=totals[key];
      window.AiraProgress($("futureSim"+label+"Bar"),totals[key]);
    });
  }
  function start(){
    active=scenarios[$("futureSimScenario").value];round=0;selected=-1;totals={budget:70,trust:50,momentum:50};decisions=[];
    $("futureSimStart").hidden=true;$("futureSimResult").hidden=true;$("futureSimGame").hidden=false;
    updateHud();renderRound();
  }
  function renderRound(){
    const item=active.rounds[round];selected=-1;
    $("futureSimRound").textContent="DECISION "+(round+1)+" / "+active.rounds.length;
    $("futureSimPhase").textContent=item.phase;$("futureSimTitle").textContent=item.title;$("futureSimStory").textContent=item.story;
    $("futureSimFeedback").textContent="Choose carefully. Each option has a different trade-off.";
    $("futureSimNext").disabled=true;$("futureSimNext").textContent=round===active.rounds.length-1?"Complete simulation ↗":"Lock decision & continue ↗";
    $("futureSimChoices").replaceChildren();
    item.choices.forEach((choice,index)=>{
      const button=document.createElement("button");button.type="button";button.className="future-sim-choice";button.setAttribute("aria-pressed","false");
      const title=document.createElement("b"),desc=document.createElement("span");title.textContent=String.fromCharCode(65+index)+". "+choice[0];desc.textContent=choice[1];button.append(title,desc);
      button.addEventListener("click",()=>choose(index));$("futureSimChoices").append(button);
    });
  }
  function choose(index){
    selected=index;Array.from($("futureSimChoices").children).forEach((el,i)=>el.setAttribute("aria-pressed",String(i===index)));
    const choice=active.rounds[round].choices[index],impact=choice[2];
    const labels=["Budget","Trust","Momentum"],effects=impact.map((n,i)=>labels[i]+" "+(n>=0?"+":"")+n).join(" · ");
    $("futureSimFeedback").textContent="Selected: "+choice[0]+". Projected impact: "+effects+". Lock it in to continue.";
    $("futureSimNext").disabled=false;
  }
  function lock(){
    if(selected<0)return;
    const item=active.rounds[round],choice=item.choices[selected],impact=choice[2];
    totals.budget=clamp(totals.budget+impact[0]);totals.trust=clamp(totals.trust+impact[1]);totals.momentum=clamp(totals.momentum+impact[2]);
    decisions.push({phase:item.phase,question:item.title,choice:choice[0],reason:choice[1],impact});
    updateHud();round++;
    if(round<active.rounds.length)renderRound();else finish();
  }
  function finish(){
    $("futureSimGame").hidden=true;$("futureSimResult").hidden=false;
    const score=Math.round((totals.budget+totals.trust+totals.momentum)/3);
    const rank=score>=78?"VISIONARY":score>=62?"STRATEGIST":score>=45?"BUILDER":"EARLY EXPLORER";
    const title=score>=78?"A bold plan with strong foundations":score>=62?"A thoughtful path with room to scale":score>=45?"A promising experiment — refine the weak spots":"A valuable first run. Your next move is to learn and iterate.";
    const lowest=Object.entries(totals).sort((a,b)=>a[1]-b[1])[0][0];
    const suggestions={budget:"Protect your runway: reduce scope and spend only where it validates the core idea.",trust:"Strengthen trust: communicate clearly, test carefully and make limitations visible.",momentum:"Build momentum: shorten feedback loops and ship one useful next step."};
    $("futureSimRank").textContent=rank;$("futureSimOutcome").textContent=title;
    $("futureSimSummary").textContent="You finished with an overall index of "+score+"/100. Your strongest asset is "+Object.entries(totals).sort((a,b)=>b[1]-a[1])[0][0]+". The biggest opportunity is "+lowest+". "+suggestions[lowest];
    $("futureSimFinalStats").replaceChildren();
    [["BUDGET",totals.budget],["TRUST",totals.trust],["MOMENTUM",totals.momentum]].forEach(([label,value])=>{const el=document.createElement("span"),b=document.createElement("b");el.textContent=label;b.textContent=value+"/100";el.append(b);$("futureSimFinalStats").append(el);});
    $("futureSimStatus").textContent="Run completed locally. Ask AIRA for a personalised debrief whenever you're ready.";
  }
  function buildDebrief(){
    const scenarioName=$("futureSimScenario").selectedOptions[0].textContent;
    return "Analyse my AIRA Future Simulator run as a supportive strategy coach. Scenario: "+scenarioName+". Final resources: budget "+totals.budget+"/100, trust "+totals.trust+"/100, momentum "+totals.momentum+"/100. Decisions: "+decisions.map((d,i)=>(i+1)+". "+d.question+" — "+d.choice+" ("+d.reason+")").join("; ")+". Give me: (1) what I did well, (2) the biggest risk in my strategy, (3) a better alternative for one decision, (4) three practical next steps, and (5) one lesson to remember. Be specific and explain trade-offs. Treat this as a fictional learning simulation, not a prediction.";
  }
  function sendDebrief(){
    const prompt=buildDebrief(),input=document.querySelector("#input"),form=document.querySelector("#form");
    if(!input||!form){if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(prompt).then(()=>$("futureSimStatus").textContent="Debrief copied. Open AIRA chat and paste it.");else $("futureSimStatus").textContent="Open AIRA chat and paste this debrief: "+prompt;return;}
    const chatLink=document.querySelector('a[href="#/chat"]');if(location.hash!=="#/chat"&&chatLink){location.hash="#/chat";setTimeout(()=>{const target=document.querySelector("#input"),f=document.querySelector("#form");if(target&&f){target.value=prompt;target.dispatchEvent(new Event("input",{bubbles:true}));target.focus();$("futureSimStatus").textContent="Debrief added to AIRA chat. Press Send when ready.";}else $("futureSimStatus").textContent="Open AIRA chat and paste your debrief.";},500);}
    else{input.value=prompt;input.dispatchEvent(new Event("input",{bubbles:true}));input.focus();$("futureSimStatus").textContent="Debrief added to AIRA chat. Press Send when ready.";}
  }
  function init(){
    const select=$("futureSimScenario");if(!select||!$("futureSimBegin"))return;
    select.addEventListener("change",()=>{$("futureSimBrief").textContent=scenarios[select.value].brief;});
    $("futureSimBegin").addEventListener("click",start);$("futureSimNext").addEventListener("click",lock);
    $("futureSimReplay").addEventListener("click",()=>{$("futureSimResult").hidden=true;$("futureSimStart").hidden=false;$("futureSimGame").hidden=true;});
    $("futureSimDebrief").addEventListener("click",sendDebrief);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();