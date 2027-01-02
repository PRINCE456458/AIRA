/* Deterministic AIRA browser helpers. Source references are data, never executable. */
(function(root){
  "use strict";
  const MAX=20000, OUTPUT=26000;
  const definitions=[
    ["discover","Discover Skills","Search 2,806 reference entries, not installed plugins.","research agents"],
    ["cookbook","OpenAI Cookbook","Search all 68 registered recipes from the pinned MIT source. These are references, not installed runtimes.","voice evaluation"],
    ["text-metrics","Text metrics","Count Unicode characters, word segments and lines.","Hello 世界\nSecond line"],
    ["dedup","Deduplicate lines","Remove repeated lines while keeping the original order.","alpha\nbeta\nalpha"],
    ["json","JSON validation","Check and format JSON locally without executing it.",'{ "ready": true }'],
    ["markdown-check","Markdown check","Check fenced code blocks and heading jumps.","# Title\n### Details"],
    ["markdown-outline","Markdown outline","Extract headings outside code fences.","# Title\n## Details"],
    ["stats","Numeric statistics","Summarize finite numbers separated by whitespace or commas.","1, 2, 3, 4"],
    ["mask","Pattern PII mask","Mask common email, phone and ID-like patterns. Temporary Chat only.",""],
    ["csv","CSV overview","Inspect CSV headers and row dimensions; never evaluate formulas.","name,score\nAlice,42"],
    ["checklist","Checklist","Convert one task per line to a checklist.","Review math\nFinish assignment"],
    ["study","Study allocation","First line: whole minutes. Next lines: topic | optional positive weight.","120\nMath | 2\nPhysics | 1"],
    ["url","URL inspection","Inspect an absolute web URL without visiting it.","https://example.com/path?key=value"],
    ["compare","Compare lines","Put two text blocks on either side of a line containing three hyphens.","old line\n---\nnew line"]
  ].map(([id,name,description,example])=>Object.freeze({id,name,description,example}));
  const byId=new Map(definitions.map(x=>[x.id,x]));
  const aliases={"repository-discovery":"discover","search":"discover","text":"text-metrics","json-validation":"json","deduplicate":"dedup","markdown":"markdown-check","outline":"markdown-outline","numeric-stats":"stats","pii-mask":"mask","csv-overview":"csv","study-allocation":"study","url-inspection":"url","line-compare":"compare"};
  function parse(text){
    const s=String(text);
    if(!/^\s*\/skill(?:\s|$)/i.test(s))return null;
    const m=s.match(/^\s*\/skill(?:\s+([a-z][a-z0-9-]*))?(?:[ \t]*\r?\n|[ \t]+)?([\s\S]*)$/i);
    if(!m)return {id:"",body:""};
    const id=(m[1]||"").toLowerCase();
    return {id:Object.hasOwn(aliases,id)?aliases[id]:id,body:m[2]||""};
  }
  const cleanLines=s=>s.replace(/\r\n?/g,"\n").split("\n");
  const fail=s=>{throw new Error(s)};
  function words(s){
    if(typeof Intl.Segmenter==="function"){
      return [...new Intl.Segmenter(undefined,{granularity:"word"}).segment(s)].filter(x=>x.isWordLike).length;
    }
    return (s.match(/[\p{L}\p{N}\p{M}]+/gu)||[]).length;
  }
  function markdown(s){
    const headings=[],issues=[];
    let fence=null, depth=0;
    cleanLines(s).forEach((line,i)=>{
      const m=line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if(fence){
        if(m&&m[1][0]===fence[0]&&m[1].length>=fence.length&&!m[2].trim())fence=null;
        return;
      }
      if(m){fence=m[1];return;}
      const h=line.match(/^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/);
      if(!h)return;
      if(depth&&h[1].length>depth+1)issues.push("Line "+(i+1)+": heading jumps from H"+depth+" to H"+h[1].length);
      depth=h[1].length;headings.push({depth,text:h[2],line:i+1});
    });
    if(fence)issues.push("An opening code fence has no matching closing fence.");
    return {headings,issues};
  }
  function numeric(s){
    const tokens=s.trim().split(/[\s,]+/).filter(Boolean);
    if(!tokens.length||tokens.length>5000||tokens.some(x=>!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(x)))fail("Enter up to 5,000 finite numbers separated by commas or spaces.");
    const values=tokens.map(Number);
    if(values.some(x=>!Number.isFinite(x)))fail("All numbers must be finite.");
    values.sort((a,b)=>a-b);
    const n=values.length,sum=values.reduce((a,b)=>a+b,0),avg=values.reduce((a,b)=>a+b/n,0);
    const mid=Math.floor(n/2),median=n%2?values[mid]:values[mid-1]/2+values[mid]/2;
    if(!Number.isFinite(sum)||!Number.isFinite(avg))fail("Values are too large to safely aggregate.");
    const fmt=x=>Object.is(x,-0)?"0":String(Number(x.toPrecision(12)));
    return ["Count: "+n,"Sum: "+fmt(sum),"Mean: "+fmt(avg),"Median: "+fmt(median),"Minimum: "+fmt(values[0]),"Maximum: "+fmt(values[n-1])].join("\n");
  }
  function csvRows(s){
    let rows=[],row=[],cell="",quoted=false,closed=false,start=true;
    const push=()=>{if(row.length>=100)fail("CSV exceeds 100 columns.");row.push(cell);cell="";closed=false;start=true};
    const end=()=>{push();if(rows.length>=1001)fail("CSV exceeds 1,001 rows including the header.");rows.push(row);row=[]};
    for(let i=0;i<s.length;i++){
      const ch=s[i];
      if(quoted){
        if(ch==='"'){if(s[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true}}
        else cell+=ch;
      }else if(ch===","){push()}
      else if(ch==="\r"||ch==="\n"){if(ch==="\r"&&s[i+1]==="\n")i++;end()}
      else if(closed)fail("Unexpected character after a closing quote.");
      else if(ch==='"'){if(!start)fail("Quote inside an unquoted CSV field.");quoted=true;start=false}
      else{cell+=ch;start=false}
    }
    if(quoted)fail("Unclosed quoted CSV field.");
    if(row.length||!start||cell||closed||!rows.length)end();
    return rows;
  }
  function mask(s){
    let n=0;
    const replace=label=>()=>{n++;return "["+label+"]"};
    // A bounded pattern assist, not guaranteed anonymization. It does not identify names, addresses, or every identifier.
    const masked=s
      .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,replace("EMAIL"))
      .replace(/(?<!\d)(?:\d{4}[- ]?){2}\d{4}(?!\d)/g,replace("ID-LIKE"))
      .replace(/(?<!\w)(?:\+?\d{1,3}[-. ]?)?(?:\(\d{2,4}\)[-. ]?|\d{2,4}[-. ])?\d{3,5}[-. ]?\d{4,5}(?!\w)/g,replace("PHONE-LIKE"))
      .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g,replace("ID-LIKE"))
      .replace(/(?<!\d)(?:\d[ -]?){13,18}\d(?!\d)/g,replace("NUMBER-LIKE"));
    return "Pattern matches masked: "+n+"\nReview manually before sharing; some personal data may remain.\n\n"+masked;
  }
  function study(s){
    const lines=cleanLines(s).map(x=>x.trim()).filter(Boolean);
    const minutes=Number(lines.shift());
    if(!Number.isInteger(minutes)||minutes<1||minutes>1440||!lines.length||lines.length>50)fail("Enter 1–1,440 whole minutes followed by 1–50 topics, one per line.");
    const rows=lines.map(line=>{
      const [topic,...parts]=line.split("|"),name=topic.trim(),w=parts.length?Number(parts[0]):1;
      if(parts.length>1||!name||!Number.isFinite(w)||w<=0||w>100)fail("Topic format: topic | positive weight (maximum 100).");
      return {name,w};
    });
    const total=rows.reduce((a,b)=>a+b.w,0);
    let left=minutes;
    rows.forEach(r=>{const exact=r.w/total*minutes;r.minutes=Math.floor(exact);r.remainder=exact-r.minutes;left-=r.minutes});
    const priority=[...rows].sort((a,b)=>b.remainder-a.remainder);
    for(let i=0;i<left;i++)priority[i].minutes++;
    return "Total: "+minutes+" minutes\n"+rows.map(r=>r.name+": "+r.minutes+" minutes").join("\n");
  }
  function inspectUrl(s){
    let u;try{u=new URL(s.trim())}catch{fail("Enter one absolute http:// or https:// URL.")}
    if(!["http:","https:"].includes(u.protocol))fail("Only HTTP and HTTPS URLs can be inspected.");
    return ["URL syntax is valid (reachability and safety not checked).","Protocol: "+u.protocol,"Hostname: "+u.hostname,"Port: "+(u.port||"default"),"Path segments: "+u.pathname.split("/").filter(Boolean).length,"Query parameter count: "+[...u.searchParams].length,"Fragment: "+(u.hash?"present":"not present"),"Embedded credentials: "+(u.username||u.password?"present (not displayed)":"none")].join("\n");
  }
  function compare(s){
    const lines=cleanLines(s),sep=lines.indexOf("---");
    if(sep<0)fail("Separate the old and new text with a line containing exactly ---.");
    const a=lines.slice(0,sep),b=lines.slice(sep+1),changes=[];
    let count=0;
    for(let i=0;i<Math.max(a.length,b.length);i++)if(a[i]!==b[i]){
      count++;if(changes.length<80)changes.push("Line "+(i+1)+"\n- "+(a[i]===undefined?"(absent)":a[i])+"\n+ "+(b[i]===undefined?"(absent)":b[i]));
    }
    return "Old lines: "+a.length+"; new lines: "+b.length+"; differing positions: "+count+"\n"+(changes.join("\n")||"No changes.")+(count>80?"\nShowing first 80 differing positions.":"");
  }
  function filter(catalog,q="",category=""){
    const terms=q.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    return catalog.entries.filter(row=>(!category||row.category===category)&&terms.every(t=>[row.name,row.description,row.url,row.category,row.language].join(" ").toLocaleLowerCase().includes(t)));
  }
  let catalogPromise=null;
  function loadCatalog(){
    if(catalogPromise)return catalogPromise;
    catalogPromise=fetch("/static/skill-catalog.json",{credentials:"omit",cache:"force-cache",redirect:"error",signal:typeof AbortSignal.timeout==="function"?AbortSignal.timeout(20000):undefined})
      .then(r=>{if(!r.ok)fail("Reference catalog unavailable.");return r.json()})
      .then(data=>{
        if(data?.commit!=="26603b01221b566c85eb2afeba9c3479567775aa"||data.entries?.length!==2806||data.categories?.length!==12)fail("Reference catalog failed validation.");
        return data;
      }).catch(error=>{catalogPromise=null;throw error});
    return catalogPromise;
  }
  let cookbookPromise=null;
  const cookbookCommit="8ec11bf2d4377382ce3b6e9ccb51209c19a794cb";
  function verifyCookbook(data){
    if(data?.commit!==cookbookCommit||data.license!=="MIT"||data.entries?.length!==68||!data.entries.every(row=>typeof row.name==="string"&&typeof row.path==="string"&&row.url==="https://github.com/openai/openai-cookbook/blob/"+cookbookCommit+"/"+row.path&&Array.isArray(row.tags)))fail("Cookbook catalog failed validation.");
    return data;
  }
  function loadCookbook(){
    if(cookbookPromise)return cookbookPromise;
    cookbookPromise=fetch("/static/cookbook-catalog.json",{credentials:"omit",cache:"force-cache",redirect:"error",signal:typeof AbortSignal.timeout==="function"?AbortSignal.timeout(20000):undefined}).then(r=>{if(!r.ok)fail("Cookbook reference catalog unavailable.");return r.json();}).then(verifyCookbook).catch(e=>{cookbookPromise=null;throw e});
    return cookbookPromise;
  }
  async function run(command,{temporary=false,catalog=null,cookbook=null}={}){
    const {id,body}=typeof command==="string"?(parse(command)||{}):command;
    if(!byId.has(id))fail("Choose an available local skill: "+definitions.map(x=>x.id).join(", ")+".");
    if(id==="mask"&&!temporary)fail("Pattern PII masking requires Temporary Chat. Your text is not sent to an AI model.");
    if(typeof body!=="string"||Array.from(body).length>MAX)fail("Skill input limit: 20,000 characters. Split the input into smaller parts.");
    if(!body.trim()&&!["discover","cookbook"].includes(id))fail("Enter content after the skill name.");
    if(["discover","cookbook"].includes(id)&&Array.from(body).length>160)fail("Reference search accepts up to 160 characters.");
    let result;
    switch(id){
      case "discover":{
        const db=catalog||await loadCatalog(),rows=filter(db,body);
        result=rows.length+" references found in the pinned catalog of 2,806. Showing up to 12. These are reference listings, not installed or verified runnable tools.\n\n"+rows.slice(0,12).map(r=>r.name+" · "+r.category+"\n"+r.url+"\n"+r.description).join("\n\n");
        if(!rows.length)result+="\nTry broader keywords or open Plugins → Skills for category filters.";
        break;
      }
      case "cookbook":{
        const db=cookbook?verifyCookbook(cookbook):await loadCookbook();
        const terms=body.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
        const rows=db.entries.filter(r=>terms.every(t=>[r.name,r.description,r.path,r.category,...r.tags].join(" ").toLocaleLowerCase().includes(t)));
        result=rows.length+" recipes found in the official registered catalog of 68. Showing up to 12. References only; no SDK, provider or example has been executed.\n\n"+rows.slice(0,12).map(r=>r.name+" · "+r.tags.join(", ")+"\n"+r.url+(r.description?"\n"+r.description:"")).join("\n\n");
        if(!rows.length)result+="\nTry a broader category or keyword.";
        break;
      }
      case "text-metrics":result="Characters (Unicode code points): "+Array.from(body).length+"\nWord segments: "+words(body)+"\nLines: "+cleanLines(body).length;break;
      case "dedup":{const l=cleanLines(body),out=[...new Set(l)];result="Removed "+(l.length-out.length)+" duplicate lines.\n\n"+out.join("\n");break}
      case "json":{let data;try{data=JSON.parse(body)}catch{fail("Invalid JSON syntax. Check quotation marks, commas and brackets.")}try{result="Valid JSON.\n\n"+JSON.stringify(data,null,2)}catch{fail("JSON nesting exceeds the formatting limit.")}break}
      case "markdown-check":{const x=markdown(body);result=x.headings.length+" headings found. "+x.issues.length+" structural warnings.\n"+(x.issues.join("\n")||"No fence or hierarchy issues found. This is a limited structure check.");break}
      case "markdown-outline":{const x=markdown(body);result=x.headings.map(h=>"  ".repeat(h.depth-1)+h.text+" (line "+h.line+")").join("\n")||"No ATX headings outside code fences.";break}
      case "stats":result=numeric(body);break;
      case "mask":result=mask(body);break;
      case "csv":{const rows=csvRows(body),header=rows[0],irregular=rows.slice(1).filter(r=>r.length!==header.length).length;result="Columns: "+header.length+"\nData rows: "+(rows.length-1)+"\nRows with a different column count: "+irregular+"\nHeaders:\n"+header.map((h,i)=>(i+1)+". "+h).join("\n");break}
      case "checklist":result=cleanLines(body).map(x=>x.trim()).filter(Boolean).map(x=>"☐ "+x.replace(/^[-*+]\s+|^\[[ xX]\]\s*/,"")).join("\n");break;
      case "study":result=study(body);break;
      case "url":result=inspectUrl(body);break;
      case "compare":result=compare(body);break;
      default:fail("Skill unavailable.");
    }
    if(result.length>OUTPUT)fail("Skill output exceeds the 26,000-character safety limit. Split the input.");
    return "Local skill · "+byId.get(id).name+"\nNo AI provider called.\n\n"+result;
  }
  const api=Object.freeze({definitions,parse,run,loadCatalog,loadCookbook,filter});
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.AiraLocalSkills=api;
})(typeof globalThis!=="undefined"?globalThis:this);
