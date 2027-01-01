// The sample headers store root, tuning error (tenths of a cent),
// sustain loop point and the measured decay ratio at that point.
import {Filter} from './filters.js'
const frames=18000,stride=frames+4,blend=1560
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x)
const rnd=x=>{const a=Math.sin(x*71.317+1.8)*67213.321;return a-Math.floor(a)}
const semitones=x=>2**(x/12)
function at(x,p){
  const i=p|0,t=p-i,a=x[i-1],b=x[i],c=x[i+1],d=x[i+2]
  return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
}
function string(out,first,end,rate,bank,idx,e,gesture){
  const {steel,blue,key,dice,release,shift}=gesture
  const n=idx*stride,root=bank[n],offset=bank[n+1]*.001
  const span=frames-bank[n+2],loss=bank[n+3]/30000
  const wave=bank.subarray(n+4,n+stride)
  const len=end-first
  if(len<=2)return
  const touch=e.velocity
  const slide=!!e.slide,soft=e.legato||slide
  const speed=24000/rate*semitones(key-root-offset+.032*(dice-.5))
  // A legato change takes its attack from the already vibrating string.
  // Move the prior note up to the new fret just before a slide lands.
  let pos=soft?Math.floor(950+dice*590):1
  const attack=Math.max(2,rate*(soft?.007:steel?.00056:.00036))
  const off=Math.min(len*.46,release*rate)
  const connection=soft?(steel?.96:.91):1
  let level=connection*(steel?.49:blue?.48:.44)*touch/32768
  const decay=Math.exp(-(steel?.13:blue?.075:.055)/rate)
  const fade=loss**(steel?.90:blue?.71:.61)
  const wobble=e.vibrato?(blue?.24:.175)*(.78+.39*dice):0
  const cycle=2*Math.PI*(blue?4.6+dice:5.25+dice*.79)
  const bend=e.bend||0
  const rise=Math.min(len*.44,rate*(blue?.15+.068*dice:.118+.05*dice))
  const wait=rate*(.027+.021*dice)
  const vibStart=bend?rise+wait+.024*rate:Math.min(.20*rate,.36*len)
  const move=shift?Math.min(.35*len,.069*rate):0
  // Only the first few milliseconds sharpen under a harder pick.
  let tension=soft?0:(steel?.0014:.0034)*touch
  const settle=Math.exp(-1/(.028*rate))
  const lp=new Filter(rate,'lp',soft?3480:steel?8790:blue?5350:6620,.68)
  const weight=key<62&&idx%3!==2?new Filter(rate,'peak',440*semitones(key-69),2.05,2.7):null
  const palm=e.muted?new Filter(rate,'lp',690,.66):null
  const damp=Math.exp(-1/(.13*rate)),choke=Math.exp(-1/(.047*rate))
  let low=1,high=1
  // Calculate the smooth pitch trajectory at a 16-sample control rate
  // and interpolate the increment, keeping the sample position continuous.
  const pitch=j=>{
    let p=0
    if(bend){
      const t=(j-wait)/rise
      p=bend*smooth(t)+.065*Math.exp(-((t-1.05)**2)/.058)
    }
    if(wobble&&j>vibStart){
      const t=(j-vibStart)/rate,phase=t*cycle
      p+=wobble*smooth(t/.128)*(.18+.82*Math.sin(phase+.23*Math.sin(.54*phase)))*(.93+.07*Math.sin(phase*.36))
    }
    if(shift&&j>len-move)p+=shift*smooth((j-len+move)/move)
    return speed*semitones(p)
  }
  let inc=pitch(0),step=0
  for(let j=0;j<len;j++){
    if(!(j&15))step=(pitch(j+16)-inc)/16
    let sample=at(wave,pos)
    if(pos>frames-blend){
      const f=smooth((pos-frames+blend)/blend)
      sample+=f*(fade*at(wave,pos-span)-sample)
    }
    let v=lp.tick(sample)
    if(weight)v=weight.tick(v)
    if(palm){
      const body=palm.tick(v)
      v=body*low+(v-body)*high;low*=damp;high*=choke
    }
    const edge=smooth(Math.min(j/attack,(len-1-j)/off))
    out[first+j]+=v*level*edge
    pos+=inc*(1+tension);inc+=step;tension*=settle
    if(pos>=frames-2){pos-=span;level*=fade}
    level*=decay
  }
}

export function pickups(line,bank,rate,beat,offset,count,idea){
  const out=new Float32Array(count)
  const {events,tuning}=line
  const steel=idea.style==='acoustic',blue=idea.style==='blues'
  const alternates=new Uint8Array(14),fret=e=>tuning[e.notes[0].s]+e.notes[0].f
  const starts=events.map((e,i)=>{
    const delay=e.at%4===0?0:(blue?.007:0)+(rnd(i+idea.seed)-.48)*(steel?.009:.007)
    return Math.max(0,Math.round(rate*(e.at*beat+delay))-offset)
  })
  for(const [i,e] of events.entries()){
    const key=fret(e),next=events[i+1],first=starts[i]
    const connected=next&&!e.muted&&Math.abs(next.at-e.at-e.len)<.001
    const across=connected&&e.notes[0].s!==next.notes[0].s
    const legato=connected&&(next.legato||next.slide)
    const shift=connected&&next.slide&&!across?fret(next)-key:0
    const release=e.muted?.034:legato?.011:across&&steel?.138:connected?.018:steel?.167:.070
    let stop=connected?starts[i+1]+Math.round(rate*(legato?.006:across&&steel?.118:across?.009:-.003)):
      Math.round((e.at+e.len)*beat*rate)-offset
    if(e.muted)stop=Math.min(stop,first+Math.round(.17*rate))
    let closest=0
    for(let k=1;k<14;k++){
      if(Math.abs(bank[k*3*stride]-key)<Math.abs(bank[closest*3*stride]-key))closest=k
    }
    const turn=alternates[closest]++
    const quiet=e.velocity<(blue?.82:.78)||e.legato
    const variation=quiet&&turn%3!==1?2:(turn+(idea.seed&1))%2
    const dice=rnd(i+idea.seed*.0001+key)
    string(out,first,Math.min(count,stop),rate,bank,3*closest+variation,e,
      {steel,blue,key,dice,release,shift})
  }
  return out
}
