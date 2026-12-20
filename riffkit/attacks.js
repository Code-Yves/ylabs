// Emit timestamps in the audio clock, without retaining audio in practice.
export class AttackDetector{
  constructor(rate){
    this.candidate=null;this.threshold=0
    this.quiet=0;this.gap=Math.round(.0015*rate)
    this.rate=rate;this.size=Math.round(.002*rate)
    this.window=new Float32Array(this.size)
    this.energy=this.count=this.last=this.floor=this.wait=this.previous=0
  }
  scan(samples,frame){
    let pick=null
    for(let i=0;i<samples.length;i++){
      const x=samples[i],edge=x-.96*this.last
      this.last=x
      const power=edge*edge+.0015*x*x
      // A muted run can have less than 42 ms between attacks. Allow
      // an earlier retrigger only after an actual gap in the waveform.
      this.quiet=power<Math.max(1e-9,this.floor*this.floor*.001)?this.quiet+1:0
      if(this.quiet===this.gap){
        this.floor*=.3
        if(this.wait>0)this.wait-=8
      }
      this.window[this.count]=power
      this.energy+=power
      if(++this.count<this.size)continue
      const level=Math.sqrt(this.energy/this.size)
      this.count=this.energy=0
      // A mute can have a sharp edge followed by silence. Require a
      // second energetic frame, preserving the initial timestamp.
      if(this.candidate!==null&&level>this.threshold){
        pick=this.candidate
        this.wait=24
      }
      this.candidate=null
      if(--this.wait<=0&&level>.00068&&level>2.3*this.floor+.00015&&level>1.2*this.previous){
        // Refine the block boundary to the first sustained rise. A short
        // integral rejects isolated noisy samples before the pick.
        const threshold=Math.max(.00034,level*.24,this.floor*1.6)**2
        const width=Math.max(2,Math.round(.00010*this.rate))
        let sum=0,offset=0
        for(let k=0;k<this.size;k++){
          sum+=this.window[k]-(k>=width?this.window[k-width]:0)
          if(k>=width-1&&sum>threshold*width){offset=k+1-width;break}
        }
        this.candidate=(frame+i+1-this.size+offset)/this.rate
        this.threshold=Math.max(.00028,.90*this.floor)
      }
      this.previous=level
      this.floor+=(level-this.floor)*(level>this.floor?.19:level<.11*this.floor?.22:.10)
    }
    return pick
  }
}
