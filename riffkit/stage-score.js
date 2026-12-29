import {detectPitch} from './tuner.js?v=23'
import {clamp,mod} from './stage-chart.js?v=29'

const hz=n=>440*2**((n-69)/12)
const dist=(f,n)=>Math.abs(12*Math.log2(f/hz(n)))

// High notes on a bright pickup can have more energy in the fifth
// harmonic than in the fundamental. At 8 kHz, a one-sample error can
// favour a period two or three times too long. Use the original rate
// and interpolate the first strong peak with sub-sample resolution.
export function treblePitch(samples,rate){
  const stride=Math.max(1,Math.floor(rate/39000)),n=Math.floor(samples.length/stride)
  const sr=rate/stride
  const lo=Math.floor(sr/2180),hi=Math.min(Math.ceil(sr/198),Math.floor(n*.34))
  if(hi<=lo)return null
  const x=new Float32Array(n),ac=new Float64Array(hi+2)
  let dc=0
  for(let i=0;i<n;i++){
    for(let j=0;j<stride;j++)x[i]+=samples[i*stride+j]/stride
    dc+=x[i]/n
  }
  for(let i=0;i<n;i++)x[i]-=dc
  let best=0
  for(let lag=lo-1;lag<=hi+1;lag++){
    let dot=0,power=0
    for(let i=lag;i<n;i++){
      const a=x[i],b=x[i-lag]
      dot+=a*b;power+=a*a+b*b
    }
    ac[lag]=2*dot/(power+1e-15)
    if(lag>lo&&ac[lag-1]>ac[lag]&&ac[lag-1]>=ac[lag-2])best=Math.max(best,ac[lag-1])
  }
  for(let k=lo;k<=hi;k++){
    const a=ac[k-1],b=ac[k],c=ac[k+1]
    if(b>.74&&b>=best*.962&&b>a&&b>=c)return sr/(k+.5*(a-c)/(a-2*b+c))
  }
  return null
}

// A DI pickup delivers one waveform. Test the sounding pitches, never
// claim to tell which string was used to produce the same pitch.
export function judge(samples,rate,pitches){
  let power=0
  for(const v of samples)power+=v*v
  if(!samples.length||power/samples.length<1.2e-6)return false
  const pitch=pitches.length===1&&pitches[0]>=60?treblePitch(samples,rate):detectPitch(samples,rate)
  if(pitches.length===1)return !!pitch&&dist(pitch,pitches[0])<=.68
  // A fifth can fool a single-pitch tracker into reading one octave
  // low. Resolve the strongest components from a window after the pick.
  const root=pitches[0],N=samples.length
  const win=new Float32Array(N)
  for(let i=0;i<N;i++)win[i]=samples[i]*(.5-.5*Math.cos(2*Math.PI*i/N))
  function level(note){
    const k=2*Math.cos(2*Math.PI*hz(note)/rate)
    let a=0,b=0
    for(let i=0;i<N;i++){const v=win[i]+k*a-b;b=a;a=v}
    return Math.max(0,a*a+b*b-k*a*b)
  }
  const fundamental=level(root),tonal=level(root+12)
  const nearby=Math.max(level(root-1.1),level(root+1.1))
  const stable=pitch&&(dist(pitch,root)<.7||dist(pitch,root-12)<.65)
  const clear=fundamental>=nearby*.99&&fundamental>.006*N*power
  if(!clear&&!(stable&&fundamental>.001*N*power&&tonal>.002*N*power))return false
  // Check the defining non-octave interval, not every sympathetic string.
  const second=pitches.find(p=>(p-root)%12!==0)
  if(second===undefined)return !!(clear||stable)
  const alt=level(second)
  return alt>Math.max(fundamental*.035,N*power*.0018)&&
    alt>Math.max(level(second-1.15),level(second+1.15))*.96
}

// One target per strum. All times below are in beats on an unwrapped
// Web Audio timeline. A late pick at the loop boundary can still be graded.
export class Score{
  constructor(segment,from=0){
    this.region=segment
    this.n=segment.events.length
    this.first=0
    if(this.n){
      this.first=Math.floor(from/segment.beats)*this.n
      while(this.at(this.first)<from-.001)this.first++
    }
    this.cursor=this.first;this.resetAt=this.first
    this.picks=new Map();this.hits=0;this.tries=0;this.run=0;this.best=0
    this.round=0;this.roundCount=0;this.history=[]
  }
  at(i){return this.region.events[mod(i,this.n)].at+Math.floor(i/this.n)*this.region.beats}
  pick(when,period,samples,rate){
    if(!this.n||when<this.at(this.cursor)-.5)return
    let closest=this.cursor
    // Only the nearest overlapping target can take this strum.
    for(let i=this.cursor;this.at(i)<=when+.3/period&&i<this.cursor+12;i++){
      if(Math.abs(this.at(i)-when)<Math.abs(this.at(closest)-when))closest=i
    }
    const target=this.at(closest),delta=(when-target)*period
    const gap=Math.min(target-this.at(closest-1),this.at(closest+1)-target)
    const window=Math.min(.128,Math.max(.052,.45*gap*period))
    if(this.picks.has(closest)||Math.abs(delta)>window)return
    const event=this.region.events[closest%this.n]
    let valid=judge(samples,rate,event.pitches)
    // A slide is one pick. The attack window can catch its starting fret
    // or the motion towards the destination before the pitch settles.
    if(!valid&&event.slide&&event.pitches.length===1){
      const targetFret=event.notes[0].f
      const from=event.slide==='/'?Math.max(0,targetFret-2):Number(event.slide.slice(0,-1))
      const f=detectPitch(samples,rate)
      const semitones=f?12*Math.log2(f/hz(event.pitches[0])):-Infinity
      valid=semitones>=from-targetFret-.5&&semitones<=.5
    }
    // Judge the initial pick. A fast whole-step bend may already be
    // moving through the intervening pitches during the attack window.
    if(!valid&&event.bend&&event.pitches.length===1){
      const f=treblePitch(samples,rate)
      const up=f?12*Math.log2(f/hz(event.pitches[0])):-100
      valid=up>=-.5&&up<=event.bend+.5
    }
    const pick={ok:valid,delta,word:!valid?'Pitch':Math.abs(delta)<.047?'Perfect':delta<0?'Early':'Late'}
    this.picks.set(closest,pick)
    return pick
  }
  // A hammer-on can change pitch without tripping the attack detector.
  // Accept it only if two different notes are actually measured on
  // opposite sides of this target. Never award repeated held notes.
  transition(beat,period,rate,read){
    const i=this.cursor
    if(!this.n||this.checked===i||i<=this.first||this.picks.has(i))return
    const age=(beat-this.at(i))*period
    if(age<.119||age>.235)return
    this.checked=i
    const prev=this.region.events[(i-1)%this.n],next=this.region.events[i%this.n]
    if(prev.pitches.length!==1||next.pitches.length!==1||prev.pitches[0]===next.pitches[0])return
    const gap=this.at(i)-this.at(i-1)
    if(gap-prev.len>.05||gap*period<.135)return
    const buffer=read()
    if(!buffer)return
    const at=buffer.length-Math.round(age*rate)
    const slice=(a,b)=>buffer.subarray(at+Math.round(a*rate),at+Math.round(b*rate))
    if(at<.103*rate||!judge(slice(-.103,-.037),rate,prev.pitches))return
    if(!judge(slice(.022,.089),rate,next.pitches))return
    this.picks.set(i,{ok:true,word:'Hit'})
  }
  advance(beat,period){
    if(!this.n)return
    let changed=null
    while(this.picks.has(this.cursor)||(beat-this.at(this.cursor))*period>.235){
      const hit=this.picks.get(this.cursor)||{ok:false,word:'Miss'}
      this.picks.delete(this.cursor)
      this.tries++;this.roundCount++
      if(hit.ok){this.run++;this.hits++;this.round++;this.best=Math.max(this.best,this.run)}
      else this.run=0
      this.cursor++
      changed=hit
      if(this.cursor%this.n===0){
        if(this.roundCount===this.n)this.history.push({percent:Math.round(this.round*100/this.n),hits:this.round,lap:this.cursor/this.n})
        if(this.history.length>2)this.history.shift()
        this.roundCount=0;this.round=0
      }
    }
    return changed
  }
  get accuracy(){return this.tries?Math.round(100*this.hits/this.tries):null}
}

export function calibration(errors){
  if(errors.length<5)return null
  const sorted=errors.slice().sort((a,b)=>a-b)
  const ms=sorted[Math.floor(sorted.length/2)]
  if(sorted.filter(v=>Math.abs(v-ms)<50).length<5)return null
  return clamp(Math.round(ms),-150,150)
}

// Read a dry post-attack slice by audio timestamp. A delayed animation
// frame does not move the strum on the scoring grid.
export class PickReader{
  constructor(cap){
    this.ctx=cap.ctx
    this.split=cap.ctx.createChannelSplitter(2)
    cap.src.connect(this.split)
    this.scopes=[0,1].map(c=>{
      const s=this.ctx.createAnalyser()
      s.fftSize=Math.min(32768,2**Math.ceil(Math.log2(.34*this.ctx.sampleRate)))
      this.split.connect(s,c)
      return s
    })
    this.block=new Float32Array(this.scopes[0].fftSize)
    this.pending=[]
  }
  watch(at,ch,beat){this.pending.push({at,ch,beat})}
  read(cb){
    const rate=this.ctx.sampleRate,now=this.ctx.currentTime
    while(this.pending.length&&now-this.pending[0].at>=.078){
      const {at,ch,beat}=this.pending.shift()
      const end=this.block.length-Math.round((now-at-.075)*rate),start=end-Math.round(.068*rate)
      if(start<0||!this.scopes[ch])continue
      this.scopes[ch].getFloatTimeDomainData(this.block)
      cb(beat,this.block.subarray(start,end),rate)
    }
  }
  recent(ch){
    if(!this.scopes[ch])return null
    this.scopes[ch].getFloatTimeDomainData(this.block)
    return this.block
  }
  clear(){this.pending.length=0}
  close(){this.clear();this.split.disconnect();this.scopes.forEach(n=>n.disconnect())}
}
