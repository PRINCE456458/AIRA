// Narrow, local routing for private day-to-day actions. Every write needs an editable form.
(function(root) {
  "use strict";
  const pad=n=>String(n).padStart(2,"0");
  const day=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join("-");
  const clock=d=>pad(d.getHours())+":"+pad(d.getMinutes());
  function shift(date,delta) {
    const d=new Date(date+"T12:00:00");
    d.setDate(d.getDate()+delta);
    return day(d);
  }
  function range(period,today) {
    if(period==="month")return [today.slice(0,8)+"01",today];
    if(period==="week")return [shift(today,-((new Date(today+"T12:00").getDay()+6)%7)),today];
    if(period==="yesterday")return [shift(today,-1),shift(today,-1)];
    return [today,today];
  }
  const types = {
    Food:/\b(food|chai|coffee|khana|lunch|dinner|breakfast|pizza|canteen|snacks?|grocery|groceries)\b/i,
    Travel:/\b(petrol|fuel|metro|bus|train|cab|taxi|auto|uber|ola|travel)\b/i,
    Study:/\b(study|college|tuition|fees?|books?|course|notebook|stationery|school)\b/i,
    Bills:/\b(bills?|rent|electricity|recharge|wifi|internet)\b/i,
    Shopping:/\b(shopping|clothes|shoes|shirt)\b/i,
    Health:/\b(medicine|doctor|hospital|health|pharmacy)\b/i,
    Fun:/\b(game|movie|cinema|entertainment)\b/i,Other:/^$/
  };
  const cleanup=s=>s.replace(/\s+/g," ").replace(/^[\s,.:?!-]+|[.,:!?\s-]+$/g,"").trim();
  const dates=/\b(aaj|ajj|today|kal|tomorrow|yesterday|parso|day after tomorrow|\d{4}-\d{2}-\d{2})\b/i;
  function parse(value,now=new Date()) {
    if(typeof value!=="string" || value.length>350 || /[\n\r<>]/.test(value))return null;
    const today=day(now);
    let s=cleanup(value).replace(/^(?:hey |ok )?aira[ ,]+/i,"").replace(/^(?:please |plz |pls )/i,"");
    if(/^\/(?:day|today|myday)$|^(?:my day|show my day|today's agenda|my schedule|aaj ka din|aaj ka plan|mera din|pending tasks)$/i.test(s))
      return {kind:"day",date:today};
    if(/^(?:(?:show|check|list|what(?:'s| is| are)) )?(?:me )?(?:my )?(?:schedule|tasks|agenda|calendar|reminders|plans?|meetings|events)(?: for)?(?: today| tomorrow)?$|^(?:what (?:do i have|is on my calendar|have i got)|what's on my schedule)(?: for)? (today|tomorrow)$|^(?:mera |mere |meri )?(aaj|ajj|kal)(?: ka| ke| ki)?(?: mere| mera| meri| mujhe)? (?:kya (?:kya )?(?:karna(?: hai| hain| h)?|hai|hain|h|pending hai|plan hai)|(?:tasks?|kaam|schedule|reminders?|plan|meetings?|calendar|agenda)(?: kya hai| dikhao| batao| dikha do)?)$|^(?:mere )?(?:pending )?(?:tasks?|reminders?|kaam) (?:batao|dikhao)$/i.test(s))
      return {kind:"day",date:/\b(kal|tomorrow)\b/i.test(s)?shift(today,1):today};
    if(!s || /^(?:how (?:do|can|to)|can you explain|explain|write|draft|build|code|translate|what is a|why|kaise|teach|example)\b/i.test(s)
      || /\b(?:mat karo|mat karna|nahi|don't|do not|cancel|delete|remove|instead|example|python code|javascript|kaise|kyun)\b/i.test(s))return null;
    const expenseWord=/\b(expenses?|kharch[aey]?|kharche|spending|spent|spend)\b/i;
    const ledgerWords=new Set("please how much did have i what are is the my me on this today today's yesterday week weekly month monthly so far total expense expenses spent spend spending show summary list check aaj ajj kal iss hafte mahine mahina ka ke mera mere maine mene kitna kitne kharch kharcha kharche kiya hua hue hai hain h batao dikhao report".split(" "));
    if(expenseWord.test(s) && s.toLowerCase().split(" ").every(word=>ledgerWords.has(word))){
      const period=/\b(month|monthly|mahine|mahina)\b/i.test(s)?"month":/\b(week|weekly|hafte)\b/i.test(s)?"week":/\b(kal|yesterday)\b/i.test(s)?"yesterday":/\b(aaj|ajj|today|today's)\b/i.test(s)?"today":"month";
      return {kind:"ledger",period};
    }
    if (/\b(?:send|transfer|pay|payment karo|bhejo|UPI)\b/i.test(s) && !/\b(remind|reminder|yaad)\b/i.test(s))return null;
    let kind;
    const reminder=/\b(?:remind me|set (?:a )?reminder|add (?:a )?reminder|reminder (?:lagao|laga do|set kar(?:o|do| do)|banao|daal do)|(?:ki |ka |ke liye )?yaad (?:dila(?:na|o| dena| do)|karana))\b/i;
    const event=/\b(?:calendar (?:me|mein|mai|pe) (?:add kar(?:o|do| do)|daal do|daalo|likh do|save karo|jodo)|(?:schedule|add|create|book) (?:an? )?(?:calendar )?(?:meeting|event|appointment)|add to (?:my )?calendar)\b/i;
    const task=/\b(?:add (?:to )?(?:my )?(?:a )?(?:task list|tasks?|to-do list|todo)|(?:make|create) (?:a )?task|(?:task|to.?do)(?: list)?(?: mein| me)? (?:add kar(?:o|do| do)|banao|likh do|daal do|jodo))\b/i;
    const spend=/\b(?:i spent|spent|log (?:an? )?expense|add (?:an? )?expense|record (?:an? )?expense|kharch[aey]? (?:hua|huye|hue|kiya|kiye|likh do|jodo|add karo|note karo|note karlo|add kar do)|expense add karo)\b/i;
    const manual=/^\/(reminder|task|event|expense)(?:\s|$)/i.exec(s);
    if(manual){kind=manual[1].toLowerCase();s=s.slice(manual[0].length)}
    else {
      const match=[["reminder",reminder],["event",event],["task",task],["expense",spend]].find(([,r])=>r.test(s));
      if(!match || (match[0]==="expense" && (!/\d/.test(s)||/\b(?:time|minutes?|hours?|days?|years?|weeks?|months?)\b/i.test(s))))return null;
      kind=match[0];
      const keep=kind==="event"?s.match(match[1])[0].match(/\b(meeting|appointment)$/i)?.[1]:"";
      s=s.replace(match[1],keep?keep+" ":" ");
    }
    const out={kind,title:"",date:"",time:""};
    const dm=dates.exec(s);
    if(dm){
      const token=dm[1].toLowerCase();
      if(/^\d/.test(token))out.date=day(new Date(token+"T12:00"))===token?token:"";
      else if(/^(parso|day after tomorrow)$/.test(token))out.date=shift(today,2);
      else if(token==="kal")out.date=shift(today,kind==="expense"?-1:1);
      else out.date=shift(today,token==="tomorrow"?1:token==="yesterday"?-1:0);
      s=s.replace(dates," ");
    }
    if(kind==="expense"){
      const amount=/((?:₹|rs\.?|inr)\s*)?(\d[\d,]*(?:\.\d+)?)(?:\s*(?:rs\.?|rupees?|inr|rupaye|rupay|rupe|rupye))?/ig;
      const all=[...s.matchAll(amount)];
      if(!dm)out.date=today;
      if(all.length===1 && !/[$€£]|\b(?:dollars?|euros?|usd|gbp|eur)\b|-\s*\d|\d\s*(?:k|lakh|thousand)\b/i.test(s)
          && /^(?:\d+|\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(all[0][2])){
        out.amount=Number(all[0][2].replaceAll(",",""));
        s=s.replace(all[0][0]," ");
      }
      out.category=Object.keys(types).find(k=>types[k].test(s))||"Other";
      s=s.replace(/\b(?:maine|mene|pe|par|mein|me|on|for|ka|ke|ki|liye|hai|the|for|ko)\b/ig," ");
    }else{
      const rel=/\b(?:in\s+)?(\d{1,4})\s*(minutes?|mins?|ghante|ghanta|hours?|hrs?)(?:\s+(?:ke )?baad)?\b/i.exec(s);
      const at=/(?:\b(?:at|ko)\s+)?\b(?:(subah|savere|shaam|sham|raat|dopahar|dupehar|morning|evening|night|afternoon)\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje|bje|bajey)\b|\b(?:at\s+)?(\d{1,2}):(\d{2})\b/i;
      if(!dm && rel && (/^in /i.test(rel[0])||/baad$/i.test(rel[0])) && +rel[1]>0){
        const then=new Date(Math.ceil((now.getTime()+Number(rel[1])*60000*(/^(?:m)/i.test(rel[2])?1:60))/60000)*60000);
        out.date=day(then);out.time=clock(then);s=s.replace(rel[0]," ");
      }else{
        const m=at.exec(s);
        if(m){
          const ampm=(m[4]||"").toLowerCase(),period=(m[1]||"").toLowerCase();
          let h=Number(m[2]||m[5]), min=Number(m[3]||m[6]||0);
          const pm=ampm==="pm"||/^(shaam|sham|raat|dopahar|dupehar|evening|night|afternoon)$/.test(period);
          const am=ampm==="am"||/^(subah|savere|morning)$/.test(period);
          if(h<24&&min<60&&(!(am||pm)||h>0&&h<=12)&&!(am&&pm)){
            if(am||pm)h=h%12+(pm?12:0);
            if(am||pm||m[5]||h>12)out.time=pad(h)+":"+pad(min);
          }
          if(out.time)s=s.replace(m[0]," ");
          else if(kind==="reminder"||kind==="event"){
            out.unclearTime=m[0].trim();
            s=s.replace(m[0]," ");
          }
          if(!dm&&out.time&&!/\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|next|every|daily|roz)\b/i.test(s))
            out.date=out.time>clock(now)?today:shift(today,1);
        }
      }
      s=s.replace(/^\s*(?:(?:to|for|mujhe|mera|mere|ko|on|ki|ka|at)\b[\s,:-]*)+/i,"").replace(/\s+(?:ko|ke liye|ki|ka|hai|on|at|to|for)\s*$/i,"");
    }
    if(/\b(?:every|daily|weekly|monthly|roz|har din|recurring)\b/i.test(s) && kind!=="expense")return null;
    if(/\b(?:next|last|agle|agla|pichle|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(s)||/\b\d{1,2}[/-]\d{1,2}\b/.test(s))out.date="";
    out.title=cleanup(s);
    return out;
  }
  function calendarFile(id,title,start,end,alert){
    const stamp=d=>d.toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
    const clean=String(title).replace(/\\/g,"\\\\").replace(/\r\n|\r|\n/g,"\\n").replace(/[,;]/g,"\\$&");
    const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//AIRA//My Day//EN","BEGIN:VEVENT",
      "UID:"+String(id).replace(/[^a-z0-9-]/gi,"")+"@aira.local","DTSTAMP:"+stamp(new Date()),
      "DTSTART:"+stamp(start),"DTEND:"+stamp(end),"SUMMARY:"+clean];
    if(alert)lines.push("BEGIN:VALARM","TRIGGER:PT0S","ACTION:DISPLAY","DESCRIPTION:"+clean,"END:VALARM");
    lines.push("END:VEVENT","END:VCALENDAR","");
    const enc=new TextEncoder();
    return lines.map(line=>{let s="",n=0;for(const c of line){const size=enc.encode(c).length;
      if(n+size>75){s+="\r\n ";n=1}s+=c;n+=size}return s}).join("\r\n");
  }
  const api={parse,day,clock,range,shift,calendarFile,categories:Object.keys(types)};
  if(typeof module!=="undefined" && module.exports)module.exports=api;
  else root.AiraDayIntent=api;
})(globalThis);
