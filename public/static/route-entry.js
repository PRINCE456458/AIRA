(()=>{"use strict";
const pathToView={chat:"chat",writing:"write",write:"write",image:"image",research:"research",pdf:"docs",docs:"docs",projects:"projects",life:"life",agents:"agents",builder:"builder",repair:"repair",voice:"voice",files:"files",planner:"planner","study-planner":"planner",tasks:"tasks",reminders:"reminders",expenses:"expenses",library:"library",memory:"memory",toolbox:"toolbox",vision:"vision",hologram:"hologram",guardian:"guardian",settings:"settings",pro:"pro",help:"help"};
const labels={chat:"AIRA Chat",write:"Writing Studio",image:"Image Studio",research:"Research",docs:"PDF & Notes",projects:"Projects",life:"Life Solver",agents:"Agent Hub",builder:"App Builder",repair:"Repair Lab",voice:"AIRA Voice",files:"PDF & DOCX Creator",planner:"Study Planner",tasks:"Tasks",reminders:"Reminders",expenses:"Expenses",library:"Library",memory:"AIRA Memory",toolbox:"Toolbox",vision:"AIRA Vision",hologram:"AIRA Avatar",guardian:"AIRA Guardian",settings:"Settings",pro:"Plan & Limits",help:"Help & Support"};
const parts=location.pathname.split("/").filter(Boolean),slug=parts[0],view=pathToView[slug];
if(!view)return;
document.body.classList.add("aira-standalone-page");
if(!location.hash)location.replace("#/"+view+(view==="projects"&&parts[1]?"/"+parts[1]:""));
const main=document.querySelector(".main");
if(main&&!document.querySelector(".aira-toolbar")){
const bar=document.createElement("header");bar.className="aira-toolbar";
const back=document.createElement("a");back.className="aira-toolback";back.href="/";back.setAttribute("aria-label","Back to AIRA home");back.textContent="←";
const brand=document.createElement("a");brand.className="aira-toolbrand";brand.href="/";brand.innerHTML="AIRA <b>AI</b>";
const name=document.createElement("span");name.className="aira-toolname";name.textContent=labels[view]||"AIRA Tool";
const login=document.createElement("a");login.className="aira-tool-login";login.href="/login";login.textContent="Log in";
bar.append(back,brand,name,login);main.prepend(bar);
}
const update=()=>{const match=location.hash.match(/^#\/(\w+)/);const key=match&&match[1];const name=document.querySelector(".aira-toolname");if(name)name.textContent=labels[key]||"AIRA Tool";};
window.addEventListener("hashchange",update);update();
document.addEventListener("click",event=>{const a=event.target.closest('a[href^="#/"]');if(!a)return;const bits=a.getAttribute("href").slice(2).split("/");const target=bits[0];if(!pathToView[target])return;event.preventDefault();const slug=target==="write"?"writing":target==="docs"?"pdf":target;location.assign("/"+slug+(bits[1]?"/"+bits[1]:""));});
})();