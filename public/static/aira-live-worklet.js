/* Mono PCM16 streaming capture. Average over the resampling interval and emit 20 ms packets. */
class AiraLiveCapture extends AudioWorkletProcessor{
  constructor(){super();this.phase=0;this.sum=0;this.count=0;this.packet=new Int16Array(320);this.offset=0}
  process(inputs,outputs){
    const channel=inputs[0]?.[0];
    for(const output of outputs)for(const plane of output)plane.fill(0);
    if(!channel)return true;
    for(const sample of channel){
      this.sum+=sample;this.count++;this.phase+=16000;
      if(this.phase>=sampleRate){
        this.phase-=sampleRate;
        const x=Math.max(-1,Math.min(1,this.sum/Math.max(1,this.count)));
        this.packet[this.offset++]=Math.round(x*(x<0?32768:32767));
        this.sum=0;this.count=0;
        if(this.offset===320){
          // Encode explicit little endian instead of assuming the device's byte order.
          const bytes=new ArrayBuffer(640),view=new DataView(bytes);
          for(let i=0;i<320;i++)view.setInt16(i*2,this.packet[i],true);
          this.port.postMessage(bytes,[bytes]);this.offset=0
        }
      }
    }
    return true
  }
}
registerProcessor("aira-live-capture",AiraLiveCapture);
