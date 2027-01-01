// Isolated performances for the lead instrument. Each bank is mono 24 kHz
// PCM16 with a small, length-prefixed JSON table of measured note properties.
// "linked" means the previous entry led into this one in the same take.
import {Filter} from './filters.js'
const rateIn=24000
const ease=x=>x<0?0:x>1?1:x*x*(3-2*x)
const random=x=>{const a=Math.sin(x*71.317+1.8)*67213.321;return a-Math.floor(a)}
const ratio=x=>2**(x/12)
const error='Lead samples unavailable. Check your connection and try again.'
export const soundFamily=amp=>amp==='acoustic'?'acoustic':amp==='combo'||amp==='clean'?'blues':'metal'
export function readTakes(buffer,family){
  const bytes=new DataView(buffer).getUint32(0,true)
  if(!bytes||bytes>65536||bytes%2)throw Error(error)
  const table=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,bytes)))
  let pos=4+bytes
  const clips=table.map(([size,pitch,alt,linked,motion,rms,tail],index)=>{
    if(size<2400||pitch<38||pitch>100||pos+size*2>buffer.byteLength)throw Error(error)
    const wave=new Int16Array(buffer,pos,size)
    pos+=2*size
    return {index,wave,pitch,alt,linked,motion,rms,tail,length:size/rateIn}
  })
  if(pos!==buffer.byteLength||clips.length<15)throw Error(error)
  return {family,clips}
}
export async function loadTakes(amp){
  const family=soundFamily(amp)
  const r=await fetch(new URL('./kit/lead-'+family+'.pcm?v=55',import.meta.url))
  if(!r.ok)throw Error(error)
  return readTakes(await r.arrayBuffer(),family)
}
const key=(note,tuning)=>tuning[note.notes[0].s]+note.notes[0].f
const joins=(a,b)=>!!b&&!a.muted&&Math.abs(a.at+a.len-b.at)<.002
// Optimise a whole phrase together. Prefer intact successive articulations
// when the player's intervals match the score. Avoid the same attack twice,
// and avoid pulling a short pluck unnaturally far up or down the fretboard.
export function cast(line,bank,beat,seed,clean=false){
  const {events,tuning}=line,{clips,family}=bank
  const steel=family==='acoustic'
  let prev=[]
  for(let i=0;i<events.length;i++){
    const e=events[i],before=events[i-1],peak=key(e,tuning)+(e.bend||0)
    const connected=before&&joins(before,e),span=e.muted?.14:e.len*beat
    const candidates=clips.map(c=>{
      const diff=peak-c.pitch,shift=Math.abs(diff)
      const length=c.length/ratio(diff)
      const short=Math.max(0,span*.99-length)/span
      const over=Math.max(0,length-span)/span
      // Leave headroom for slides without hiding the next pick.
      const sustain=(span>.39&&c.motion>.13&&e.vibrato)?-.85:0
      const wantSoft=!!(e.legato||e.slide)
      const weight=.46*shift+.107*shift**2+10*short+7*short**2+
        .49*Math.log1p(over)+sustain+Math.abs(peak-Math.round(c.pitch))*.085+
        (c.linked?wantSoft?-.60:.16:0)+(c.rms<68&&!steel?.57:0)+
        (clean&&c.alt?1.4:0)+random((seed>>>0)*.00031+i*7.87+c.index*19.6)*1.38
      return {clip:c,diff,weight,score:Infinity,prev:null}
    }).sort((a,b)=>a.weight-b.weight).slice(0,12)
    for(const option of candidates){
      if(!prev.length){option.score=option.weight;continue}
      for(const last of prev){
        const x=option.clip,y=last.clip
        const match=connected&&x.linked&&x.index===y.index+1&&x.alt===y.alt
        const movement=Math.abs(option.diff-last.diff)
        const bonus=match?Math.max(0,3.5-1.21*movement):0
        const repeat=x===y?4.6:last.prev?.clip===x?1.36:0
        const cost=option.weight+last.score+repeat-bonus+(x.alt!==y.alt&&connected?.65:0)
        if(cost<option.score){option.prev=last;option.score=cost;option.matched=match&&movement<1.25}
      }
    }
    prev=candidates
  }
  const path=[]
  let last=prev.sort((a,b)=>a.score-b.score)[0]
  while(last){path.push(last);last=last.prev}
  return path.reverse()
}

function read(x,p){
  const i=p|0,t=p-i,a=x[i-1],b=x[i],c=x[i+1],d=x[i+2]
  return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
}
// Most notes use their own entire decay. For a slow tempo or a long hold,
// find a phase-aligned stretch of ringing string away from the pick attack.
// Match by normalised correlation and crossfade at the measured level.
function extend(c){
  if(c.extension)return c.extension
  const x=c.wave
  const stop=Math.max(Math.floor(x.length*.71),Math.min(x.length-16,c.tail+192))
  const blend=Math.min(930,Math.floor(stop*.155)),start=stop-blend
  const lower=Math.floor(Math.max(1030,stop*.30)),upper=Math.floor(stop*.73)-blend
  let best=-Infinity,span=0,loss=1
  let endPower=0
  for(let k=0;k<blend;k+=4)endPower+=x[start+k]**2
  // Search a small number of cycles around the middle of the held sound.
  const mid=Math.floor((lower+upper)*.5)
  for(let i=Math.max(lower,mid-360);i<Math.min(upper,mid+360);i++){
    let cross=0,power=0
    for(let k=0;k<blend;k+=4){
      const v=x[i+k];cross+=x[start+k]*v;power+=v*v
    }
    const score=cross/Math.sqrt(1+power*endPower)
    if(score>best){
      best=score;span=start-i;loss=Math.min(.994,Math.max(.74,Math.sqrt((1+endPower)/(1+power))))
    }
  }
  if(!span)span=Math.floor(.39*stop)
  return c.extension={stop,blend,span,loss}
}
// Uneven bend curves keep the initial finger push separate from the slower
// approach and release. The vibrato and pick envelope are in the source.
const bends=[
  [0,0,.019,.11,.28,.55,.78,.92,1.015,1.026,1.01,1],
  [0,.032,.154,.315,.48,.72,.861,.935,.99,1.009,1,1],
  [0,.03,.096,.25,.43,.49,.64,.892,.99,1.033,1.02,1]
]
function bendAt(t,curve){
  if(t<=0)return 0
  if(t>=1)return 1
  const p=t*(curve.length-1),i=p|0
  return curve[i]+(curve[i+1]-curve[i])*(p-i)
}
function playNote(out,rate,start,end,e,voice,steel,blue,dice,glide,linked,connected,release){
  const n=end-start
  if(n<4)return
  const c=voice.clip,x=c.wave,soft=e.legato||e.slide
  const bend=e.bend||0
  const speed=rateIn/rate*ratio(voice.diff)
  const rise=Math.min(.61*n,rate*(blue?.205:.129)*(.83+dice*.42))
  const delay=Math.min(.057*n,rate*(.018+dice*.019))
  const curve=bends[Math.floor(dice*3)]
  const shift=glide?Math.min(.36*n,rate*(.051+dice*.031)):0
  const sustain=e.vibrato&&c.motion<.105&&n>.32*rate
  const pressure=sustain?Math.min(.16,Math.max(.04,.17-c.motion)):0
  const phase=(blue?4.75:5.65)+dice*.65
  const wobbleAfter=Math.max(delay+rise,Math.min(rate*.20,n*.38))
  const tailBend=!connected&&!steel&&!e.muted?Math.min(.12*n,rate*.046):0
  const pitch=j=>{
    let v=bend?bend*(bendAt((j-delay)/rise,curve)-1):0
    if(shift&&j>n-shift)v+=glide*ease((j-n+shift)/shift)
    if(pressure&&j>wobbleAfter){
      const t=(j-wobbleAfter)/rate,z=2*Math.PI*t*phase
      v+=pressure*ease(t/.13)*Math.sin(z+.31*Math.sin(1.44*z))
    }
    if(tailBend&&j>n-tailBend)v-=(.14+.13*dice)*ease((j-n+tailBend)/tailBend)
    return speed*ratio(v)
  }
  const skip=soft&&!voice.matched?Math.min(.18*x.length,rateIn*.026):0
  let p=1+skip,inc=pitch(0),step=0
  const edge=Math.min(n*.28,rate*(soft&&!voice.matched?.010:c.linked?.0046:.0018))
  const off=Math.min(n*.56,release*rate)
  const extension=(skip+speed*n*1.22>=x.length-8)?extend(c):null
  // When the recorded decay already fits, play it straight through.
  const useTail=extension&&skip+speed*n*(glide>0?1.12:1.016)>x.length-5
  const muted=e.muted?new Filter(rate,'lp',930,.64):null
  const soften=soft&&!voice.matched?new Filter(rate,'lp',steel?5700:3560,.71):null
  const damp=Math.exp(-1/(.107*rate)),short=Math.exp(-1/(.037*rate))
  let body=1,high=1
  const width=steel?.87:blue?.76:.68
  let level=(1+width*(e.velocity-1))*(soft?.926:1)/32768
  level*=Math.min(1.15,Math.max(.91,(steel?111:blue?125:144)/(c.rms||105)))
  const stop=useTail?extension.stop:x.length-3
  for(let j=0;j<n;j++){
    if(!(j&15))step=(pitch(j+16)-inc)/16
    if(p>=stop){
      if(!useTail)break
      p-=extension.span
      level*=extension.loss
    }
    let v=read(x,p)
    if(useTail&&p>stop-extension.blend){
      const f=ease((p-stop+extension.blend)/extension.blend)
      v+=f*(extension.loss*read(x,p-extension.span)-v)
    }
    if(muted){
      const low=muted.tick(v);v=body*low+high*(v-low);body*=damp;high*=short
    }
    if(soften)v=soften.tick(v)
    const attack=ease(j/edge)
    const fade=ease((n-1-j)/off)
    const env=linked?Math.sqrt(attack):attack
    out[start+j]+=v*level*env*(connected?Math.sqrt(fade):fade)
    inc+=step;p+=inc
  }
}

export function pickups(line,bank,rate,beat,offset,count,idea){
  const {events,tuning}=line
  const steel=bank.family==='acoustic',blue=bank.family==='blues'
  const path=cast(line,bank,beat,idea.seed,idea.fx.amp==='clean')
  const out=new Float32Array(count)
  const starts=events.map((e,i)=>{
    const bias=blue?.008:steel?.001:-.001
    const delay=e.at%4===0?0:bias+(random(idea.seed+i*1.71)-.5)*(blue?.014:.009)
    return Math.min(count,Math.max(0,Math.round(rate*(e.at*beat+delay))-offset))
  })
  for(let i=0;i<events.length;i++){
    const e=events[i],next=events[i+1],first=starts[i],connected=joins(e,next)
    const across=connected&&e.notes[0].s!==next.notes[0].s
    const glide=connected&&!across&&next.slide?key(next,tuning)-key(e,tuning):0
    const legato=connected&&(next.slide||next.legato||path[i+1].matched)
    const release=e.muted?.040:legato?.015:connected?(across&&steel?.098:.019):steel?.204:blue?.108:.084
    const onset=connected?starts[i+1]:Math.round(rate*(e.at+e.len)*beat)-offset
    const overlap=legato?.009:connected?(across&&steel?.082:.009):0
    let stop=onset+Math.floor(overlap*rate)
    if(e.muted)stop=Math.min(stop,first+Math.round(.163*rate))
    playNote(out,rate,first,Math.min(stop,count),e,path[i],steel,blue,
      random(i+idea.seed*.0001+path[i].clip.index*7.1),glide,i&&joins(events[i-1],e),connected,release)
  }
  return out
}
