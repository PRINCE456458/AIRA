(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const ids = ["pfName","pfRole","pfAbout","pfProject","pfChallenge","pfSolution","pfOutcome","pfSkills","pfLink"];
  const defaults = {
    pfName:"Your Name",pfRole:"AI & Web Developer",
    pfAbout:"I build thoughtful digital experiences and explore how AI can solve real problems.",
    pfProject:"AIRA AI",
    pfChallenge:"Making a personal AI workspace that brings useful tools into one clear experience.",
    pfSolution:"Designed a modular interface and connected chat, study, creation and productivity experiences.",
    pfOutcome:"A growing project that demonstrates product thinking, frontend development and iterative building.",
    pfSkills:"Python · Flask · JavaScript · AI",pfLink:""
  };
  const read = () => Object.fromEntries(ids.map(id => [id,($(id)?.value || "").trim()]));
  const safeUrl = value => { try { const u = new URL(value); return ["http:","https:"].includes(u.protocol) ? u.href : ""; } catch (_) { return ""; } };
  const escapeHtml = value => String(value || "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  function render() {
    const d=read(), name=d.pfName || "Your Name";
    $("pfPreviewBrand").innerHTML=escapeHtml(name.split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase())+'<span>.</span>';
    $("pfPreviewName").textContent=name;
    $("pfPreviewRole").textContent=d.pfRole || "Creative Developer";
    $("pfPreviewAbout").textContent=d.pfAbout;
    $("pfPreviewProject").textContent=d.pfProject || "Featured project";
    $("pfPreviewChallenge").textContent=d.pfChallenge;
    $("pfPreviewSolution").textContent=d.pfSolution;
    $("pfPreviewOutcome").textContent=d.pfOutcome;
    $("pfPreviewSkills").replaceChildren(...(d.pfSkills||"").split(/[·,]/).map(x=>x.trim()).filter(Boolean).slice(0,10).map(x=>{const el=document.createElement("span");el.textContent=x;return el;}));
    $("pfPreviewFooter").textContent=(name+" · 2026").toUpperCase();
    const link=safeUrl(d.pfLink), a=$("pfPreviewLink");
    a.hidden=!link; if(link) a.href=link;
  }
  function setStatus(message){$("pfStatus").textContent=message;}
  function portfolioDocument(d) {
    const name=d.pfName||"Portfolio", link=safeUrl(d.pfLink);
    const skills=(d.pfSkills||"").split(/[·,]/).map(x=>x.trim()).filter(Boolean).slice(0,10);
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="'+escapeHtml(d.pfAbout)+'"><title>'+escapeHtml(name)+' — Portfolio</title><style>*{box-sizing:border-box}body{margin:0;background:#090a11;color:#f3efff;font:16px/1.7 Inter,system-ui,sans-serif}.wrap{width:min(900px,92%);margin:auto}.nav{padding:25px 0;border-bottom:1px solid #292436;color:#a99bc5;font-size:12px;letter-spacing:2px}.hero{padding:90px 0 65px}.eyebrow,small{color:#b39aff;letter-spacing:2px;font-size:11px;font-weight:700}h1{font-size:clamp(42px,8vw,76px);line-height:1;margin:18px 0 8px;letter-spacing:-4px}h2{font-size:25px;color:#c4b2f4;margin:0}p{color:#b0a9bf;max-width:700px}.card{padding:30px;border:1px solid #302744;border-radius:18px;background:linear-gradient(145deg,#171322,#0d0d15)}.grid{display:grid;grid-template-columns:1fr 1fr;gap:22px}.grid>div:last-child{grid-column:1/-1}.tags{display:flex;flex-wrap:wrap;gap:8px;margin-top:22px}.tags span{padding:7px 12px;border:1px solid #42345d;border-radius:30px;color:#d8c9ff;font-size:12px}.link{display:inline-block;margin-top:22px;color:#d8c9ff;text-decoration:none}@media(max-width:600px){.grid{grid-template-columns:1fr}.grid>div:last-child{grid-column:auto}.hero{padding:60px 0 40px}}</style></head><body><main class="wrap"><div class="nav">'+escapeHtml(name.toUpperCase())+' / PORTFOLIO</div><header class="hero"><small>INDEPENDENT CREATOR · TECHNOLOGY</small><h1>'+escapeHtml(name)+'</h1><h2>'+escapeHtml(d.pfRole)+'</h2><p>'+escapeHtml(d.pfAbout)+'</p></header><section class="card"><small>SELECTED PROJECT / CASE STUDY</small><h2 style="margin:12px 0 24px;color:#fff">'+escapeHtml(d.pfProject)+'</h2><div class="grid"><div><small>THE CHALLENGE</small><p>'+escapeHtml(d.pfChallenge)+'</p></div><div><small>THE APPROACH</small><p>'+escapeHtml(d.pfSolution)+'</p></div><div><small>OUTCOME & LEARNING</small><p>'+escapeHtml(d.pfOutcome)+'</p></div></div><div class="tags">'+skills.map(x=>'<span>'+escapeHtml(x)+'</span>').join("")+'</div>'+(link?'<a class="link" href="'+escapeHtml(link)+'" target="_blank" rel="noopener noreferrer">VIEW PROJECT ↗</a>':"")+'</section><div class="nav">BUILT WITH CURIOSITY · 2026</div></main></body></html>';
  }
  ids.forEach(id=>$(id)?.addEventListener("input",render));
  $("pfSave")?.addEventListener("click",()=>{try{localStorage.setItem("aira_portfolio_forge_v1",JSON.stringify(read()));setStatus("Draft saved on this device.");}catch(_){setStatus("Could not save in this browser. You can still export the page.");}});
  $("pfReset")?.addEventListener("click",()=>{ids.forEach(id=>{if($(id)) $(id).value=defaults[id];});render();setStatus("Sample content restored.");});
  $("pfExport")?.addEventListener("click",()=>{const d=read(), blob=new Blob([portfolioDocument(d)],{type:"text/html;charset=utf-8"}), url=URL.createObjectURL(blob), a=document.createElement("a");a.href=url;a.download=(d.pfName||"my") .toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") + "-portfolio.html";document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);setStatus("Portfolio HTML exported. Open the file in a browser to preview it.");});
  $("pfAsk")?.addEventListener("click",()=>{const d=read(), input=$("input"), form=$("form");if(!input||!form){setStatus("Open AIRA chat to send your draft for improvement.");return;}input.value="Improve this portfolio copy so it sounds clear, credible and professional. Do not invent achievements, numbers or experience. Keep it suitable for a student developer.\n\n"+JSON.stringify(d,null,2);input.dispatchEvent(new Event("input",{bubbles:true}));input.focus();location.hash="#/chat";setStatus("Draft added to the AIRA chat composer. Review it, then press Send when ready.");});
  try { const saved=JSON.parse(localStorage.getItem("aira_portfolio_forge_v1")||"null");if(saved&&typeof saved==="object") ids.forEach(id=>{if(typeof saved[id]==="string"&&$(id)) $(id).value=saved[id].slice(0,500);}); } catch(_){}
  render();
})();