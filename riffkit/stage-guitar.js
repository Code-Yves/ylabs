import {Amp,Room,cleanChannel} from './amp.js?v=28'
import {Reverb} from './effects.js?v=25'
import {Filter} from './filters.js'

// Three direct bridge recordings per root, each with a measured tuning
// correction and its own sustain join. See qa/stage-pickups.py and kit/credits.txt.
const roots=[36,40,41,45,48,50,52,55,59,61,64,67,71,74],end=18000,stride=end+4,blend=1560
let loading
async function bank(file,keys){
  const r=await fetch(new URL(file,import.meta.url))
  if(!r.ok)throw Error('Missing pickups')
  const pcm=new Int16Array(await r.arrayBuffer())
  if(pcm.length!==keys.length*3*stride||
     keys.some((v,i)=>[0,1,2].some(n=>pcm[(i*3+n)*stride]!==v)))throw Error('Incomplete pickups')
  return pcm
}
export function loadGuitar(){
  if(!loading)loading=Promise.all([bank('kit/bridge.pcm?v=31',roots.slice(0,9)),
    bank('kit/treble.pcm?v=32',roots.slice(9)).catch(()=>null)]).then(([base,upper])=>{
    if(!upper){loading=null;return base}
    const all=new Int16Array(base.length+upper.length)
    all.set(base);all.set(upper,base.length)
    return all
  }).catch(()=>{loading=null;return null})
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
function pick(out,start,len,rate,pcm,n,key,speedOffset,gain,muted,expression=null){
  const header=n*stride
  const root=pcm[header],tuning=pcm[header+1]/10
  const join=pcm[header+2],fall=pcm[header+3]/30000,span=end-join
  const wave=pcm.subarray(header+4,header+stride)
  const ratio=24000/rate*2**((100*(key-root)-tuning+speedOffset)/1200)
  const attack=Math.max(2,rate*.00046)
  const release=Math.min(len*.30,rate*(muted?.022:expression?.joined?.014:expression?.solo?.056:.036))
  const depth=expression?.vibrato&&len>.21*rate?.0158:0
  const cycle=2*Math.PI*(5.25+.45*Math.sin(key*2.83+speedOffset))/rate
  // A bend begins at the displayed fret, then the string reaches its
  // destination after the pick has sounded. Keep unbent attacks identical.
  const bend=expression?.bend?2**(expression.bend/12)-1:0
  const rise=Math.min(.48*len,.20*rate)
  const glide=expression?.glide||0
  const glideTime=Math.min(len*.22,.032*rate)
  const tension=Math.exp(-1/(.029*rate))
  const decay=Math.exp(-(expression?.solo?.48:.86)/rate)
  const relax=Math.exp(-1/(.070*rate))
  const body=muted?new Filter(rate,'lp',369,.86):null
  // The B and G bridge recordings have a strong upper partial relative
  // to the fundamental. Restore some weight to the higher chord voice.
  const weight=root>=55&&root<=59&&n%3!==2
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
    // Phrase vibrato comes in after the initial pitch settles. Grace
    // slides arrive at pitch inside the attack, before the next target.
    let motion=0
    if(depth&&j>rate*.132){
      const t=j-rate*.132
      motion=depth*Math.min(1,t/(.115*rate))*(.31+.69*Math.sin(cycle*t+.12*Math.sin(cycle*t*.55)))
    }
    if(glide&&j<glideTime)motion+=glide*(1-j/glideTime)**2
    if(bend){
      const t=Math.min(1,Math.max(0,(j-.046*rate)/rise))
      motion+=bend*t*t*(3-2*t)
    }
    pos+=ratio*(1+push+motion);push*=tension
    level*=decay
    if(pos>=end-2){pos-=span;level*=fall}
  }
}

// Downbeats and upstrokes use different takes. The other cabinet is a
// second performance with independent pick timing, never a delayed copy.
export function pickupTrack(segment,beat,frames,rate,pcm,other=false){
  const dry=new Float32Array(frames),turns=new Uint16Array(roots.length)
  const solo=!!segment.solo,limit=Math.min(roots.length,Math.floor(pcm.length/(3*stride)))
  const shuffle=segment.songId==='porch-swing',blues=shuffle||segment.songId==='low-road'
  for(const [i,e] of segment.events.entries()){
    const tick=e.at+4*segment.start
    const accent=Number.isInteger(tick),up=!accent&&blues
    const mute=!!e.muted
    const prev=segment.events[i-1],next=segment.events[i+1]
    const joined=next&&Math.abs(next.at-e.at-e.len)<.01
    const glide=solo&&prev&&prev.notes[0].s===e.notes[0].s&&Math.abs(prev.at+prev.len-e.at)<.01
      ?Math.max(-.042,Math.min(.028,(prev.pitches[0]-e.pitches[0])*.017)):0
    const push=other?.006+.0038*Math.sin(tick*7.41):0
    const emphasis=(accent?tick%4===0?1.05:.98:shuffle?.74:.87)+.033*Math.sin(tick*3.66+1)
    for(const [k,key] of e.pitches.entries()){
      const order=up?e.pitches.length-1-k:k
      const first=Math.round(rate*(e.at*beat+push+order*(other?.0037:blues?.005:.003)))
      const detached=solo&&!e.vibrato&&(!joined||e.velocity<.87||next?.notes[0].s!==e.notes[0].s)
      const trim=detached?Math.min(e.len*beat*.19,.034+Math.sin(i*71)*.012):0
      // Lift before a strum, chord change or new pick on the same fret.
      // Let a single-line change of pitch ring through to the next note.
      const repick=joined&&!solo&&(e.pitches.length>1||next.pitches.length>1||next.pitches[0]===key)
      const tail=repick?-.008:joined&&!mute?(solo?.005:blues?.009:.003):0
      const stop=Math.min(frames,Math.round(((e.at+e.len)*beat+tail-trim)*rate))
      const len=stop-first
      if(len<4)continue
      let index=0
      for(let j=1;j<limit;j++)if(Math.abs(roots[j]-key)<Math.abs(roots[index]-key))index=j
      // Prefer a fretted G string over the open B recording when
      // that is the player's fingering, even at the same pitch.
      if(key===59&&e.notes.some(n=>n.s===3&&n.f===4))index=roots.indexOf(55)
      const turn=turns[index]++
      const soft=solo?e.velocity<.85:blues&&!accent&&turn%3!==2
      const take=soft?2:(turn+Number(other))%2
      const cents=(other?-1.55:.4)+1.15*Math.sin(tick*3.8+k*2.3+i)
      const vel=solo?.48*e.velocity:emphasis*(e.pitches.length===1?1:.80*.82**k)*(blues?.54:.625)
      pick(dry,first,len,rate,pcm,3*index+take,key,cents,vel,mute,{joined:joined&&!detached,solo,glide,vibrato:e.vibrato,bend:e.bend})
    }
  }
  return dry
}

function reamp(dry,rate,c,other){
  const clean=cleanChannel(c.amp)
  const amp=new Amp(rate,c.amp,other?{...c,alternate:true}:c)
  const hp=new Filter(rate,'hp',clean?77:79,.71)
  const lp=new Filter(rate,'lp',clean?8500:7200,.68)
  const body=new Filter(rate,'peak',clean?310:190,1,clean?-1.45:1.95)
  const mids=new Filter(rate,'peak',clean?940:1380,.82,clean?-.74:-1.45)
  const sparkle=new Filter(rate,'hp',1880,.65)
  const pickTone=new Filter(rate,'lp',5100,.72)
  const harsh=new Filter(rate,'peak',clean?2730:3270,1.28,clean?-.75:-2.45)
  const neck=new Filter(rate,'lp',4750,.67)
  const bite=new Filter(rate,'peak',750,1.17,1.68)
  // Run the end of the actual phrase through the amp before sample 0 so
  // reverberation, gate and compressor stay open across the loop boundary.
  const warm=Math.min(dry.length,Math.round(rate*(.125+.009*(c.reverb??0))))
  for(let j=-warm;j<dry.length;j++){
    const input=dry[j<0?dry.length+j:j]
    // Light breakup on the pick edge only. The clean low strings keep
    // their headroom and the player's compression setting is untouched.
    const shaped=clean?.72*neck.tick(input)+.28*input:input
    const x=amp.tick(shaped)+(clean?.082*pickTone.tick(Math.tanh(5*sparkle.tick(input)))+.066*Math.tanh(6*bite.tick(shaped)):0)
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
  if(segment.events.some(e=>e.pitches.some(k=>k>(pcm?.length>27*stride?79:66))))pcm=null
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
  const volume=clean?.144:.153
  const g=trim(left,volume),h=twin?trim(right,volume):0
  const width=segment.songId==='mountain-king'?.73:.96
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

// The solo has its own amp, phrasing and filtered stereo repeats. Its
// echo follows the tempo and wraps a sub-loop without swallowing the pick.
export function leadPair(segment,beat,frames,rate,c,pcm,fallback){
  const blue=segment.songId==='low-road',swing=segment.songId==='porch-swing'
  const raw=pcm?pickupTrack({...segment,solo:true},beat,frames,rate,pcm):fallback(segment,beat,frames)
  const clean=cleanChannel(c.amp)
  const mic=new Amp(rate,c.amp,{...c,drive:c.drive*.87,alternate:true,reverb:0})
  const space=new Reverb(rate,Math.min(100,c.reverb*1.37))
  const smooth=new Filter(rate,'lp',blue?2750:swing?3600:4260,.75)
  const cut=new Filter(rate,'hp',154,.74)
  const edge=new Filter(rate,'peak',3190,1.33,-3.65)
  const mid=new Filter(rate,'peak',541,1.18,2.5)
  const presence=new Filter(rate,'peak',2070,1.24,-3.18)
  const cone=new Filter(rate,'lp',clean?6850:6200,.68)
  const steel=new Filter(rate,'hp',2100)
  const pick=new Filter(rate,'lp',6870)
  const feel=new Float32Array(frames)
  for(const [i,e] of segment.events.entries()){
    const onset=Math.round(e.at*beat*rate),span=Math.min(frames-onset,Math.round(e.len*beat*rate))
    const to=segment.events[i+1]
    const lift=!to||to.at-e.at-e.len>.02||to.notes[0].s!==e.notes[0].s||e.velocity<.87
    const fall=Math.min(.33*span,(lift?.073:.024)*rate)
    for(let j=0;j<span;j++){
      const t=j/rate
      const vel=.78*e.velocity+.22
      feel[onset+j]=vel*(.83+.27*Math.exp(-t/.093)+.06*Math.sin(t*13+i*1.37))*Math.min(1,(span-j)/fall)
    }
  }
  const room=new Room(rate),stereo=new Float32Array(frames)
  const send=new Float32Array(frames),high=new Filter(rate,'hp',325),low=new Filter(rate,'lp',2460)
  for(let i=-Math.min(frames,Math.ceil(rate*.8));i<frames;i++){
    const j=i<0?i+frames:i,x=raw[j]
    const neck=.27*x+.73*smooth.tick(x)
    const edgeNoise=pick.tick(Math.tanh(5.8*steel.tick(x)))
    const driven=mic.tick(blue?.34*neck:.72*neck)
    const cab=cone.tick(presence.tick(edge.tick(mid.tick(cut.tick(driven)))))
    const touch=(clean?.11:blue?.35:.18)*Math.tanh(neck*3.65)+.12*edgeNoise
    const z=space.tick((cab+touch)*feel[j])
    const wide=room.tick(z)
    const echo=low.tick(high.tick(z))
    if(i>=0){raw[i]=z;stereo[i]=wide;send[i]=echo}
  }
  const gain=trim(raw,clean?.13:blue?.103:.111)
  const echo=Math.sqrt(c.reverb/100)*(swing?.4:.535)
  const d1=Math.round((swing?.109:blue?.133:beat*.75)*rate)
  const d2=Math.round((swing?.216:blue?.269:beat)*rate)
  const d3=Math.round(beat*1.5*rate)
  for(let i=0;i<frames;i++){
    const a=send[(i+frames-d1)%frames],b=send[(i+frames-d2)%frames],d=send[(i+frames-d3)%frames]
    const m=raw[i],s=stereo[i]*.67
    raw[i]=roundPeaks(gain*(m+s+echo*(.87*a+.19*b+.32*d)))
    stereo[i]=roundPeaks(gain*(m-s+echo*(.21*a+.73*b+.23*d)))
  }
  return {lead:raw,leadR:stereo}
}

// Short chord answers and held power chords behind the charts. These
// are accompaniment only, never targets for the pitch detector.
// Each attack has its own voicing, stroke direction, length and pressure.
const comp={
  'low-road':[
    [[.5,.36,1,50,56,59],[1.5,.38,.8,52,55,59],[2,.89,1,55,61,64],[3.5,.3,.71,57,62]],
    [[0,.93,.89,54,57,62],[1.5,.33,.84,57,62],[2.5,.47,.93,55,61,64],[3,.64,.76,50,55,59]],
    [[.5,.4,.87,50,56,59],[1.5,.42,.8,52,55,59],[2,1.68,.88,52,56,62]],
    [[0,.66,.91,51,57,59],[1,.44,1,50,57,59],[2,.37,.82,49,55,57],[3,.6,.95,51,57,59]]
  ],
  'porch-swing':[
    [[0,.45,.8,55,61,64],[5/3,.34,.97,55,61,64],[2,.55,.88,54,61,64],[11/3,.28,.79,55,61,64]],
    [[0,.6,.9,54,60,64],[5/3,.32,.81,54,60,64],[2,.84,.91,54,59,62],[3,.41,1,54,60,64]],
    [[0,1,.86,55,61,64],[5/3,.33,.92,54,61,64],[8/3,.32,.82,55,60,64],[3,.6,.76,55,61,64]],
    [[0,.49,.87,56,62,66],[1,.86,.96,56,62,66],[8/3,.33,.95,55,61,64],[3,.38,.7,54,60,64]]
  ],
  'mountain-king':[
    [[0,1.9,1,47,54],[2,.45,.87,42,49],[2.5,.38,.76,42,49],[3,.91,.95,42,49]],
    [[0,1.74,.98,41,48],[2,1.77,.93,40,47]],
    [[0,.8,1,47,54],[1,.84,.89,50,57],[2,.85,.95,42,49],[3,.7,.93,47,54]],
    [[0,.86,.97,45,52],[1,.76,.88,50,57],[2,1.88,1,45,52]]
  ]
}
export function chordBed(pair,segment,beat,rate,pcm,settings){
  const parts=comp[segment.songId]
  if(!parts||!pcm)return
  const heavy=segment.songId==='mountain-king'
  const n=pair.guide.length,raw=new Float32Array(n)
  for(let b=0;b<segment.bars;b++){
    for(const [step,duration,v,...keys] of parts[b+segment.start]){
      const down=Number.isInteger(step)
      if(!down)keys.reverse()
      keys.forEach((k,j)=>{
        const first=Math.round(rate*((4*b+step)*beat+.007+.0045*j))
        const end=Math.min(n,Math.round(rate*((4*b+step+duration)*beat)))
        const index=roots.slice(0,pcm.length/(3*stride)).reduce((a,x,i)=>Math.abs(x-k)<Math.abs(roots[a]-k)?i:a,0)
        const take=(j+b+Math.round(step*3))%2
        if(end>first)pick(raw,first,end-first,rate,pcm,3*index+take,k,-2+j*1.6,v*(heavy?.34:.24),false)
      })
    }
  }
  const amp=new Amp(rate,heavy?'crunch':'clean',{compression:36,reverb:settings.reverb*.69})
  const low=new Filter(rate,'hp',heavy?78:179,.71),top=new Filter(rate,'lp',heavy?4970:3600,.68)
  const box=new Filter(rate,'peak',heavy?462:916,1.04,-1.87)
  for(let i=-Math.min(n,Math.round(.45*rate));i<n;i++){
    const v=top.tick(box.tick(low.tick(amp.tick(raw[i<0?n+i:i]))))
    if(i>=0)raw[i]=v
  }
  const target=heavy?.074:.053,scale=trim(raw,target)
  const delay=Math.round(rate*(heavy?.018:.023))
  for(let i=0;i<n;i++){
    const a=scale*raw[i],b=scale*raw[(i+n-delay)%n]
    pair.guide[i]=roundPeaks(pair.guide[i]*(heavy?.81:.94)+a)
    pair.guideR[i]=roundPeaks(pair.guideR[i]*(heavy?.81:1.02)+.40*a+.69*b)
  }
}
