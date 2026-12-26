import {Amp,Room,cleanChannel} from './amp.js?v=28'
import {Filter} from './filters.js'

// Three direct bridge recordings per root, each with a measured tuning
// correction and its own sustain join. See qa/stage-pickups.py and kit/credits.txt.
const roots=[36,40,41,45,48,50,52,55,59],end=18000,stride=end+4,blend=1560
let loading
export function loadGuitar(){
  if(!loading)loading=fetch(new URL('kit/bridge.pcm?v=31',import.meta.url)).then(async r=>{
    if(!r.ok)throw Error('Missing pickups')
    const pcm=new Int16Array(await r.arrayBuffer())
    if(pcm.length!==roots.length*3*stride||
        roots.some((v,i)=>[0,1,2].some(n=>pcm[(i*3+n)*stride]!==v)))throw Error('Incomplete pickups')
    return pcm
  }).catch(()=>{loading=null;return null}) // Retain the procedural guide when offline.
  return loading
}

function read(x,p){
  const j=p|0,f=p-j,a=x[j-1],b=x[j],c=x[j+1],d=x[j+2]
  return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)))
}
function sustain(x,p){
  const j=p|0
  return x[j]+(p-j)*(x[j+1]-x[j])
}
function pick(out,start,len,rate,pcm,n,key,speedOffset,gain,muted){
  const header=n*stride
  const root=pcm[header],tuning=pcm[header+1]/10
  const join=pcm[header+2],fall=pcm[header+3]/30000,span=end-join
  const wave=pcm.subarray(header+4,header+stride)
  const ratio=24000/rate*2**((100*(key-root)-tuning+speedOffset)/1200)
  const attack=Math.max(2,rate*.00046)
  const release=Math.min(len*.30,rate*(muted?.03:.035))
  const tension=Math.exp(-1/(.029*rate))
  const decay=Math.exp(-.96/rate)
  const relax=Math.exp(-1/(.070*rate))
  const body=muted?new Filter(rate,'lp',369,.86):null
  // The B and G bridge recordings have a strong upper partial relative
  // to the fundamental. Restore some weight to the higher chord voice.
  const weight=root>=55&&n%3!==2
    ?new Filter(rate,'peak',440*2**((key-69)/12),2.15,root===59?5.2:3.1):null
  const palm=Math.exp(-1/(.094*rate)),treble=Math.exp(-1/(.043*rate))
  const lowpass=new Filter(rate,'lp',Math.min(9150,9450*ratio*rate/24000),.7)
  let pos=1,level=gain/32768,push=muted?.007:.0028,damp=1,air=1,pickEdge=1
  for(let j=0;j<len;j++){
    let sample=read(wave,pos)
    if(pos>end-blend){
      const t=(pos-end+blend)/blend
      sample+=(fall*sustain(wave,pos-span)-sample)*t*t*(3-2*t)
    }
    let v=lowpass.tick(sample)
    if(weight)v=weight.tick(v)
    if(muted){
      const lo=body.tick(v)
      v=1.27*lo*damp+(v-lo)*air
      damp*=palm;air*=treble
    }
    v*=.91+.18*pickEdge
    pickEdge*=relax
    const a=Math.min(1,j/attack,(len-1-j)/release)
    out[start+j]+=level*v*a*a*(3-2*a)
    pos+=ratio*(1+push);push*=tension
    level*=decay
    if(pos>=end-2){pos-=span;level*=fall}
  }
}

// Downbeats and upstrokes use different takes. The other cabinet is a
// second performance with independent pick timing, never a delayed copy.
export function pickupTrack(segment,beat,frames,rate,pcm,other=false){
  const dry=new Float32Array(frames),turns=new Uint16Array(roots.length)
  const shuffle=segment.songId==='porch-swing',blues=shuffle||segment.songId==='low-road'
  for(const [i,e] of segment.events.entries()){
    const tick=e.at+4*segment.start
    const accent=Number.isInteger(tick),up=!accent&&blues
    const mute=!!e.muted
    const push=other?.006+.0038*Math.sin(tick*7.41):0
    const emphasis=(accent?tick%4===0?1.05:.98:shuffle?.74:.87)+.033*Math.sin(tick*3.66+1)
    for(const [k,key] of e.pitches.entries()){
      const order=up?e.pitches.length-1-k:k
      const first=Math.round(rate*(e.at*beat+push+order*(other?.0037:blues?.005:.003)))
      const stop=Math.min(frames,Math.round((e.at+e.len)*rate*beat))
      const len=stop-first
      if(len<4)continue
      let index=0
      for(let j=1;j<roots.length;j++)if(Math.abs(roots[j]-key)<Math.abs(roots[index]-key))index=j
      // Prefer a fretted G string over the open B recording when
      // that is the player's fingering, even at the same pitch.
      if(key===59&&e.notes.some(n=>n.s===3&&n.f===4))index=roots.indexOf(55)
      const turn=turns[index]++
      const soft=blues&&!accent&&turn%3!==2
      const take=soft?2:(turn+Number(other))%2
      const cents=(other?-1.55:.4)+1.15*Math.sin(tick*3.8+k*2.3+i)
      const vel=emphasis*(e.pitches.length===1?1:.80*.82**k)*(blues?.54:.625)
      pick(dry,first,len,rate,pcm,3*index+take,key,cents,vel,mute)
    }
  }
  return dry
}

function reamp(dry,rate,c,other){
  const clean=cleanChannel(c.amp)
  const amp=new Amp(rate,c.amp,other?{...c,alternate:true}:c)
  const hp=new Filter(rate,'hp',65,.71)
  const lp=new Filter(rate,'lp',clean?8500:7200,.68)
  const body=new Filter(rate,'peak',clean?260:170,1,clean?-1.3:2.35)
  const mids=new Filter(rate,'peak',clean?885:1510,.82,clean?-.6:-2.0)
  const sparkle=new Filter(rate,'hp',1880,.65)
  const pickTone=new Filter(rate,'lp',5100,.72)
  const harsh=new Filter(rate,'peak',clean?2850:3270,1.28,clean?1.2:-2.08)
  // Run the end of the actual phrase through the amp before sample 0 so
  // reverberation, gate and compressor stay open across the loop boundary.
  const warm=Math.min(dry.length,Math.round(rate*(.125+.009*(c.reverb??0))))
  for(let j=-warm;j<dry.length;j++){
    const input=dry[j<0?dry.length+j:j]
    // Light breakup on the pick edge only. The clean low strings keep
    // their headroom and the player's compression setting is untouched.
    const x=amp.tick(input)+(clean?.13*pickTone.tick(Math.tanh(7*sparkle.tick(input))):0)
    const y=lp.tick(harsh.tick(mids.tick(body.tick(hp.tick(x)))))
    if(j>=0)dry[j]=y
  }
  return dry
}

// Feed a short stereo field from the two cabinet microphones. Reading
// modulo the loop length preserves both tails when practising a single bar.
function cabinetRoom(left,right,rate,wet){
  const frames=left.length
  const taps=[.0092,.0143,.0198,.0286,.0326,.0431,.0527,.0671,.0835,.0936]
    .map(s=>Math.round(rate*s))
  const send=new Float32Array(frames)
  const hp=new Filter(rate,'hp',233),lp=new Filter(rate,'lp',4050)
  for(let i=-Math.round(rate*.065);i<frames;i++){
    const j=(i+frames)%frames
    send[j]=lp.tick(hp.tick((left[j]+right[j])*.5))
  }
  for(let i=0;i<frames;i++){
    const at=i+frames
    const l=.34*send[(at-taps[0])%frames]-.27*send[(at-taps[3])%frames]+.22*send[(at-taps[4])%frames]
          +.14*send[(at-taps[7])%frames]-.12*send[(at-taps[8])%frames]
    const r=.31*send[(at-taps[1])%frames]+.29*send[(at-taps[2])%frames]-.21*send[(at-taps[5])%frames]
          -.17*send[(at-taps[6])%frames]+.12*send[(at-taps[9])%frames]
    left[i]=roundPeaks(left[i]+wet*l)
    right[i]=roundPeaks(right[i]+wet*r)
  }
}

function trim(row,target){
  let power=0
  for(const x of row)power+=x*x
  return Math.min(5,target/Math.sqrt(power/row.length+1e-10))
}
function roundPeaks(x){
  const a=Math.abs(x)
  return a<.62?x:Math.sign(x)*(.62+.29*Math.tanh((a-.62)/.29))
}
export function secondTake(segment,beat,frames,rate,c,pcm){
  return reamp(pickupTrack(segment,beat,frames,rate,pcm,true),rate,c,true)
}

export function guidePair(segment,beat,frames,rate,c,pcm,fallback,parallel){
  const clean=cleanChannel(c.amp)
  // Keep upper-register imports outside the resampling range on the model.
  if(segment.events.some(e=>e.pitches.some(k=>k>66)))pcm=null
  const twin=!clean&&pcm&&segment.songId
  const job=twin&&parallel?.({segment,beat,frames,rate,c,pcm})
  const dry=pcm?pickupTrack(segment,beat,frames,rate,pcm):fallback(segment,beat,frames)
  const left=reamp(dry,rate,c,false)
  function finish(track){
    const right=track??(twin?secondTake(segment,beat,frames,rate,c,pcm):new Float32Array(frames))
    return stereo(segment,left,right,rate,c,clean,twin)
  }
  return job?job.then(finish):finish()
}

function stereo(segment,left,right,rate,c,clean,twin){
  const frames=left.length
  const room=new Room(rate),lowSide=new Filter(rate,'hp',156,.707)
  const volume=clean?.145:.157
  const g=trim(left,volume),h=twin?trim(right,volume):0
  const width=segment.songId==='mountain-king'?.57:.78
  for(let i=-Math.min(frames,Math.ceil(rate*.12));i<frames;i++){
    const j=i<0?frames+i:i
    const l=left[j]*g,r=twin?right[j]*h:l
    const mid=twin?.54*l+.46*r:l
    const side=lowSide.tick((l-r)*width*.5)+room.tick(mid)*(twin?.23:.71)
    if(i>=0){
      left[i]=mid+side
      right[i]=mid-side
    }
  }
  if(c.reverb)cabinetRoom(left,right,rate,Math.sqrt(c.reverb/100)*(clean?.87:.69))
  else for(let i=0;i<frames;i++){
    left[i]=roundPeaks(left[i]);right[i]=roundPeaks(right[i])
  }
  return {guide:left,guideR:right}
}
