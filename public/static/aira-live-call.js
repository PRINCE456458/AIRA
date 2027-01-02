(() => {
  "use strict";
  const HOST="wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
  const MAX_MESSAGE=1050000, MAX_PACKET=200000;
  const encode=buffer=>{
    const bytes=new Uint8Array(buffer);let raw="";
    for(let i=0;i<bytes.length;i++)raw+=String.fromCharCode(bytes[i]);
    return btoa(raw);
  };
  function decode(b64){
    if(typeof b64!=="string"||b64.length>MAX_PACKET||!b64||!/^[-+A-Za-z0-9/]+=*$/.test(b64))throw Error("Invalid audio packet.");
    const s=atob(b64);if(s.length%2!==0)throw Error("Invalid PCM packet.");
    const bytes=new Uint8Array(s.length);for(let i=0;i<s.length;i++)bytes[i]=s.charCodeAt(i);
    const view=new DataView(bytes.buffer),out=new Float32Array(bytes.length/2);
    for(let i=0;i<out.length;i++)out[i]=view.getInt16(i*2,true)/32768;
    return out
  }
  function readMessage(raw){
    if(raw instanceof ArrayBuffer){if(raw.byteLength>MAX_MESSAGE)throw Error("Live response too large.");raw=new TextDecoder().decode(raw)}
    if(typeof raw!=="string"||raw.length>MAX_MESSAGE)throw Error("Invalid live response.");
    const obj=JSON.parse(raw);
    if(!obj||typeof obj!=="object"||Array.isArray(obj))throw Error("Invalid live response.");
    return obj
  }
  class Session{
    constructor(opts){
      this.opts=opts;this.open=true;this.ready=false;this.muted=false;this.speaker=true;this.closing=false;
      this.sources=new Set();this.toolIds=new Set();this.cancelledTools=new Set();this.next=0;this.discard=false;this.generating=false;
      this.abort=new AbortController();this.messageChain=Promise.resolve();this.lastActivity=0;
    }
    valid(){return this.open&&this.opts.current()}
    status(text,state){if(this.valid())this.opts.status?.(text,state)}
    emit(key,...args){if(this.valid())this.opts[key]?.(...args)}
    send(payload){if(!this.valid()||!this.ready||this.socket?.readyState!==1)return false;
      if(this.socket.bufferedAmount>262144){this.stop("Network too slow. Call ended to protect the audio stream.");return false}
      try{this.socket.send(JSON.stringify(payload));return true}catch{this.stop("Live connection ended.");return false}
    }
    async start(){
      try{
        if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.AudioContext||!window.AudioWorkletNode||!window.WebSocket)
          throw Error("Native live calling needs HTTPS and a compatible browser.");
        this.context=new AudioContext();
        await this.context.resume();
        if(!this.valid())return this.stop();
        this.status("Waiting for microphone permission…","connecting");
        const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1},video:false});
        if(!this.valid()){stream.getTracks().forEach(t=>t.stop());return this.stop()}
        this.stream=stream;
        if(!this.context.audioWorklet)throw Error("This browser cannot stream microphone audio.");
        await this.context.audioWorklet.addModule("/static/aira-live-worklet.js?v=1");
        if(!this.valid())return this.stop();
        this.input=this.context.createMediaStreamSource(stream);
        this.worklet=new AudioWorkletNode(this.context,"aira-live-capture",{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});
        this.silent=this.context.createGain();this.silent.gain.value=0;
        this.input.connect(this.worklet);this.worklet.connect(this.silent);this.silent.connect(this.context.destination);
        this.worklet.port.onmessage=e=>{
          if(!this.ready||this.muted||!this.valid())return;
          if(!(e.data instanceof ArrayBuffer)||e.data.byteLength!==640)return;
          const pcm=new Int16Array(e.data);let sum=0;for(let i=0;i<pcm.length;i++){const x=pcm[i]/32768;sum+=x*x}
          if(!this.sources.size)this.emit("meter",Math.sqrt(sum/pcm.length));
          this.send({realtimeInput:{audio:{mimeType:"audio/pcm;rate=16000",data:encode(e.data)}}});
        };
        this.status("Connecting to native live voice…","connecting");
        const r=await fetch("/api/dot/live/token",{method:"POST",credentials:"same-origin",cache:"no-store",signal:this.abort.signal,
          headers:{"Content-Type":"application/json","X-Aira-Owner":String(this.opts.owner)},body:JSON.stringify({consent:true,voice:this.opts.voice,language:this.opts.language})});
        const response=await r.json().catch(()=>null);
        if(!this.valid())return this.stop();
        if(!r.ok)throw Error(response?.error||"Live session unavailable.");
        if(response?.endpoint!==HOST||typeof response.token!=="string"||!/^auth_tokens\/[A-Za-z0-9._~+/=-]{8,2048}$/.test(response.token)
          ||response.setup?.model!=="models/gemini-live-1"||!Array.isArray(response.setup.generationConfig?.responseModalities)
          ||!response.setup.generationConfig.responseModalities.includes("AUDIO")||!Number.isInteger(response.maxSeconds)||response.maxSeconds<1||response.maxSeconds>300)
          throw Error("Invalid live session configuration.");
        const url=HOST+"?access_token="+encodeURIComponent(response.token);
        this.socket=new WebSocket(url);this.socket.binaryType="arraybuffer";
        const setup=response.setup;
        // No credentials are logged, persisted or passed to tools.
        response.token="";
        this.socket.onopen=()=>{
          if(!this.valid())return this.stop();
          try{this.socket.send(JSON.stringify({setup}))}catch{this.stop("Live setup failed.")}
        };
        this.socket.onmessage=e=>{
          // Serialize Blob decoding and event processing without asking the provider for a retry.
          this.messageChain=this.messageChain.then(async()=>{
            if(!this.valid())return;
            const raw=e.data instanceof Blob?await e.data.arrayBuffer():e.data;
            if(this.valid())this.receive(readMessage(raw))
          }).catch(()=>this.stop("The live voice stream was not valid. Call ended."));
        };
        this.socket.onerror=()=>this.stop("Could not connect to live voice. No fallback provider was started.");
        this.socket.onclose=()=>this.stop("Live voice disconnected. Start a new call if you want to continue.");
        this.setupDeadline=setTimeout(()=>{if(!this.ready)this.stop("Live voice timed out before connecting.")},15000);
        this.durationDeadline=setTimeout(()=>this.stop("Live call reached its five-minute safety limit."),response.maxSeconds*1000);
        for(const t of stream.getTracks())t.onended=()=>this.stop("Microphone stopped.");
      }catch(e){
        if(!this.open)return;
        const message=String(e?.message||"Live call could not start.");
        this.stop(e?.name==="NotAllowedError"?"Microphone permission was denied. No call started.":(/auth_tokens\/|access_token=|api[_ -]?key=/i.test(message)?"Live call could not start.":message.slice(0,240)));
      }
    }
    receive(obj){
      if(!this.valid())return;
      if(obj.setupComplete!==undefined){
        if(this.ready)return;
        clearTimeout(this.setupDeadline);this.ready=true;
        this.status("Connected · listening","listening");this.emit("connected");
        this.send({realtimeInput:{text:"The user has just connected this audio call. Greet them briefly and listen for their request."}});
        return
      }
      if(!this.ready)return;
      if(obj.goAway){this.stop("The voice provider is ending this session. Start a new call when ready.");return}
      if(obj.toolCallCancellation?.ids instanceof Array){
        for(const id of obj.toolCallCancellation.ids.slice(0,32))if(typeof id==="string"&&id.length<=160&&this.cancelledTools.size<128)this.cancelledTools.add(id);
        this.emit("cancelTools",obj.toolCallCancellation.ids);
      }
      if(obj.voiceActivity?.type==="ACTIVITY_START"){
        this.lastActivity=Date.now();
        // Server-detected speech while audio plays is a real interruption signal, not a timer.
        if(this.sources.size||this.generating){this.clearAudio();this.discard=true}
        this.status("Listening…","listening");
      }
      if(obj.toolCall?.functionCalls instanceof Array)void this.tools(obj.toolCall.functionCalls);
      const sc=obj.serverContent;if(!sc||typeof sc!=="object")return;
      if(sc.interrupted===true){
        this.clearAudio();this.discard=true;this.emit("interrupted");this.status("Interrupted · listening","listening");
      }
      if(sc.inputTranscription?.text)this.emit("userTranscript",String(sc.inputTranscription.text).slice(0,1500));
      if(!this.discard&&(sc.modelTurn?.parts||sc.outputTranscription?.text))this.generating=true;
      if(sc.outputTranscription?.text&&!this.discard)this.emit("assistantTranscript",String(sc.outputTranscription.text).slice(0,2000));
      const parts=sc.modelTurn?.parts;
      if(Array.isArray(parts)&&!this.discard&&this.speaker){
        for(const x of parts.slice(0,64)){
          const a=x?.inlineData;
          if(!a)continue;
          const mime=String(a.mimeType||"audio/pcm;rate=24000");
          const match=/^audio\/pcm(?:;rate=(16000|24000|48000))?$/i.exec(mime);
          if(!match){this.stop("Unexpected live audio format.");return}
          this.play(decode(a.data),Number(match[1]||24000));
        }
      }
      if(sc.turnComplete===true){
        this.discard=false;this.generating=false;this.emit("turnComplete");
        if(!this.sources.size)this.status("Listening…","listening");
      }else if(sc.waitingForInput===true&&!this.sources.size){
        // A listening indication is not a definitive turn boundary. Keep an
        // interrupted response suppressed until its turn-complete event.
        if(!this.discard)this.status("Listening…","listening");
      }
    }
    async tools(calls){
      // Tool events never invoke existing execute endpoints. Only a reviewable proposal may be saved.
      const responses=[];
      for(const call of calls.slice(0,8)){
        if(!this.valid())return;
        const id=call?.id,name=call?.name;
        if(typeof id!=="string"||id.length>160||!id||typeof name!=="string"||name.length>100)continue;
        if(this.toolIds.has(id)||this.cancelledTools.has(id))continue;
        if(this.toolIds.size>=100){this.stop("Call tool limit reached.");return}
        this.toolIds.add(id);
        let result={status:"unavailable",message:"Only draft_aira_workflow is allowed; no external action ran."};
        if(name==="draft_aira_workflow"){
          try{
            this.status("Preparing a reviewable workflow…","working");
            const args=call.args;
            if(!args||typeof args!=="object"||typeof args.goal!=="string"||!Array.isArray(args.steps)||args.steps.length>8)throw Error();
            result=await this.opts.draft(args,id,()=>this.valid()&&!this.cancelledTools.has(id));
          }catch{result={status:"not_verified",message:"The workflow was not prepared. No external action ran."}}
        }
        if(this.valid()&&!this.cancelledTools.has(id))responses.push({id,name,response:{result}});
      }
      if(responses.length&&this.valid())this.send({toolResponse:{functionResponses:responses}});
    }
    play(samples,rate){
      if(!this.valid()||!this.speaker||!samples.length)return;
      const ctx=this.context;
      let sum=0;for(let i=0;i<samples.length;i+=4)sum+=samples[i]*samples[i];this.emit("meter",Math.sqrt(sum/Math.ceil(samples.length/4)));
      const start=Math.max(ctx.currentTime+.035,this.next);
      if(start-ctx.currentTime>30||this.sources.size>=512){this.stop("Live audio backlog exceeded its safety limit.");return}
      const buffer=ctx.createBuffer(1,samples.length,rate);buffer.copyToChannel(samples,0);
      const source=ctx.createBufferSource();source.buffer=buffer;source.connect(ctx.destination);
      this.sources.add(source);this.next=start+buffer.duration;
      source.onended=()=>{this.sources.delete(source);try{source.disconnect()}catch{}
        if(!this.sources.size&&this.valid())this.status("Listening…","listening")};
      source.start(start);this.status("AIRA is speaking…","speaking");
    }
    clearAudio(){
      if(this.context)this.next=this.context.currentTime;
      for(const source of this.sources){try{source.onended=null;source.stop();source.disconnect()}catch{}}
      this.sources.clear();
    }
    mute(value){
      this.muted=!!value;this.stream?.getAudioTracks().forEach(t=>t.enabled=!this.muted);
      if(this.muted){this.send({realtimeInput:{audioStreamEnd:true}});this.status("Microphone muted","muted")}
      else this.status("Listening…","listening");
    }
    setSpeaker(value){this.speaker=!!value;if(!value)this.clearAudio()}
    interrupt(){this.clearAudio();this.discard=true;this.send({realtimeInput:{text:"Stop your current reply and wait for my next instruction."}});this.status("Interrupted · listening","listening")}
    text(text){return typeof text==="string"&&text.trim()&&text.length<=2000&&this.send({realtimeInput:{text:text.trim()}})}
    verifiedNotice(text){
      // The application owns the actual outcome; never return fake tool success.
      return this.text("AIRA application status notice: "+String(text).slice(0,1600)+". Tell the caller this briefly; do not claim any unverified result.")
    }
    stop(reason="Call ended."){
      if(this.closing)return;this.closing=true;this.open=false;this.ready=false;
      clearTimeout(this.setupDeadline);clearTimeout(this.durationDeadline);this.abort.abort();
      this.clearAudio();
      if(this.worklet){this.worklet.port.onmessage=null;try{this.worklet.disconnect()}catch{}}
      try{this.input?.disconnect();this.silent?.disconnect()}catch{}
      this.stream?.getTracks().forEach(t=>{t.onended=null;t.stop()});
      if(this.socket){this.socket.onopen=this.socket.onmessage=this.socket.onerror=this.socket.onclose=null;try{this.socket.close(1000,"Call ended")}catch{}}
      if(this.context&&this.context.state!=="closed")this.context.close().catch(()=>{});
      this.opts.ended?.(reason)
    }
  }
  const exports={Session,decode,encode,readMessage,HOST};
  if(typeof module!=="undefined"&&module.exports)module.exports=exports;
  if(typeof window!=="undefined")window.AiraLiveVoice=exports;
})();
