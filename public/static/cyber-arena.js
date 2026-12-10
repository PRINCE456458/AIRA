(() => {
"use strict";
const $=id=>document.getElementById(id);
const missions=[
{category:"IDENTITY SECURITY",title:"A login that doesn't look right",story:"A team member reports an unexpected sign-in notification. The location is unfamiliar and the person says they are not currently signing in.",evidence:["Unexpected sign-in alert","User denies the activity","Account has important access"],options:[
["Verify and contain","Contact the user through a trusted channel, secure the account and review sign-in history.",true,"Correct. Verify identity independently, contain the account risk and preserve the relevant security records."],
["Ignore the alert","Assume it is a harmless notification and wait for another report.",false,"Risky. An unrecognised sign-in should be checked promptly, not dismissed."],
["Share the alert widely","Post account details in a public team channel to ask who recognises it.",false,"Unsafe. Keep account details private and share incident information only with authorised responders."]
]},
{category:"DATA PROTECTION",title:"A file-sharing link is exposed",story:"A project document appears to be accessible to more people than intended. The team needs to prevent further exposure and understand what happened.",evidence:["Unexpected access scope","Document contains internal notes","Sharing settings can be reviewed"],options:[
["Restrict access and audit","Limit access to approved people, notify the owner and review available access records.",true,"Correct. Reduce exposure first, involve the owner and review access records through approved tools."],
["Forward the link for testing","Send the link to several people and ask them to see if it opens.",false,"Risky. This spreads the exposure further. Avoid distributing a potentially exposed link."],
["Delete every project file","Remove the entire project immediately without checking retention needs.",false,"Overreaction. Preserve required records and follow the organisation's incident process."]
]},
{category:"PHISHING AWARENESS",title:"A suspicious message reaches the team",story:"Several people receive a message pretending to be an urgent account notice. It asks them to follow a link and provide credentials.",evidence:["Unexpected urgency","Requests sign-in details","Sender identity is unverified"],options:[
["Report and warn safely","Use the organisation's report process, warn colleagues through a trusted channel and verify with the real service.",true,"Correct. Report the message, prevent further interaction and verify through a known official route."],
["Click to inspect it","Open the link to see what the page looks like before telling anyone.",false,"Unsafe. Do not interact with suspicious links. Use approved reporting and analysis processes."],
["Reply with questions","Respond to the sender asking them to prove they are legitimate.",false,"Not recommended. Avoid engaging with suspicious senders; verify independently."]
]}
];
missions.push({category:"BACKUP & RECOVERY",title:"A routine backup check fails",story:"A scheduled backup report shows that the latest recovery point is incomplete. The service is still running, but the team needs a reliable recovery plan.",evidence:["Backup verification warning","Service currently available","Recovery readiness uncertain"],options:[
["Follow the recovery checklist","Notify the responsible owner, verify the last known good backup and document recovery readiness.",true,"Correct. Validate recovery points, notify the owner and follow the documented continuity process."],
["Assume the next backup will work","Dismiss the warning because the service is still online.",false,"Risky. Availability now does not prove recoverability. Backup health should be checked."],
["Make unapproved changes","Change backup settings without review to force a quick success.",false,"Unsafe. Follow approved change controls so recovery data and service reliability are protected."]
]});
let mission=0,selected=-1,score=100,correct=0,report=[],reviewed=false;
function start(){mission=0;selected=-1;score=100;correct=0;report=[];$("cyberArenaIntro").hidden=true;$("cyberArenaResult").hidden=true;$("cyberArenaGame").hidden=false;render();}
function render(){
const m=missions[mission];selected=-1;reviewed=false;
$("cyberArenaMission").textContent="INCIDENT "+String(mission+1).padStart(2,"0")+" / 04";
$("cyberArenaThreat").textContent="THREAT LEVEL · "+(mission===0?"ELEVATED":mission===1?"HIGH":"CONTROLLED");
$("cyberArenaScore").textContent="DEFENSE SCORE · "+score;
window.AiraProgress($("cyberArenaMeter"),mission/4*100);
$("cyberArenaCategory").textContent=m.category;$("cyberArenaTitle").textContent=m.title;$("cyberArenaStory").textContent=m.story;
$("cyberArenaEvidence").replaceChildren();m.evidence.forEach(v=>{const s=document.createElement("span");s.textContent="◈ "+v;$("cyberArenaEvidence").append(s);});
$("cyberArenaOptions").replaceChildren();m.options.forEach((o,i)=>{const b=document.createElement("button");b.type="button";b.className="cyber-arena-option";b.setAttribute("aria-pressed","false");const t=document.createElement("b"),d=document.createElement("span");t.textContent=String.fromCharCode(65+i)+". "+o[0];d.textContent=o[1];b.append(t,d);b.addEventListener("click",()=>choose(i));$("cyberArenaOptions").append(b);});
$("cyberArenaFeedback").textContent="Select the safest defensive response.";$("cyberArenaNext").disabled=true;$("cyberArenaNext").textContent=mission===3?"Complete incident review ↗":"Confirm response ↗";
}
function choose(i){selected=i;Array.from($("cyberArenaOptions").children).forEach((b,n)=>b.setAttribute("aria-pressed",String(n===i)));$("cyberArenaFeedback").textContent="Selected: "+missions[mission].options[i][0]+". Confirm to review the security reasoning.";$("cyberArenaNext").disabled=false;}
function confirm(){
if(selected<0)return;const next=$("cyberArenaNext");
if(!reviewed){const m=missions[mission],o=m.options[selected];if(o[2])correct++;else score=Math.max(0,score-25);
report.push({incident:m.title,response:o[0],correct:o[2],explanation:o[3]});
$("cyberArenaFeedback").textContent=(o[2]?"✓ Good defensive decision. ":"△ Learning point. ")+o[3];
$("cyberArenaScore").textContent="DEFENSE SCORE · "+score;reviewed=true;next.disabled=false;next.textContent=mission===3?"Finish review ↗":"Next incident ↗";return;}
mission++;if(mission<missions.length)render();else finish();
}
function finish(){
$("cyberArenaGame").hidden=true;$("cyberArenaResult").hidden=false;window.AiraProgress($("cyberArenaMeter"),100);
const rank=score>=90?"DEFENSE SPECIALIST":score>=65?"SECURITY ANALYST":score>=40?"SECURITY TRAINEE":"AWARENESS STARTER";
$("cyberArenaRank").textContent=rank;$("cyberArenaSummary").textContent="You made "+correct+" of 4 safest choices and finished with "+score+"/100 defense points. "+(correct===4?"Excellent incident judgement. You prioritised verification, containment and privacy.":"Review the explanations below and remember: verify independently, limit exposure and follow approved incident procedures.");
$("cyberArenaStats").replaceChildren();[["SAFE DECISIONS",correct+"/4"],["DEFENSE SCORE",score+"/100"],["INCIDENTS REVIEWED",String(missions.length)]].forEach(([l,v])=>{const s=document.createElement("span"),b=document.createElement("b");s.textContent=l;b.textContent=v;s.append(b);$("cyberArenaStats").append(s);});
}
function debrief(){
const prompt="Explain my fictional Cyber Defense Arena report as a beginner-friendly defensive cybersecurity mentor. Score: "+score+"/100. Safe choices: "+correct+"/"+missions.length+". Incident decisions: "+report.map((r,i)=>(i+1)+". "+r.incident+" — "+r.response+". "+r.explanation).join(" | ")+". Teach the defensive principles, identify one concept to revise, and give me a short safe practice checklist. Do not provide offensive instructions.";
const input=document.querySelector("#input"),form=document.querySelector("#form");
if(!input||!form){$("cyberArenaStatus").textContent="Open AIRA chat and paste your debrief prompt.";return;}
if(location.hash!=="#/chat"){location.hash="#/chat";setTimeout(()=>send(prompt),500);}else send(prompt);
}
function send(prompt){const target=document.querySelector("#input");if(!target){$("cyberArenaStatus").textContent="Open AIRA chat and paste your debrief prompt.";return;}target.value=prompt;target.dispatchEvent(new Event("input",{bubbles:true}));target.focus();$("cyberArenaStatus").textContent="Debrief added to AIRA chat. Press Send when ready.";}
function init(){if(!$("cyberArenaStart"))return;$("cyberArenaStart").addEventListener("click",start);$("cyberArenaNext").addEventListener("click",confirm);$("cyberArenaAgain").addEventListener("click",()=>{$("cyberArenaResult").hidden=true;$("cyberArenaIntro").hidden=false;$("cyberArenaGame").hidden=true;});$("cyberArenaDebrief").addEventListener("click",debrief);}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();