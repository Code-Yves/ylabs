import {AttackDetector} from './attacks.js?v=22'
import {LiveAmp} from './amp.js?v=28'
// The output path can be monitored through the amp. Capture only reads the
// dry input, even while changing monitor volume or the active amp.
class InputTap extends AudioWorkletProcessor {
  constructor(){
    super()
    this.detect=[new AttackDetector(sampleRate),new AttackDetector(sampleRate)]
    this.monitor=new LiveAmp(sampleRate)
    this.record=false; this.quit=false; this.channel=0
    this.frame=new Float32Array(2048); this.used=0
    this.peaks=[0,0]
    this.port.onmessage=({data})=>{
      if(data.type==='monitor'){this.monitor.change(data);return}
      if(data.type==='begin'){
        this.pass=data.pass;this.record=true;this.from=data.startFrame||0;this.before=0;this.used=0;this.channel=data.channel;this.peaks=[0,0]
      }
      if(data.type==='end'){
        if(this.used&&this.record)this.send(this.used)
        this.record=false;this.quit=true;this.port.postMessage({done:true})
      }
    }
  }
  send(n){
    const samples=this.record?this.frame.slice(0,n):null
    this.port.postMessage({samples,pass:this.pass,peaks:this.peaks,channels:this.channels},samples?[samples.buffer]:[])
    this.peaks=[0,0];this.used=0
  }
  process([input],[output]){
    if(this.quit)return false
    if(!input?.[0])return true
    // The monitor returns this quantum immediately. Report channel count
    // on the very first input, independently of the larger storage packets.
    this.monitor.process(input,output[0],output[1])
    if(!this.channels&&!this.record)this.port.postMessage({channels:input.length,peaks:this.peaks})
    for(let channel=0;channel<Math.min(2,input.length);channel++){
      const attack=this.detect[channel].scan(input[channel],currentFrame)
      if(attack!==null)this.port.postMessage({attack,channel})
    }
    this.channels=input.length
    for(let i=0;i<input[0].length;i++){
      this.peaks[0]=Math.max(this.peaks[0],Math.abs(input[0][i]))
      if(input[1])this.peaks[1]=Math.max(this.peaks[1],Math.abs(input[1][i]))
      if(this.record&&currentFrame+i<this.from){
        // Meter rehearsal, never include its samples in the recording.
        if(++this.before===this.frame.length){
          this.port.postMessage({pass:this.pass,peaks:this.peaks,channels:this.channels})
          this.before=0;this.peaks=[0,0]
        }
        continue
      }
      if(this.record)this.frame[this.used]=input[this.channel]?.[i]||0
      if(++this.used===this.frame.length)this.send(this.used)
    }
    return true
  }
}
registerProcessor('input-tap',InputTap)
