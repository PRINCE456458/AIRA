// Relevance selection for this open conversation only. No network calls or persistent storage.
(() => {
  "use strict";
  const reset = /^(?:new topic|switch topics|forget that|unrelated|naya topic|alag sawaal|ab dusra|leave it)\b/i;
  const follow = /^(?:(?:abb?|haan|ok|please)\s+)*(?:continue|cont[iun]+e|conitue|next|same|isko|aage|karo|aur|go on)\b/i;
  const constraint = /\b(?:instead|actually|correction|must|only|never|deadline|budget|final|decided|keep|use|sirf|bas|nahi|rakhna|mat karna)\b/i;
  const sensitive = /(?:\b(?:api[_ -]?key|password|bearer|secret|otp|access[_ -]?token)\b|sk-[a-z0-9_-]{12,})/i;
  const ignore = new Set("the what how this tell from that please with and your you for hai hain karo kya kaise mera mujhe mere about which does was".split(" "));
  const terms = s => new Set((s.toLowerCase().match(/[\p{L}\p{M}\d_-]{3,}/gu)||[]).filter(x=>!ignore.has(x)));

  globalThis.airaOlderContext = (messages,question) => {
    if(!Array.isArray(messages) || typeof question!=="string" || messages.length<=24 || reset.test(question.trim()))return "";
    const recent=messages.slice(-24).filter(m=>typeof m?.content==="string");
    if(recent.some(m=>m.role==="user" && reset.test(m.content.trim())))return "";
    const past=messages.slice(-184,-24).filter(m=>typeof m?.content==="string");
    const boundary=past.findLastIndex(m=>m.role==="user" && reset.test(m.content.trim()));
    const previous=recent.slice(0,-1).findLast(m=>m.role==="user" && !follow.test(m.content.trim()));
    const continuing=follow.test(question.trim());
    const query=terms(question+" "+(continuing ? previous?.content || "" : ""));
    const choices=[];
    past.forEach((m,index)=>{
      if(index<boundary || !["assistant","user"].includes(m.role) || typeof m.content!=="string")return;
      const raw=m.content.trim();
      if(!raw || raw.startsWith("(photo)") || sensitive.test(raw))return;
      const content=raw.replace(/\s+/g," ").slice(0,4000);
      const words=terms(content);
      const matches=[...query].filter(x=>words.has(x));
      const decision=m.role==="user" && constraint.test(content);
      if(!matches.length && !(continuing && (decision || index>=past.length-3)))return;
      const pos=matches.length?content.toLowerCase().indexOf(matches[0]):0;
      const start=Math.max(0,pos-90);
      const score=matches.length*4 + (decision?2:0) + (m.role==="user"?1:0) + index/past.length;
      choices.push({index,score,line:(m.role==="user"?"User: ":"AIRA: ")+content.slice(start,start+300)});
    });
    return choices.sort((a,b)=>b.score-a.score).slice(0,6)
      .sort((a,b)=>a.index-b.index).map(x=>x.line).join("\n");
  };
})();
