import {StringSustain} from './sustain.js?v=54'
import {Acoustic} from './acoustic.js?v=12'
import {dynamics} from './compression.js'
import {Filter} from './filters.js'
import {Profile} from './neural.js'
import {herbert,slo,prometheus} from './profiles.js'
import {Compressor,Reverb} from './effects.js?v=25'
import {Speaker} from './speaker.js'
// The same sample processor runs in the input worklet and the mix renderer.
// These original voicings are musical references, not artist equipment models.
const allTones=[
  {id:'studio',title:'Studio metal',ref:'Diezel Herbert',hint:'Boosted amp · Dual 4×12 cabinet mics'},
  {id:'chug',title:'Mega Metal',ref:'Spider V 60 · 30B',hint:'Tight palm mutes, sharp attack'},
  {id:'industrial',title:'Rammstein',ref:'Rammstein',hint:'Industrial rhythm, thick low mids'},
  {id:'razor',title:'Razor Edge',ref:'Tight high gain',hint:'Fast palm mutes · Cutting upper mids'},
  {id:'heavy',title:'Modern metal',ref:'Killswitch Engage',hint:'Clear chords, sustained high gain'},
  {id:'thrash',title:'Bay Area thrash',ref:'Metallica',hint:'Scooped mids, sharp pick attack',cut:132,boost:4.9,drive:6.4,sat:4,asym:.082,sag:.105,gate:.0032,bass:6.7,mids:-8.6,freq:720,bite:4.5,pres:1.8,top:5100,depth:.105,out:.435},
  {id:'crunch',title:'British crunch',ref:'Iron Maiden',hint:'Open chords and singing mids',cut:79,boost:2.3,drive:3.1,sat:2.1,asym:.185,sag:.45,gate:.00145,bass:2.2,mids:3,freq:870,bite:2.1,pres:-1.4,top:4520,depth:.15,out:.414},
  {id:'groove',title:'Texas groove',ref:'Pantera',hint:'Hard attack, deep low end',cut:95,boost:5,drive:8.3,sat:3.9,asym:.025,sag:.046,gate:.0044,bass:5.7,mids:-7.8,freq:467,bite:6,pres:3.5,top:5750,depth:.061,out:.37},
  {id:'doom',title:'Doom fuzz',ref:'Black Sabbath',hint:'Thick low mids, fuzzy sustain',cut:47,boost:1.4,drive:9,sat:2.6,asym:.29,sag:.57,gate:.0016,bass:3.9,mids:4.7,freq:385,bite:.5,pres:-2.4,top:3540,depth:.195,out:.324},
  {id:'death',title:'Swedish death',ref:'Entombed',hint:'Grinding, chainsaw-like mids',cut:71,boost:8.3,drive:11.6,sat:4.7,asym:.09,sag:.22,gate:.0039,bass:5.8,mids:8,freq:1030,bite:1.8,pres:2.2,top:4280,depth:.096,out:.28},
  {id:'lead',title:'Singing lead',ref:'Van Halen',hint:'Smooth sustain and a short echo',cut:91,boost:4.8,drive:5.3,sat:3.15,asym:.16,sag:.38,gate:.00115,bass:2.7,mids:3.2,freq:820,bite:2.15,pres:-1.7,top:4180,depth:.21,out:.32},
  {id:'acoustic',title:'Acoustic',ref:'Steel-string simulation',hint:'Warm body and clear pick attack'},
  {id:'combo',title:'Blues combo',ref:'Edge of breakup'},
  {id:'clean',title:'Clean electric',ref:'Clean electric',hint:'Distortion off · Open-back clean'},
  {id:'dry',title:'Original',ref:'Clean input',hint:'Unprocessed guitar'}
]
// Retain the original playback settings for earlier local projects.
export const defaultAmp='chug'
export const tones=[defaultAmp,'studio','industrial','razor'].map(id=>allTones.find(p=>p.id===id))
export const toneById=id=>allTones.find(v=>v.id===id)||allTones.find(v=>v.id==='dry')

// Bounded smooth tube transfer with a soft knee. Bias in the first stage
// produces even as well as odd harmonics. The second stage is symmetrical.
function valve(x){
  if(x>3)return 1
  if(x< -3)return -1
  const s=x*x
  return x*(27+s)/(27+9*s)
}
const coef=(t,rate)=>1-Math.exp(-1/(t*rate))
// A direct amp capture, pedal, closed-back speaker pair and low resonance.
// Drive is upstream of the learned amp. Depth is parallel low-band power
// downstream, so it doesn't blur chord changes at the distortion stage.
const rigs={
  // A bass-cut, upper-mid overdrive into a high-gain head. Keep the
  // depth circuit after the speaker so low strings stay distinct.
  razor:{model:slo,cut:.84,boost:6.9,level:2.6,cab:.06,hz:124,mid:392,gain:2.12,bright:2.8},
  studio:{model:herbert,cut:.65,boost:5.6,level:2.2,cab:.22,hz:102,mid:496,gain:2.50,bright:3.3},
  chug:{model:prometheus,cut:.74,boost:6.3,level:2.10,cab:.12,hz:116,mid:537,gain:2.36,bright:2.1},
  industrial:{model:slo,cut:.58,boost:4.25,level:1.86,cab:.68,hz:112,mid:443,gain:1.88,bright:2.4}
}
export const hasDrive=id=>Object.hasOwn(rigs,id)||id==='heavy'
export const cleanChannel=id=>id==='combo'||id==='acoustic'||id==='dry'||id==='clean'
const widthFor=mode=>(mode==='combo'||mode==='clean')?.55:mode==='acoustic'?.62:hasDrive(mode)?1:0
export const driveDefaults={drive:82,depth:78}
function knobs(options){
  const limit=v=>Math.max(0,Math.min(100,v))/100
  return [limit(options?.drive??driveDefaults.drive),limit(options?.depth??driveDefaults.depth)]
}
// Dynamic cuts after the cabinet. Keep the thump on the initial attack,
// and control sustained low-mid buildup without thinning quieter notes.
class Resonance {
  constructor(rate,hz,q,floor,max,attack,release){
    this.band=new Filter(rate,'band',hz,q)
    this.up=coef(attack,rate);this.down=coef(release,rate)
    this.floor=floor;this.max=max;this.env=0
  }
  tick(x,amount){
    const y=this.band.tick(x),p=y*y
    this.env+=(p-this.env)*(p>this.env?this.up:this.down)
    const excess=Math.max(0,this.env-this.floor)
    return x-amount*y*this.max*excess/(excess+this.floor)
  }
}
// Polyphase 2x pedal. A symmetric 15-tap half-band filter reconstructs
// the odd phases before clipping, then rejects out-of-band harmonics
// before decimation. The direct phase is delayed by 7 host samples in
// total. Only the pedal runs at 2x, keeping the neural head at its rate.
function half(x,i){
  return .3082352885*(x[(i+4)&7]+x[(i+5)&7])-.0762385454*(x[(i+3)&7]+x[(i+6)&7])
    +.0232515731*(x[(i+2)&7]+x[(i+7)&7])-.0052483162*(x[(i+1)&7]+x[i])
}
export class Pedal {
  constructor(){
    this.i=0;this.input=new Float32Array(8);this.odd=new Float32Array(8)
  }
  tick(v){
    const i=this.i,x=this.input,y=this.odd
    x[i]=v
    y[i]=valve(3.12*half(x,i))
    this.i=(i+1)&7
    return .58*(.5*valve(1.56*x[this.i])+half(y,i))
  }
}
class Studio {
  constructor(rate,id,options){
    const r=this.r=rigs[id]
    const tight=id==='razor'
    this.hp=new Filter(rate,'hp',tight?64:41,.72)
    this.boost=new Filter(rate,'peak',tight?1290:id==='industrial'?810:985,.66,r.boost)
    this.inputLp=new Filter(rate,'lp',7250,.7)
    this.pedal=new Pedal()
    this.net=new Profile(rate,r.model)
    this.dc=new Filter(rate,'hp',64,.72)
    this.low=new Filter(rate,'peak',r.hz,1.12,2.95)
    this.mud=new Filter(rate,'peak',316,1.28,tight?-2.6:-1.45)
    this.mid=new Filter(rate,'peak',r.mid,.88,tight?-1.65:-1.12)
    this.attack=new Filter(rate,'peak',tight?1840:1590,.93,tight?3.05:1.25)
    this.edge=new Filter(rate,'peak',3030,1.23,r.bright)
    this.smooth=new Filter(rate,'peak',4210,3.19,-2.78)
    this.cab=new Speaker(rate,options?.alternate?1-r.cab:r.cab)
    this.thump=new Filter(rate,'lp',167,.79)
    this.bottom=new Filter(rate,'hp',57,.66)
    this.air=new Filter(rate,'lp',8280,.66)
    // Tame stationary cabinet whistle, independently of the pick band.
    this.fizz=new Resonance(rate,tight?5230:4860,2.35,.00017,.49,.006,.072)
    // A muted low string builds pressure just behind the pick. The
    // input's low-band energy controls how much of that resonance reaches
    // the cab, leaving the first impact and quieter open strings alone.
    this.pressure=0;this.inflate=coef(.021,rate);this.deflate=coef(.054,rate)
    this.brace=tight?.33:id==='industrial'?.185:id==='chug'?.29:.24
    this.weightBand=new Filter(rate,'peak',id==='industrial'?192:216,1.28,id==='industrial'?.97:tight?.21:.62)
    this.detail=new Filter(rate,'band',tight?2260:id==='industrial'?1510:1850,1.05)
    this.articulation=tight?.16:id==='industrial'?.092:id==='chug'?.14:.116
    this.sheen=new Filter(rate,'peak',tight?6460:id==='industrial'?5680:5940,1.19,tight?-1.4:-2.16)
    this.bodyControl=new Resonance(rate,166,1.48,.005,.42,.009,.065)
    this.edgeControl=new Resonance(rate,3240,1.84,.0038,.31,.003,.048)
    // Keep the cabinet's low mids while rounding the narrow upper-mid
    // ridge that otherwise builds up when the guitars are stacked.
    this.throat=new Filter(rate,'peak',id==='industrial'?1060:1180,1.82,tight?-.58:-1.13)
    this.k=1-Math.exp(-2*Math.PI*440/rate)
    this.up=coef(.00025,rate);this.down=coef(.014,rate)
    this.follow=coef(.0027,rate);this.release=coef(.112,rate)
    this.pick=0;this.pickAttack=coef(.00085,rate);this.pickRelease=coef(.043,rate)
    this.hold=Math.floor((tight?.017:id==='industrial'?.022:.034)*rate)
    this.decay=1-coef(.019,rate);this.slew=coef(.008,rate)
    this.env=0;this.gate=0;this.follower=0;this.lowIn=0;this.open=0;this.held=false
    this.set(options)
    this.drive=this.target;this.depth=this.weight
  }
  set(options){
    const [d,b]=knobs(options)
    this.target=.13*10**(1.72*d)
    this.weight=b*(this.r===rigs.razor?.79:1.06)
  }
  tick(input,amount){
    const x=this.hp.tick(input),a=Math.abs(x),r=this.r
    this.drive+=(this.target-this.drive)*this.slew
    this.depth+=(this.weight-this.depth)*this.slew
    this.env=Math.max(a,this.env*this.decay)
    // Separate opening and closing thresholds keep the tail of a bend
    // alive without letting idle pickup noise repeatedly open the gate.
    if(a>(this.held?.00194:.00365)){this.open=this.hold;this.held=true}
    else if(this.open>0)this.open--
    else this.held=false
    const fade=Math.min(1,Math.max(0,(this.env-.00097)/.0016))
    const gate=this.held?1:fade*fade*(3-2*fade)
    this.gate+=(gate-this.gate)*(gate>this.gate?this.up:this.down)
    this.follower+=(a-this.follower)*(a>this.follower?this.follow:this.release)
    this.lowIn+=this.k*(x-this.lowIn)
    const lowPower=this.lowIn*this.lowIn
    this.pressure+=(lowPower-this.pressure)*(lowPower>this.pressure?this.inflate:this.deflate)
    const loaded=amount*this.pressure/(this.pressure+.0135)
    const pre=this.inputLp.tick(this.boost.tick(x-(r.cut+.095*loaded)*this.lowIn))
    // Soft-limit the overdrive pedal at twice the host rate before the
    // neural head. Keep input backoff for hot bridge pickups.
    // Match the drive at a typical pick level even with levelling off.
    // At zero the divisor is constant and has no envelope dependence.
    const follow=amount*this.follower+(1-amount)*.16
    const v=pre*this.drive*r.level/(1+4.1*follow)
    const hot=this.net.tick(this.pedal.tick(v))
    const punch=this.mud.tick(this.low.tick(this.dc.tick(hot)))
    const head=this.smooth.tick(this.edge.tick(this.attack.tick(this.mid.tick(punch))))
    const box=this.air.tick(this.cab.tick(head*this.gate))
    const sub=this.bottom.tick(this.thump.tick(box))
    // The clipped head loses most soft/loud contrast, even with both
    // compressors bypassed. Track the dry pick before clipping, then
    // restore its shape under the centre detent without delaying the amp.
    this.pick+=(a-this.pick)*(a>this.pick?this.pickAttack:this.pickRelease)
    const free=1-amount,ceiling=.72+.31*free
    const bloom=this.depth*sub*(1-this.brace*loaded)
    const full=ceiling*valve(this.weightBand.tick(box+bloom)*r.gain/ceiling)
    const tone=this.edgeControl.tick(this.bodyControl.tick(this.throat.tick(full),amount),amount)
    const natural=.23+.96*this.pick/(this.pick+.063)
    // Shape the pick from the dry onset. No look-ahead, wet/dry
    // latency or added treble between strokes.
    const attack=Math.max(0,this.env-this.pick*1.32)/(this.env+.051)
    const front=tone+this.articulation*attack*this.detail.tick(tone)
    return this.sheen.tick(this.fizz.tick(front,amount))*(1+free*(natural-1))
  }
}

// Short, diffuse stereo mic/room field. Equal and opposite side energy
// maintains the exact direct signal when listening on a mono device.
export class Room {
  constructor(rate){
    this.ring=new Float32Array(Math.ceil(rate*.035))
    this.i=0;this.bass=0;this.air=0;this.lp=1-Math.exp(-2*Math.PI*3700/rate)
    this.hp=1-Math.exp(-2*Math.PI*290/rate)
    this.times=Int32Array.from([.0041,.0073,.0117,.0151,.0197,.0257,.0331],x=>Math.round(rate*x))
  }
  tick(x){
    const b=this.ring,n=b.length,i=this.i,d=this.times
    this.bass+=this.hp*(x-this.bass)
    this.air+=this.lp*(x-this.bass-this.air)
    b[i]=this.air
    this.i=i+1===n?0:i+1
    return .195*b[(i+n-d[0])%n]-.19*b[(i+n-d[1])%n]+.153*b[(i+n-d[2])%n]
      -.146*b[(i+n-d[3])%n]-.117*b[(i+n-d[4])%n]+.104*b[(i+n-d[5])%n]+.072*b[(i+n-d[6])%n]
  }
}
export function spread(mono,rate,mode,monitorMatch=false){
  const width=widthFor(mode)
  if(!width)return [mono]
  const room=new Room(rate),right=new Float32Array(mono.length)
  for(let i=0;i<mono.length;i++){
    const x=mono[i],v=width*room.tick(x)
    const side=monitorMatch?v:Math.sign(v)*Math.min(Math.abs(v),Math.max(0,.935-Math.abs(x)))
    mono[i]=x+side
    right[i]=x-side
  }
  return [mono,right]
}

const voicings={
  heavy:{tight:.57,boost:5.3,drive:6.05,clip:3.12,power:2.8,bias:.22,sag:.28,
    bass:3.8,body:146,scoop:-5.45,mid:725,pick:3.3,pres:2.1,fizz:-3.3,blend:.29,gate:.0018,out:.35}
}
class HighGain{
  constructor(rate,id,options){
    const p=this.p=voicings[id],industrial=false
    this.set(options)
    this.hp=new Filter(rate,'hp',47,.72)
    this.pre=new Filter(rate,'peak',industrial?875:1120,.66,p.boost)
    this.lp=new Filter(rate,'lp',6950,.66)
    this.gUp=coef(.00024,rate);this.gDown=coef(.009,rate)
    this.hold=Math.round(rate*(industrial?.023:id==='chug'?.029:.059))
    this.rel=1-coef(.011,rate);this.input=0;this.trim=0
    this.open=0;this.wait=0;this.last=0
    this.level=0;this.rise=coef(.002,rate);this.decay=coef(.104,rate)
    this.sag=0;this.ramp=coef(.013,rate);this.recover=coef(.084,rate)
    this.k=1-Math.exp(-2*Math.PI*(industrial?390:510)/rate)
    const high=rate*4,pole=f=>1-Math.exp(-2*Math.PI*f/high)
    this.block=pole(143);this.cut=pole(industrial?180:255)
    this.couple=pole(industrial?5950:6700);this.smooth=pole(8800)
    this.dc1=0;this.dc2=0;this.soft=0;this.focus=0
    this.firstBias=valve(p.bias);this.secondBias=valve(-p.bias*1.56)
    this.aa1=new Filter(high,'lp',9700,.5411961)
    this.aa2=new Filter(high,'lp',9700,1.306563)
    this.dc=new Filter(rate,'hp',54,.76)
    this.body=new Filter(rate,'peak',p.body,.95,p.bass)
    this.mud=new Filter(rate,'peak',255,1.44,industrial?-.78:-1.9)
    this.mid=new Filter(rate,'peak',p.mid,.85,p.scoop)
    this.clang=new Filter(rate,'peak',industrial?1130:1590,.89,p.pick)
    this.notch=new Filter(rate,'peak',1030,1.56,industrial?-2.1:-3.2)
    this.bite=new Filter(rate,'peak',3110,1.11,p.pres)
    this.definition=new Filter(rate,'peak',4870,1.1,industrial?2.45:3.1)
    this.resonance=new Filter(rate,'peak',88,1.02,industrial?2.6:3.6)
    this.edge=new Filter(rate,'peak',industrial?3670:4190,3.8,p.fizz)
    this.cab=new Speaker(rate,p.blend)
    this.air=new Filter(rate,'lp',industrial?7650:8240,.67)
    this.finish=new Filter(rate,'lp',9560,.77)
  }
  set(options){
    const [d,b]=knobs(options)
    this.drive=.2*10**(.96*d)
    this.extra=.55+.65*b
  }
  // Preamp, biased cold clipper and power saturation at 4x sample rate.
  // A fourth order lowpass rejects upper harmonics before downsampling.
  step(x,power){
    const p=this.p
    const od=valve(x*p.drive*this.drive+p.bias)-this.firstBias
    this.dc1+=this.cut*(od-this.dc1)
    this.soft+=this.couple*(od-.61*this.dc1-this.soft)
    const hot=valve(this.soft*p.clip-1.56*p.bias)-this.secondBias
    this.dc2+=this.block*(hot-this.dc2)
    this.focus+=this.smooth*(hot-.79*this.dc2-this.focus)
    return this.aa2.tick(this.aa1.tick(valve(this.focus*power)))
  }
  tick(input,amount){
    const p=this.p,x=this.hp.tick(input),a=Math.abs(x)
    this.input=Math.max(a,this.input*this.rel)
    if(a>p.gate)this.wait=this.hold
    else if(this.wait>0)this.wait--
    const g=this.wait?1:Math.max(0,Math.min(1,(this.input/p.gate-.32)*1.8))
    this.open+=(g-this.open)*(g>this.open?this.gUp:this.gDown)
    // Compensate gently for different pickup output levels. Leave the
    // initial pick transient intact and preserve playing dynamics.
    this.level+=(a-this.level)*(a>this.level?this.rise:this.decay)
    this.trim+=this.k*(x-this.trim)
    const z=this.lp.tick(this.pre.tick(x-p.tight*this.trim))*1.67/(1+5*(amount*this.level+(1-amount)*.16))
    this.sag+=(Math.min(1,a*7)-this.sag)*(a*7>this.sag?this.ramp:this.recover)
    const power=p.power/(1+p.sag*(amount*this.sag+(1-amount)*.52)),s=(z-this.last)*.25
    this.step(z-3*s,power);this.step(z-2*s,power);this.step(z-s,power)
    const drive=this.step(z,power)
    this.last=z
    const stack=this.mid.tick(this.mud.tick(this.body.tick(this.dc.tick(drive)*this.extra)))
    const pick=this.edge.tick(this.bite.tick(this.clang.tick(this.notch.tick(stack))))
    const cab=this.resonance.tick(this.definition.tick(this.cab.tick(pick*this.open)))
    return valve(this.finish.tick(this.air.tick(cab))*.51)*(p.out/.51)
  }
}


// An open-back combo voiced in parallel with a little pickup detail.
// Keep the whole path linear at Comp 0, with no gain gate or saturation.
// The rear contribution is band-limited so it cannot comb the pick edge.
class CleanElectric {
  constructor(rate,options){
    this.cut=new Filter(rate,'hp',48,.75)
    this.low=new Filter(rate,'band',145,.85)
    this.wood=new Filter(rate,'peak',189,1.06,1.58)
    // Open-back voicing. Restore some lower mids, soften the brittle
    // pickup ridge and retain the sparkle above the cone's roll-off.
    this.warmth=new Filter(rate,'peak',362,1.24,.74)
    this.chime=new Filter(rate,'peak',2630,1.51,.85)
    this.pickup=new Filter(rate,'peak',4520,1.88,-1.16)
    this.shine=new Filter(rate,'band',5910,.86)
    this.mid=new Filter(rate,'peak',523,.92,-2.18)
    this.box=new Filter(rate,'peak',988,1.9,-1.05)
    this.bell=new Filter(rate,'peak',1920,1.03,1.16)
    this.presence=new Filter(rate,'band',3070,.86)
    this.glass=new Filter(rate,'peak',3910,2.43,-2.48)
    this.cone=new Filter(rate,'lp',6410,.74)
    this.top=new Filter(rate,'lp',10200,.7)
    this.rear=new Filter(rate,'band',241,.69)
    this.delay=new Float32Array(Math.max(1,Math.round(.00136*rate)));this.i=0
    this.slew=coef(.012,rate)
    this.rise=coef(.008,rate);this.release=coef(.105,rate);this.power=0
    this.sense=1-Math.exp(-2*Math.PI*104/rate);this.lows=0
    this.set(options)
    this.body=this.bodyGoal;this.clarity=this.clarityGoal
  }
  set({body=62,clarity=57}={}){
    this.bodyGoal=10**((body-48)*.0058)-1
    this.clarityGoal=10**((clarity-44)*.0062)-1
  }
  tick(input,compression){
    this.body+=this.slew*(this.bodyGoal-this.body)
    this.clarity+=this.slew*(this.clarityGoal-this.clarity)
    const di=this.cut.tick(input)
    const x=this.chime.tick(this.bell.tick(this.box.tick(this.mid.tick(this.warmth.tick(this.wood.tick(di))))))
    const voice=x+this.body*this.low.tick(x)+this.clarity*this.presence.tick(x)
    const back=this.delay[this.i]
    this.delay[this.i]=this.rear.tick(x)
    if(++this.i===this.delay.length)this.i=0
    const cone=this.cone.tick(this.glass.tick(voice))
    const y=this.top.tick(this.pickup.tick(.84*cone+.16*di-.092*back)+.091*this.shine.tick(di))
    this.lows+=this.sense*(y-this.lows)
    const p=(y-.38*this.lows)**2
    this.power+=(p-this.power)*(p>this.power?this.rise:this.release)
    const output=1.746*y/Math.sqrt(1+compression*13.6*this.power)
    // Ease isolated hot DI attacks into the available headroom. At
    // zero compression the clean channel remains linear.
    if(compression&&Math.abs(output)>.74){
      const round=.74+.193*Math.tanh((Math.abs(output)-.74)/.193)
      return output+compression*(Math.sign(output)*round-output)
    }
    return output
  }
}

// A parallel soft drive for the lead combo. Evaluate the valve twice
// per sample and remove the bias from the asymmetric transfer.
class BluesCombo extends CleanElectric{
  constructor(rate,options){
    super(rate,options)
    this.prior=this.last=0
    this.bias=Math.tanh(.143)
  }
  tick(touch,amount){
    const now=Math.tanh(5.4*touch+.143)-this.bias
    const mid=Math.tanh(2.7*(this.last+touch)+.143)-this.bias
    const dirt=.25*(this.prior+2*mid+now)
    this.last=touch;this.prior=now
    return super.tick(.54*touch+.146*dirt,amount)
  }
}

export class Amp {
  constructor(rate,id,options){
    const p=this.p=toneById(id)
    if(p.id==='dry')return
    this.sustain=options?.sustain===false?null:new StringSustain(rate,cleanChannel(id))
    this.comp=new Compressor(rate,0)
    this.smoothAmount=coef(.006,rate)
    this.setCompression(options?.compression)
    this.amount=this.ampTarget
    this.verb=new Reverb(rate,options?.reverb)
    if(p.id==='combo'){this.modern=new BluesCombo(rate,options);return}
    if(p.id==='clean'){this.modern=new CleanElectric(rate,options);return}
    if(p.id==='acoustic'){this.modern=new Acoustic(rate,options);return}
    if(rigs[p.id]){this.modern=new Studio(rate,id,options);return}
    if(voicings[p.id]){this.modern=new HighGain(rate,id,options);return}
    this.hi=new Filter(rate,'hp',p.cut,.68)
    this.pre=new Filter(rate,'peak',p.id==='death'?985:1070,.69,p.boost)
    this.deEmph=new Filter(rate,'lp',6950,.71)
    this.block=new Filter(rate,'hp',p.id==='doom'?52:84,.68)
    this.body=new Filter(rate,'peak',p.id==='groove'?112:133,.86,p.bass)
    this.mid=new Filter(rate,'peak',p.freq,.85,p.mids)
    this.attack=new Filter(rate,'peak',p.id==='groove'?1930:2180,1.08,p.bite)
    this.bell=new Filter(rate,'peak',3250,1.75,p.pres)
    this.notch=new Filter(rate,'peak',3980,2.6,-3.4)
    this.lp=new Filter(rate,'lp',p.top,.79)
    this.lp2=new Filter(rate,'lp',p.top*1.08,.59)
    this.inputPeak=0;this.snap=0;this.supply=0;this.last=0
    this.gateHold=1-coef(.034,rate);this.gateUp=coef(.00045,rate)
    this.gateDown=coef(.012,rate)
    this.bias=valve(p.asym)
    this.charge=coef(.011,rate);this.restore=coef(.092,rate)
    this.small=coef(.00053,rate*2)
    this.dc=0;this.prior=0;this.aa1=0;this.aa2=0
    this.air=1-Math.exp(-2*Math.PI*9350/(2*rate))
    // A close, angled speaker and two early room reflections.
    const frames=t=>Math.max(1,Math.round(rate*t))
    this.cab=new Float32Array(frames(.00032));this.i=0
    this.ref1=new Float32Array(frames(.0127));this.j=0
    this.ref2=new Float32Array(frames(.0271));this.k=0
    this.tape=p.id==='lead'?new Float32Array(frames(.296)):null
    this.damp=0;this.echo=0;this.e=0
  }
  setCompression(value){
    if(!this.comp)return
    const {amp,post}=dynamics(value)
    this.ampTarget=amp
    this.comp.set(post)
  }
  stage(x){
    const p=this.p
    const first=valve(x*p.drive+p.asym)-this.bias
    this.dc+=this.small*(first-this.dc)
    // Interstage low cut holds low notes together under high gain.
    const supply=this.amount*this.supply+(1-this.amount)*.57
    const second=valve((first-.64*this.dc)*p.sat/(1+p.sag*supply))
    // Two low-pass poles at twice the host sample rate before decimation.
    this.aa1+=this.air*(second-this.aa1)
    this.aa2+=this.air*(this.aa1-this.aa2)
    return this.aa2
  }
  tick(input){
    const p=this.p
    if(p.id==='dry')return input
    if(this.amount!==this.ampTarget){
      this.amount+=(this.ampTarget-this.amount)*this.smoothAmount
      if(Math.abs(this.ampTarget-this.amount)<1e-6)this.amount=this.ampTarget
    }
    if(this.sustain)input=this.sustain.tick(input)
    if(this.modern){
      let y=this.modern.tick(input,this.amount)
      // A saturated head largely absorbs extra input gain. Recover
      // some of the falling sustain at the cabinet, before room effects.
      if(this.sustain&&this.sustain.driven){
        const extra=.56*this.sustain.extra
        const peak=Math.abs(y)
        y*=1+extra*Math.max(0,1-peak/.84)
      }
      return this.verb.tick(this.comp.tick(y))
    }
    const x=this.hi.tick(input)
    this.inputPeak=Math.max(Math.abs(x),this.inputPeak*this.gateHold)
    const target=Math.min(1,Math.max(0,(this.inputPeak-p.gate*.46)/(p.gate*1.3)))
    this.snap+=(target-this.snap)*(target>this.snap?this.gateUp:this.gateDown)
    const z=this.deEmph.tick(this.pre.tick(x))*this.snap
    this.supply+=(Math.abs(z)*4-this.supply)*(Math.abs(z)*4>this.supply?this.charge:this.restore)
    const a=this.stage((this.last+z)*.5),b=this.stage(z)
    const driven=(this.prior+2*a+b)*.25
    this.prior=b;this.last=z
    const stack=this.mid.tick(this.body.tick(this.block.tick(driven)))
    const speaker=this.bell.tick(this.attack.tick(valve(stack*.91)))
    const cone=this.lp2.tick(this.lp.tick(this.notch.tick(speaker)))
    const close=cone+.14*this.cab[this.i]
    this.cab[this.i]=cone
    if(++this.i===this.cab.length)this.i=0
    const l=this.ref1[this.j],r=this.ref2[this.k]
    this.ref1[this.j]=close-.19*r
    this.ref2[this.k]=close+.23*l
    if(++this.j===this.ref1.length)this.j=0
    if(++this.k===this.ref2.length)this.k=0
    let out=close+p.depth*(.79*l-.62*r)
    if(this.tape){
      this.damp+=.36*(this.tape[this.e]-this.damp)
      this.echo+=.014*(this.damp-this.echo)
      const repeat=this.damp-this.echo
      this.tape[this.e]=close+.29*repeat
      if(++this.e===this.tape.length)this.e=0
      out+=.236*repeat
    }
    return this.verb.tick(this.comp.tick(out*p.out))
  }
}

// Soft ramp whenever the monitor is engaged, muted or revoiced. This
// output is never fed into the raw capture buffer.
export class LiveAmp {
  constructor(rate){
    this.rate=rate;this.level=0;this.target=0;this.slew=coef(.006,rate)
    this.channel=0;this.voice=null;this.previous=null;this.blend=1
    this.step=1/(.01*rate);this.room=new Room(rate)
  }
  change(options){
    const {on,channel=0,amp='dry',volume=0,compression,reverb}=options
    this.target=on?Math.max(0,Math.min(1,volume)):0
    if(!on)return
    if(this.channel!==channel){
      this.voice=null;this.previous=null;this.level=0
    }
    this.channel=channel
    if(this.voice?.p.id!==amp){
      this.previous=this.voice;this.blend=this.previous?0:1
      this.voice=new Amp(this.rate,amp,options)
      this.width=widthFor(amp)
    }else{
      this.voice.modern?.set(options)
      this.voice.setCompression(compression)
      this.voice.verb?.set(reverb)
    }
  }
  process(channels,out,right){
    const samples=channels[this.channel]
    if(!samples||!this.voice){out.fill(0);right?.fill(0);return}
    for(let i=0;i<out.length;i++){
      this.level+=this.slew*(this.target-this.level)
      if(!this.target&&this.level<.0001){
        this.level=0;this.voice=null;this.previous=null;out.fill(0,i);right?.fill(0,i);return
      }
      let x=this.voice.tick(samples[i])
      if(this.previous){
        x=x*this.blend+this.previous.tick(samples[i])*(1-this.blend)
        this.blend+=this.step
        if(this.blend>=1)this.previous=null
      }
      const side=right&&this.width?this.width*this.room.tick(x):0
      out[i]=(x+side)*this.level
      if(right)right[i]=(x-side)*this.level
    }
  }
}

export function guitarTone(source,rate,amount,mode,options){
  const out=new Float32Array(source.length)
  // A worker can retain the output of the cabinet + compressor. The
  // live worklet still uses one Amp and never allocates a track buffer.
  const memo=options?.preRoom,prior=memo?.signal
  const amp=prior?null:new Amp(rate,mode,memo?{...options,reverb:0}:options)
  const dry=prior?false:amp.p.id==='dry'
  let peak=0,power=0
  if(!dry){
    const trim=options?.inputTrim??1
    const direct=prior||(memo?new Float64Array(source.length):null)
    const room=memo?new Reverb(rate,options.reverb):null
    for(let i=0;i<source.length;i++){
      if((i&65535)===0)options?.progress?.(i/source.length)
      const note=prior?prior[i]:amp.tick(source[i]*trim)
      if(direct&&!prior)direct[i]=note
      const v=room?room.tick(note):note
      out[i]=v;peak=Math.max(peak,Math.abs(v));power+=v*v
    }
    if(memo)memo.signal=direct
  }
  // Only the final level changes in the mix. The input to the non-linear
  // stages is identical to live monitoring, regardless of the mix fader.
  const gain=dry?amount:options?.monitorMatch?1:Math.min(6,.855/(peak+.00001),.154/Math.sqrt(power/Math.max(1,out.length)+1e-9))
  for(let i=0;i<out.length;i++)out[i]=(dry?source[i]:out[i])*gain
  for(let i=0;i<Math.min(out.length,Math.floor(.01*rate));i++){
    out[i]*=Math.min(1,i/(.001*rate));out[out.length-1-i]*=i/(.01*rate)
  }
  return out
}
