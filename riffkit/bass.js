import {Filter} from './filters.js'
let bank
export function loadBass(){
  return bank??=fetch('./kit/bass.pcm').then(async response=>{
    const data=new Int16Array(await response.arrayBuffer())
    if(!response.ok||data.length!==624000)throw Error('Bass samples did not load. Check your connection and try again.')
    return data
  }).catch(error=>{bank=null;throw error})
}
const hz=note=>440*2**((note-69)/12)
// Measure a short window after each pick. The lowest strong series of
// harmonics usually identifies the root, even on fifths and octaves.
export function rootNote(source,rate,at,until){
  const stride=Math.max(1,Math.floor(rate/5600)),fs=rate/stride
  // On held notes, let the initial pick noise and the other strings of
  // a strum settle before looking for the fundamental. Preserve short runs.
  const settle=until-at>.12?.010:.004
  const first=Math.max(0,Math.round((at+settle)*rate))
  const frames=Math.floor((Math.min(source.length,Math.round(Math.min(at+.118,until-.004)*rate))-first)/stride)
  if(frames<.033*fs)return null
  const x=new Float32Array(frames)
  let power=0
  for(let i=0;i<frames;i++){
    let sum=0
    for(let k=0;k<stride;k++)sum+=source[first+i*stride+k]
    const t=i/frames
    x[i]=sum/stride*Math.min(1,t*7,(1-t)*3)
    power+=x[i]**2
  }
  if(power/frames<1e-8)return null
  function magnitude(f){
    const c=2*Math.cos(2*Math.PI*f/fs)
    let u=0,v=0
    for(let i=0;i<frames;i++){
      const z=x[i]+c*u-v
      v=u;u=z
    }
    return Math.sqrt(Math.max(0,u*u+v*v-c*u*v))
  }
  const bins=new Float32Array(101)
  for(let n=29;n<=92;n++)bins[n]=magnitude(hz(n))
  let root=0,best=0
  for(let n=31;n<=67;n++){
    const a=bins[n],b=bins[n+12],c=bins[n+19],d=bins[n+24]
    const support=Math.max(a,Math.min(b,c))
    const fifth=Math.min(bins[n+7],support)
    // Low strings often have a much louder second partial. Distinguish
    // an open power chord from a single isolated second harmonic.
    // A power chord can have a louder fifth than root, especially with
    // a bridge pickup. Require evidence of a third pitch at the octave
    // before rewarding the 1 : 1.5 : 2 series. Otherwise a missing root
    // could make the detector choose an imaginary sub-octave.
    const upper=bins[n+7],strongest=Math.max(a,b,upper)
    const chord=Math.min(a*2.45,upper,b*2.6)
    const confirmed=chord>strongest*.29&&a>strongest*.19
    // Also check whether these pitches are simply the second or
    // third partial of a ringing lower string.
    const partial=(n>=43&&bins[n-12]>.22*a)||(n>=50&&bins[n-19]>.2*a&&bins[n-7]>.19*a)
    const bonus=confirmed&&!partial?1.49*chord+.31*fifth:0
    const score=(a+.82*b+.68*c+.33*d+.47*fifth+.56*support+bonus)*2**((40-n)/34)
    if(score>best){best=score;root=n}
  }
  // The second harmonic can dominate a picked low string. Require both
  // a lower fundamental and an odd partial before going down an octave.
  if(root>=43&&frames>.064*fs&&bins[root-12]>.24*bins[root]&&bins[root+7]>.11*bins[root]
    &&bins[root+7]<1.4*bins[root])root-=12
  return best>Math.sqrt(power*frames)*.165?root:null
}
// Measure the envelope on the clean performance before timing correction.
// A falling palm mute and a new pick need different string releases.
export function bassEvents(source,rate,plan){
  // A weak string scrape is not a note-off. Filter it before measuring
  // the previous string's duration and before choosing a pitch window.
  const notes=[],picks=plan.data.filter(p=>p.weight>=.34),step=Math.round(.01*rate)
  const stop=source.length/rate
  for(let i=0;i<picks.length;i++){
    const p=picks[i],next=picks[i+1],until=next?.time??stop
    const note=rootNote(source,rate,p.time,until)
    if(!note)continue
    let key=note-12
    while(key<19)key+=12
    while(key>42)key-=12
    let peak=0,quiet=0,end=until,body=0,tail=0
    const start=Math.round(p.time*rate),last=Math.min(source.length,Math.round(until*rate))
    for(let j=start;j+step<=last;j+=step){
      let e=0
      for(let k=j;k<j+step;k+=3)e+=source[k]**2
      if(j-start<step*9)peak=Math.max(peak,e)
      else if(j-start<step*15)body=Math.max(body,e)
      tail+=.46*(e-tail)
      quiet=e<peak*.014?quiet+1:0
      if(quiet>=3){end=j/rate-.01;break}
    }
    const time=p.time+p.shift
    const gap=(next?next.time+next.shift:stop)-time
    if(gap<.012||time>=stop)continue
    const connected=!!next&&end>=until-.012
    const duration=Math.min(stop-time,gap+(connected?.005:0),Math.max(.04,end-p.time+(connected?.007:0)))
    // Follow the energy left at the end of the DI. A quick, ringing run
    // should retain its pluck even when it has fewer than nine windows.
    const decay=peak>0?Math.min(1,tail/peak):0
    const muted=(!connected&&duration<.22)||(duration<.17&&body<peak*.09&&decay<.24)
    notes.push({time,key,note,duration,muted,connected,decay,peak:Math.sqrt(peak),weight:p.weight})
  }
  // Base the dynamic range on a typical strong pick, not one clipped hit.
  const sorted=notes.map(n=>n.peak).sort((a,b)=>a-b)
  const ref=sorted[Math.floor(sorted.length*.84)]||1
  for(const n of notes){
    const touch=Math.sqrt(Math.min(1.15,n.peak/ref))
    n.velocity=Math.min(1.035,.35+.33*n.weight+.34*touch)
  }
  return notes
}

// Pitch offsets in cents, measured across stable partials of the bundled
// RBX recordings. The sustain joins match 2450-sample windows before 38040.
const cents=[2.5,7,9.5,6.5,7.5,-3,3.5,4,3,2.5,-.5,-2,-5]
const joins=[26954,27083,27165,27276,27429,25797,27336,27153,27405,27297,27237,27220,16368]
const ratios=[.819,.821,.878,.803,.812,1.009,.877,.833,.819,.894,.854,.863,.655]
const end=38040,blend=2450
function sample(x,i){
  const k=Math.floor(i),t=i-k
  // Cubic interpolation keeps pick detail when a neighbouring take
  // is transposed to follow the root. Never read outside a sample.
  const a=x[k?k-1:0],b=x[k],c=x[k+1],d=x[k+2]
  return (b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a))))/32768
}
// Neighbouring recorded articulations are transposed back onto the same
// note. Cycle predictably so repeat listens and exports stay identical.
function takeIndex(key,n){
  const base=Math.min(12,Math.max(0,key-28))
  if(n%4===0)return base
  if(n%4===2)return base===12?10:base===0?2:base
  if(base===0||base===12)return base===0?1:11
  return base+(n%4===1?1:-1)
}
export function bassTrack(frames,rate,notes,samples){
  const row=new Float32Array(frames),strikes=new Map()
  for(let n=0;n<notes.length;n++){
    const {key,time,duration,velocity,muted,connected,decay=.45}=notes[n]
    const prev=notes[n-1],distance=prev?key-prev.key:0
    // A softer left-hand change can stay on the same string. Require
    // actual DI continuity, a small interval and room to arrive at pitch.
    const linked=!!prev?.connected&&!prev.muted&&!muted&&Math.abs(distance)<=4&&distance!==0&&
      Math.abs(time-prev.time-prev.duration)<.014&&prev.duration>.096&&duration>.112
    const legato=linked&&velocity<prev.velocity*.954
    const glide=linked&&Math.abs(distance)>1&&duration>.175&&prev.duration>.155&&
      prev.decay>.145&&velocity<=prev.velocity*1.01
    const glideFrames=glide?Math.round(rate*Math.min(.043,.017+.005*Math.abs(distance),duration*.2)):0
    const startRatio=glide?2**(-distance/12)-1:0
    const a=Math.max(0,Math.round(time*rate)),len=Math.min(frames-a,Math.round(duration*rate))
    if(len<2)continue
    const turn=strikes.get(key)||0
    strikes.set(key,turn+1)
    const index=takeIndex(key,turn),x=samples.subarray(index*48000,(index+1)*48000)
    const speed=24000/rate*2**((100*(key-index-28)-cents[index])/1200)
    const width=end-joins[index],drop=Math.min(.9,ratios[index])
    const attack=Math.max(1,rate*(legato?.0065:glide?.004:.00065+.0019*Math.max(0,1-velocity)))
    const release=Math.min(len*(connected?.14:.26),rate*(connected?.012:muted?.022:.066))
    // The recorded RBX already has a driven mid band. Emphasize the real
    // fundamental of the low strings rather than distorting the lows again.
    const brightness=Math.min(1,Math.max(0,(velocity-.48)*1.9))*(legato?.44:glide?.66:1)
    const air=new Filter(rate,'lp',(muted?2050:3350)+brightness*2900)
    const rumble=new Filter(rate,'hp',Math.min(20,.54*hz(key)),.72)
    const root=new Filter(rate,'peak',hz(key),1.28,Math.max(.1,Math.min(3.5,(39-key)*.26)))
    const hollow=new Filter(rate,'peak',790,1.07,-1.55)
    const pick=new Filter(rate,'peak',1520,.92,.6+brightness*.93)
    const presence=new Filter(rate,'hp',340),cab=new Filter(rate,'lp',3450)
    const gain=.656*velocity*(turn%2?.983:1)
    const roll=Math.exp(-1/(rate*(muted?.021:.039)))
    const damp=muted?Math.exp(-1/(rate*(.19+.31*decay))):1
    // Start behind the strongest pick transient on a hammer-on.
    let transient=legato?.25:glide?.54:1,level=1,cursor=legato?138:0,sustain=1
    for(let j=0;j<len;j++,cursor+=speed){
      if(j<glideFrames){
        const t=j/glideFrames
        cursor+=speed*startRatio*(1-t)*(1-t)*(1+2*t)
      }
      if(cursor>=end){cursor-=width;sustain*=drop}
      let y=sample(x,cursor)
      if(cursor>end-blend){
        const ph=(cursor-end+blend)/blend,w=ph*ph*(3-2*ph)
        y+=w*(drop*sample(x,cursor-width)-y)
      }
      y=rumble.tick(y*sustain)
      const natural=air.tick(pick.tick(hollow.tick(root.tick(y))))
      // The attack path is filtered before the soft knee. Keep the body
      // at unity and let the wood and pick recede as the string settles.
      const detail=presence.tick(natural)
      const bite=cab.tick(Math.tanh(2.6*detail))
      const signal=natural+(.017+.063*brightness*transient)*bite
      const point=Math.min(1,j/attack,(len-1-j)/release)
      row[a+j]+=signal*gain*level*point*point*(3-2*point)
      transient*=roll
      level*=damp
    }
  }
  return row
}
