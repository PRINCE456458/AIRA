// Opt-in sequenced SSE recovery. Never resubmits a model request.
(() => {
  "use strict";
  const terminal = new Set(["completed","length_limited","partial","failed","incomplete","cancelled","refused"]);
  const runPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const unavailable = "This response is no longer recoverable. Keep the partial answer and choose Retry or Continue explicitly.";
  class ChatV3Events {
    constructor(onDelta, runId, onMeta=()=>{}) {
      if(typeof runId!=="string"||!runPattern.test(runId)) throw Error("Invalid chat run ID.");
      this.onDelta=onDelta;this.onMeta=onMeta;this.runId=runId;
      this.buffer="";this.lastSeq=0;this.done=null;this.recoveryAttempted=false;
    }
    push(chunk) {
      this.buffer+=chunk;
      if(this.buffer.length>2_100_000) throw Error("Chat stream frame exceeded the safe limit.");
      for(;;){
        const end=this.buffer.indexOf("\n\n");if(end<0)break;
        const frame=this.buffer.slice(0,end);this.buffer=this.buffer.slice(end+2);
        if(!frame||frame.startsWith(":"))continue;
        const lines=frame.split("\n");
        const ids=lines.filter(l=>l.startsWith("id: ")).map(l=>l.slice(4));
        const kinds=lines.filter(l=>l.startsWith("event: ")).map(l=>l.slice(7));
        const data=lines.filter(l=>l.startsWith("data: ")).map(l=>l.slice(6));
        if(ids.length!==1||kinds.length!==1||data.length!==1)throw Error("Invalid chat stream frame.");
        const p=JSON.parse(data[0]),seq=Number(ids[0]),kind=kinds[0];
        if(!p||p.run_id!==this.runId||!Number.isSafeInteger(seq)||seq<1||p.seq!==seq)
          throw Error("AIRA returned an invalid chat run sequence.");
        // At-least-once replay may include the final acknowledged frame. Never
        // append text twice, even if the repeated frame arrives after done.
        if(seq<=this.lastSeq)continue;
        if(this.done)throw Error("Chat stream contained data after its terminal event.");
        if(seq!==this.lastSeq+1)throw Error("Chat stream has a missing event.");
        if(kind==="delta"&&typeof p.text==="string")this.onDelta(p.text);
        else if(kind==="done"&&terminal.has(p.status))this.done=p;
        else if(["meta","context","status"].includes(kind))this.onMeta(kind,p);
        else throw Error("AIRA returned an invalid chat stream event.");
        // Advance only after the delta has been accepted by the consumer.
        this.lastSeq=seq;
      }
    }
    finish(){
      if(this.buffer.trim()||!this.done)throw Error("The response ended without a completion event.");
      return this.done;
    }
    resetTransport(){this.buffer="";}
    async consume(response,{signal}={}){
      if(!response.ok||!response.body||!response.headers.get("content-type")?.includes("text/event-stream"))
        throw Error("AIRA did not return a sequenced chat stream.");
      const reader=response.body.getReader(),decoder=new TextDecoder();
      const cancel=()=>reader.cancel().catch(()=>{});
      signal?.addEventListener("abort",cancel,{once:true});
      try {
        for(;;){
          if(signal?.aborted)throw new DOMException("Generation stopped.","AbortError");
          const {done,value}=await reader.read();
          if(done)break;
          this.push(decoder.decode(value,{stream:true}));
        }
        if(signal?.aborted)throw new DOMException("Generation stopped.","AbortError");
        this.push(decoder.decode());
        return this.finish();
      } finally {
        signal?.removeEventListener("abort",cancel);
        await cancel();
        reader.releaseLock();
      }
    }
    async recover(owner,{signal,fetchImpl=window.fetch}={}){
      if(this.done)return this.finish();
      // Only one bounded reconnect attempt; on 410/gap/session failure the UI
      // must preserve visible text, never POST /api/chat as a fallback.
      if(this.recoveryAttempted||!owner||signal?.aborted)throw Error(unavailable);
      this.recoveryAttempted=true;
      this.resetTransport();
      const response=await fetchImpl("/api/chat-v3/runs/"+encodeURIComponent(this.runId)+"/events?after="+this.lastSeq,{
        method:"GET",credentials:"same-origin",cache:"no-store",headers:{"Accept":"text/event-stream","X-Aira-Owner":String(owner)},signal
      });
      if(!response.ok)throw Error(unavailable);
      return this.consume(response,{signal});
    }
  }
  async function stop(runId,owner,fetchImpl=window.fetch){
    if(!runPattern.test(runId||"")||!owner)throw Error("No authenticated chat run to stop.");
    const response=await fetchImpl("/api/chat-v3/runs/"+encodeURIComponent(runId)+"/stop",{
      method:"POST",credentials:"same-origin",cache:"no-store",headers:{"X-Aira-Owner":String(owner)}
    });
    if(!response.ok)throw Error("Server-side stop could not be confirmed; generation may still be winding down on another worker.");
    return response.json();
  }
  window.AiraChatV3Events=ChatV3Events;
  window.AiraChatV3Runs={stop};
})();
