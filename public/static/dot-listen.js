// One microphone turn. Only upload after the caller selects cloud recognition.
(() => {
  const AudioCtx=window.AudioContext||window.webkitAudioContext;
  const mime=["audio/webm","audio/ogg","audio/mp4"].find(t=>window.MediaRecorder?.isTypeSupported?.(t));
  if(!AudioCtx||!mime||!navigator.mediaDevices?.getUserMedia)return;

  window.dotCapture=async function({signal,status}){
    let context,stream,recorder,interval;
    function release(){
      clearInterval(interval);
      if(recorder?.state==="recording")recorder.stop();
      stream?.getTracks().forEach(t=>t.stop());
      if(context&&context.state!=="closed")context.close().catch(()=>{});
    }
    const cancel=release;
    signal.addEventListener("abort",cancel,{once:true});
    try{
      status("Connecting microphone…");
      context=new AudioCtx();
      await context.resume();
      signal.throwIfAborted();
      stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      signal.throwIfAborted();
      const meter=context.createAnalyser();
      meter.fftSize=2048;
      context.createMediaStreamSource(stream).connect(meter);
      const samples=new Float32Array(meter.fftSize),chunks=[];
      recorder=new MediaRecorder(stream,{mimeType:mime,audioBitsPerSecond:48000});
      const started=performance.now();
      let lastVoice=0,voiced=0;
      status("Listening…");
      await new Promise((resolve,reject)=>{
        recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
        recorder.onstop=resolve;
        recorder.onerror=()=>reject(Error("Microphone recording failed."));
        recorder.start();
        interval=setInterval(()=>{
          meter.getFloatTimeDomainData(samples);
          let sum=0;
          for(const sample of samples)sum+=sample*sample;
          const now=performance.now();
          if(Math.sqrt(sum/samples.length)>.015){
            lastVoice=now;
            if(++voiced===4)status("Hearing you…");
          }
          if((voiced>=4&&now-lastVoice>1050)||now-started>25000){
            clearInterval(interval);
            if(recorder.state==="recording")recorder.stop();
          }
        },60);
      });
      release();
      signal.throwIfAborted();
      if(voiced<4||!chunks.length)return "";
      status("Transcribing…");
      const form=new FormData();
      form.append("audio",new Blob(chunks,{type:mime}),"turn."+mime.split("/")[1]);
      const response=await fetch("/api/dot/listen",{method:"POST",body:form,signal});
      const data=await response.json();
      if(response.status===422)return "";
      if(!response.ok)throw Error(data.error||"Transcription unavailable.");
      return data.text?.trim()||"";
    }finally{
      signal.removeEventListener("abort",cancel);
      cancel();
    }
  };
})();
