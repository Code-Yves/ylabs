// Follow a *falling* envelope, not just a quiet signal. This stage has no
// lookahead, delay line or feedback. Zero input always gives zero output.
const coefficient=(seconds,rate)=>1-Math.exp(-1/(seconds*rate))
export class StringSustain {
  constructor(rate,clean){
    this.fast=coefficient(.010,rate)
    this.rise=coefficient(.023,rate)
    this.slow=coefficient(1.35,rate)
    this.lift=coefficient(.135,rate)
    this.reset=coefficient(.0035,rate)
    this.close=coefficient(.023,rate)
    this.hold=coefficient(.085,rate)
    this.attack=coefficient(.00065,rate)
    this.duration=1/(.115*rate)
    this.driven=!clean
    this.gain=clean?1.05:1.43
    this.edge=0;this.level=0;this.peak=0;this.extra=0;this.age=0
  }
  tick(x){
    const a=Math.abs(x)
    this.edge+=(a-this.edge)*(a>this.edge?this.attack:this.hold)
    this.level+=this.fast*(a-this.level)
    const env=this.level
    // Re-arm as soon as a fresh pick rises out of a held note. The
    // threshold is relative so a loud chord cannot inflate the next one.
    if(this.edge>env*3.3+.0018&&a>env*2.2){
      this.age=0
      this.peak=env
    }else if(env>.0011)this.age=Math.min(1,this.age+this.duration)
    else this.age=0
    this.peak+=(env-this.peak)*(env>this.peak?this.rise:env<.0011?this.close:this.slow)
    const decay=Math.max(0,this.peak-1.12*env)
    const taper=Math.min(1,Math.max(0,(env-.00085)*380))
    const target=this.age*this.age*taper*decay/(decay+1.45*env+.00001)
    this.extra+=(target-this.extra)*(target>this.extra?this.lift:this.reset)
    // Protect new transients even in the few samples before the detector
    // releases. Don't raise a gate's floor or push a clipped input hotter.
    return x*(1+this.gain*this.extra*Math.max(0,1-2.25*a))
  }
}
