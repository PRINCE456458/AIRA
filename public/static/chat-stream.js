// Versioned AIRA stream events. Never infer completion from answer text.
(() => {
  "use strict";
  const terminal=new Set(["completed","length_limited","partial","failed","incomplete","cancelled","refused"]);
  class ChatEvents {
    constructor(onDelta){this.onDelta=onDelta;this.buffer="";this.done=null;}
    push(chunk){
      this.buffer+=chunk;
      if(this.buffer.length>2_100_000)throw Error("Chat stream frame exceeded the safe limit.");
      for(;;){
        const end=this.buffer.indexOf("\n\n");if(end<0)break;
        const frame=this.buffer.slice(0,end);this.buffer=this.buffer.slice(end+2);
        if(!frame||frame.startsWith(":"))continue;
        const lines=frame.split("\n"),kind=lines.find(l=>l.startsWith("event: "))?.slice(7);
        const data=lines.filter(l=>l.startsWith("data: ")).map(l=>l.slice(6)).join("\n");
        if(this.done)throw Error("Chat stream contained data after its terminal event.");
        const payload=JSON.parse(data);
        if(kind==="delta"&&typeof payload.text==="string")this.onDelta(payload.text);
        else if(kind==="done"&&terminal.has(payload.status))this.done=payload;
        else throw Error("AIRA returned an invalid chat stream event.");
      }
    }
    finish(){
      if(this.buffer.trim()||!this.done)throw Error("The response ended without a completion event.");
      return this.done;
    }
  }
  window.AiraChatEvents=ChatEvents;
})();
