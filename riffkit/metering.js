// Display the unprocessed input. The peak marker holds the pick transient
// long enough to read. Use elapsed time so a busy UI cannot skew decay.
export class InputMeter{
  reset(){
    this.last=this.peak=this.hold=this.hot=this.other=this.value=0
  }
  constructor(){this.reset()}
  read(sample,other=0,now=performance.now()){
    const dt=Math.max(0,now-this.last)
    this.last=now
    this.value=Math.max(sample,this.value*Math.exp(-dt/185))
    if(now>this.hold)this.peak*=Math.exp(-Math.min(dt,now-this.hold)/350)
    if(sample>=this.peak){this.peak=sample;this.hold=now+850}
    if(sample>=.985)this.hot=now+1650
    if(other>.025&&this.value<.003)this.other=now+850
    if(this.value>.006)this.other=0
    return {peak:this.peak,value:this.value,hot:this.hot>now,other:this.other>now}
  }
}
export const fraction=v=>Math.max(0,Math.min(1,1+Math.log10(Math.max(.000001,v))/3))

// Rendered AudioBuffers are immutable once installed. Keep one width per
// buffer so resizing or replacing one stem doesn't pin an old mix in memory.
const waves=new WeakMap()
export function peaksFor(buffer,width){
  const cached=waves.get(buffer)
  if(cached?.width===width)return cached.peaks
  const count=Math.ceil(width/3),peaks=new Float32Array(count)
  for(let c=0;c<buffer.numberOfChannels;c++){
    const a=buffer.getChannelData(c)
    const stride=Math.max(1,Math.floor(a.length/width/360))
    for(let i=0;i<count;i++){
      let v=peaks[i]
      const end=Math.min(a.length,Math.ceil(a.length*(i+1)*3/width))
      for(let j=Math.floor(a.length*i*3/width);j<end;j+=stride)v=Math.max(v,Math.abs(a[j]))
      peaks[i]=v
    }
  }
  waves.set(buffer,{width,peaks})
  return peaks
}
