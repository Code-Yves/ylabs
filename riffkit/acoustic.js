import {Filter} from './filters.js'

export const acousticDefaults={body:62,clarity:57}
const knob=v=>Math.min(100,Math.max(0,v))*.01

// A lightly damped sound hole and three modes of a wooden top. The
// resonators run in parallel so chords don't cascade through four peaks.
// Keep the direct string path immediate for software monitoring.
export class Acoustic {
  constructor(rate,options){
    this.cut=new Filter(rate,'hp',56,.73)
    this.hole=new Filter(rate,'band',103,4.3)
    this.plate=new Filter(rate,'band',189,5.7)
    this.back=new Filter(rate,'band',265,6.4)
    this.bridge=new Filter(rate,'band',412,5.2)
    this.box=new Filter(rate,'peak',346,.94,-2.7)
    this.pickup=new Filter(rate,'peak',855,.75,-3.9)
    this.detail=new Filter(rate,'band',4250,.56)
    this.string=new Filter(rate,'hp',1550)
    this.limit=new Filter(rate,'lp',4150)
    this.shimmer=new Filter(rate,'hp',3920)
    this.air=new Filter(rate,'lp',9450,.66)
    const coef=t=>1-Math.exp(-1/(rate*t))
    this.slew=coef(.012);this.rise=coef(.006);this.fall=coef(.133)
    this.power=0
    this.set(options)
    this.body=this.bodyGoal;this.clarity=this.clarityGoal
  }
  set({body=acousticDefaults.body,clarity=acousticDefaults.clarity}={}){
    this.bodyGoal=knob(body);this.clarityGoal=knob(clarity)
  }
  tick(input,compression){
    this.body+=this.slew*(this.bodyGoal-this.body)
    this.clarity+=this.slew*(this.clarityGoal-this.clarity)
    const clean=this.cut.tick(input)
    const wood=.67*this.hole.tick(clean)+.52*this.plate.tick(clean)
      +.36*this.back.tick(clean)+.29*this.bridge.tick(clean)
    const dry=this.pickup.tick(this.box.tick(clean))
    // Restore some upper harmonics missing on magnetic pickups. Excite
    // only the upper strings' partials and filter the difference tones.
    const pick=this.limit.tick(this.string.tick(clean))
    const high=this.shimmer.tick(pick*pick/(.072+Math.abs(pick)))
    const bright=this.detail.tick(dry)
    const tone=dry+this.body*wood+(.08+1.68*this.clarity)*bright
      +this.clarity*1.42*this.air.tick(high)
    // Let the pick through before gently levelling strums. Compression at
    // zero disables this detector's contribution without changing the EQ.
    const p=tone*tone
    this.power+=(p-this.power)*(p>this.power?this.rise:this.fall)
    const gain=1.52/Math.sqrt(1+compression*15*this.power)
    const y=tone*gain
    return Math.abs(y)<.55?y:Math.sign(y)*(.55+.245*Math.tanh((Math.abs(y)-.55)/.245))
  }
}
