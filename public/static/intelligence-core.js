(() => {
"use strict";
const $=id=>document.getElementById(id), mission=$("icMission"), context=$("icContext"), form=$("icForm");
if(!mission||!form||form.dataset.ready)return;form.dataset.ready="1";
let current=null;
const routes=[
{key:"study",name:"STUDY SPECIALIST",words:["learn","study","exam","revise","explain","syllabus","homework","math","physics","chemistry","practice"],why:"Best for learning, explanations, revision and structured practice."},
{key:"coder",name:"CODER SPECIALIST",words:["code","bug","debug","python","javascript","website","app","api","program","software","build"],why:"Best for implementation, debugging and technical problem-solving."},
{key:"builder",name:"BUILDER SPECIALIST",words:["design","product","startup","prototype","landing page","ui","ux","business idea"],why:"Best for turning product ideas into clear build specifications."},
{key:"aira",name:"AIRA GENERAL",words:["research","compare","plan","write","analyse","analyze","strategy","career"],why:"Best for mixed tasks that need reasoning, planning and clear communication."}
];
const stepsFor=(style,complexity)=>{
const steps=[["Clarify the outcome","Extract the goal, constraints and definition of success from your brief."],["Gather the right context","Identify what information, files or examples are needed before work begins."],["Work in focused stages","Complete the core task in small, reviewable steps using the recommended AIRA mode."],["Verify the result","Check accuracy, completeness and whether the result meets your original goal."]];
if(style==="deep")steps.splice(1,1,["Research and compare","Map credible sources, compare alternatives and separate facts from assumptions."]);
if(style==="fast")steps.splice(1,1,["Choose a practical route","Prioritise the shortest safe path to a useful first result."]);
if(style==="learn")steps.splice(2,1,["Build while learning","Explain each stage in simple language and include a small practice checkpoint."]);
if(complexity==="beginner")steps[2][1]+=" Define unfamiliar terms and avoid unexplained jargon.";
if(complexity==="advanced")steps[2][1]+=" Include trade-offs, edge cases and quality checks.";
return steps;
};
function makePlan(){
const task=mission.value.trim(),extra=context.value.trim();if(!task){mission.focus();return;}
const text=(task+" "+extra).toLowerCase();
const ranked=routes.map((r,i)=>({r,i,score:r.words.reduce((n,w)=>n+(text.includes(w)?1:0),0)})).sort((a,b)=>b.score-a.score||a.i-b.i);
const chosen=ranked[0].score?ranked[0].r:routes[3],style=$("icStyle").value,complexity=$("icComplexity").value;
current={task,extra,style,complexity,mode:chosen.key,modeName:chosen.name,steps:stepsFor(style,complexity)};
$("icModeName").textContent=chosen.name;$("icModeWhy").textContent=chosen.why;
const list=$("icSteps");list.replaceChildren();
current.steps.forEach((step,i)=>{const item=document.createElement("div");item.className="ic-step";const num=document.createElement("span");num.textContent=String(i+1).padStart(2,"0");const copy=document.createElement("div");const title=document.createElement("b");title.textContent=step[0];const desc=document.createElement("p");desc.textContent=step[1];copy.append(title,desc);item.append(num,copy);list.append(item);});
$("icEmpty").hidden=true;$("icPlan").hidden=false;$("icPlanState").textContent="PLAN READY";$("icApprove").checked=false;$("icExecute").disabled=true;$("icStatus").textContent="Plan prepared. Review the specialist and steps, then approve when ready.";
}
form.addEventListener("submit",e=>{e.preventDefault();makePlan();});
$("icApprove").addEventListener("change",e=>{$("icExecute").disabled=!e.target.checked;});
$("icExecute").addEventListener("click",()=>{
if(!current||!$("icApprove").checked)return;
const input=$("input"),mode=$("mode");if(!input){$("icStatus").textContent="AIRA chat composer was not found. Open Chat and try again.";return;}
if(mode&&Array.from(mode.options).some(o=>o.value===current.mode))mode.value=current.mode;
const steps=current.steps.map((s,i)=>(i+1)+". "+s[0]+": "+s[1]).join("\n");
input.value="Act as my "+current.modeName+" and help me complete this mission.\n\nMISSION:\n"+current.task+"\n\nCONTEXT:\n"+(current.extra||"Not provided")+"\n\nPREFERRED WORK STYLE: "+current.style+"\nCOMPLEXITY: "+current.complexity+"\n\nAPPROVED WORKFLOW:\n"+steps+"\n\nWork through the stages in order. Ask for missing information when necessary, be transparent about uncertainty, do not claim actions you have not performed, and show the result for my review. Do not take external actions or change accounts/files without my explicit confirmation.";
input.dispatchEvent(new Event("input",{bubbles:true}));input.focus();location.hash="#/chat";$("icStatus").textContent="Approved brief placed in chat. Review it and press Send to begin.";
});
mission.addEventListener("input",()=>{if(current){current=null;$("icPlan").hidden=true;$("icEmpty").hidden=false;$("icPlanState").textContent="INPUT CHANGED";$("icStatus").textContent="Mission changed. Build a fresh plan to continue."; }});
})();