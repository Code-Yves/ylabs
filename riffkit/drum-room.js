import {Filter} from './filters.js'

// A short, damped stereo room. Feed snare, toms and the mounted bell into it.
// Separate delay lengths diffuse the reflections without smearing hats or feet.
class Reflection {
  constructor(rate,ms,decay=490){
    this.buf=new Float32Array(Math.round(ms*.001*rate)|1)
    this.gain=.5*10**(-3*ms/decay)
    this.filter=1-Math.exp(-2*Math.PI*5450/rate)
    this.at=0;this.value=0
  }
  next(x){
    const z=this.buf[this.at]
    this.buf[this.at]=x
    if(++this.at===this.buf.length)this.at=0
    return this.value+=this.filter*(z-this.value)
  }
}

// Reflected sound and the parallel close mic have separate mix levels.
// Retain a dry attack on fast kits and leave bass drums out of this bus.
const rooms={
  metal:[.104,.167],arena:[.198,.163],thrash:[.042,.109],
  industrial:[.066,.155],doom:[.176,.134]
}
// The knob reflects the selected kit's actual factory room level until
// adjusted. Off removes the added space, keeping the recorded room mics.
export const roomDefault=tone=>tone==='guide'?0:Math.round((rooms[tone]||rooms.metal)[0]*250)
export function drumRoom(left,right,send,rate,tone,studio,amount){
  const [preset,close]=tone==='guide'?[0,0]:rooms[tone]||rooms.metal
  const detent=roomDefault(tone),knob=amount==null?detent:Math.max(0,Math.min(100,amount))
  // Pass exactly through the kit preset while keeping every 0.1% step
  // in order, even if the factory value was rounded for the display.
  const space=knob<=detent&&detent?preset*knob/detent:preset+(.4-preset)*(knob-detent)/(100-detent)
  const reflection=space*(1+.45*Number(studio)),parallel=close*(1+.36*Number(studio))
  const decay=350+3.6*knob
  const a=new Reflection(rate,17.39,decay),b=new Reflection(rate,22.67,decay)
  const c=new Reflection(rate,29.11,decay),d=new Reflection(rate,34.81,decay)
  // Short overhead reflections followed by a denser, darker late field.
  // Keep the dry centre intact and the early room arrivals in polarity.
  const wallL=new Reflection(rate,8.37),wallR=new Reflection(rate,11.29)
  const cloud1=new Reflection(rate,3.73),cloud2=new Reflection(rate,6.23)
  const tail=Math.round(rate*(decay*.001+.15))
  const hp=new Filter(rate,'hp',155),snap=new Filter(rate,'hp',97)
  const rise=1-Math.exp(-1/(rate*.008)),fall=1-Math.exp(-1/(rate*.09))
  let level=0,through=0
  for(let i=0;i<send.length;i++){
    const s=send[i]
    if(s!==0)through=i+tail
    if(i>=through)continue
    const strike=snap.tick(s),abs=Math.abs(strike)
    level+=(abs-level)*(abs>level?rise:fall)
    const body=strike*(level>.11?(.11/level)**.76:1)
    const add=parallel*body
    left[i]+=add;right[i]+=add
    if(!reflection)continue
    const early=hp.tick(.39*s+.61*body)
    const el=wallL.next(early),er=wallR.next(early)
    const first=cloud1.value-.55*early
    cloud1.next(early+.55*first)
    const x=cloud2.value-.57*first
    cloud2.next(first+.57*x)
    const u=a.value+b.value,v=a.value-b.value,w=c.value+d.value,z=c.value-d.value
    const l=a.next(x+a.gain*(u+w)),r=b.next(-x+b.gain*(v+z))
    const l2=c.next(x+c.gain*(u-w)),r2=d.next(x+d.gain*(v-z))
    left[i]+=reflection*(.61*el-.19*er+.78*l-.48*l2+.39*r2)
    right[i]+=reflection*(.61*er-.19*el-.78*r+.48*r2+.39*l2)
  }
}

// Voicing the centre mic separately keeps the recorded stereo overheads
// in place. Bring out the beater, ease the papery mids and leave room for
// bass guitar. The hard arena samples already have a strong top end.
export class ShellEQ {
  constructor(rate,kick,tom,tone,soft){
    const arena=tone==='arena',thrash=tone==='thrash',doom=tone==='doom'
    if(kick){
      this.body=new Filter(rate,'peak',arena?49:63,.82,arena||doom?-1.35:-.45)
      this.box=new Filter(rate,'peak',265,1.15,-2.7)
      this.attack=new Filter(rate,'peak',3340,1.04,(arena?1.3:doom?2.3:3.35)+(soft?.8:0))
    }else{
      this.body=new Filter(rate,'peak',tom?138:arena?171:206,.89,tom?.45:thrash?.5:1.45)
      this.box=new Filter(rate,'peak',tom?435:587,1.42,tom?-2:-2.6)
      this.attack=new Filter(rate,'peak',tom?3620:2570,1.12,tom?3.5:arena?.5:2.1)
    }
  }
  tick(x){return this.attack.tick(this.box.tick(this.body.tick(x)))}
}
