import {detectPitch} from './tuner.js?v=23'
import {clamp,mod} from './stage-chart.js?v=29'

const hz=n=>440*2**((n-69)/12)
const dist=(f,n)=>Math.abs(12*Math.log2(f/hz(n)))

// A DI pickup delivers one waveform. Test the sounding pitches, never
// claim to tell which string was used to produce the same pitch.
export function judge(samples,rate,pitches){
  let power=0
  for(const v of samples)power+=v*v
  if(!samples.length||power/samples.length<1.2e-6)return false
  const pitch=detectPitch(samples,rate)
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
    const valid=judge(samples,rate,this.region.events[closest%this.n].pitches)
    const pick={ok:valid,delta,word:!valid?'Pitch':Math.abs(delta)<.047?'Perfect':delta<0?'Early':'Late'}
    this.picks.set(closest,pick)
    return pick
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
      s.fftSize=Math.min(32768,2**Math.ceil(Math.log2(.24*this.ctx.sampleRate)))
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
  clear(){this.pending.length=0}
  close(){this.clear();this.split.disconnect();this.scopes.forEach(n=>n.disconnect())}
}
