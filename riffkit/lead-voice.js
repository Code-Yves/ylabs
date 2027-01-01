// Performance path for v2 scores. The centre is one played guitar, with
// independent early reflections and a damped, tempo-aware stereo return.
import {pickups} from './lead-pick.js?v=54'
import {Amp,Room,tones} from './amp.js?v=54'
import {Reverb} from './effects.js?v=25'
import {Filter} from './filters.js'
import {liveVoice} from './lead-writer.js?v=54'

function instrument(rate,idea){
  const {amp}=idea.fx
  const steel=amp==='acoustic',blue=amp==='combo',clean=amp==='clean'
  const heavy=!steel&&!blue&&!clean
  const mic=new Amp(rate,amp,{...liveVoice(idea),reverb:0,alternate:heavy,
    body:steel?69:64,clarity:steel?58:51})
  const bass=new Filter(rate,'hp',steel?88:blue?102:133,.75)
  const string=new Filter(rate,'lp',steel?9380:blue?3150:4280,.70)
  const warmth=new Filter(rate,'peak',steel?227:blue?426:716,.81,steel?1.35:blue?2.48:2.7)
  const nasal=new Filter(rate,'peak',steel?980:blue?2140:3010,1.58,steel?-1.62:blue?-1.86:-3.86)
  const air=new Filter(rate,'lp',steel?9840:blue?5350:clean?7540:6120,.77)
  const presence=new Filter(rate,'peak',steel?3720:blue?1180:1570,1.03,steel?1.34:blue?1.02:1.34)
  const ring=new Filter(rate,'band',steel?4210:blue?3490:4010,1.32)
  const rise=1-Math.exp(-1/(.0025*rate)),fall=1-Math.exp(-1/(.072*rate))
  const edge=new Filter(rate,'hp',1710,.69)
  let power=0
  return raw=>{
    const neck=string.tick(raw)
    const touch=steel?raw:blue?.88*neck+.12*raw:.69*neck+.31*raw
    const cabinet=mic.tick(touch*(heavy?.66:steel?.83:.96))
    // Retain the pick in parallel. Don't run the string's full high end
    // back around the cabinet. Control only the harshness of loud attacks.
    const detail=heavy?.21*neck+.053*edge.tick(touch):steel?.108*edge.tick(raw):.14*neck
    const y=air.tick(nasal.tick(presence.tick(warmth.tick(bass.tick(cabinet+detail)))))
    const band=ring.tick(y)
    power+=(band*band-power)*(band*band>power?rise:fall)
    return y-band*(steel?.24:.33)*power/(power+.00165)
  }
}
function space(rate,beat,idea){
  const {amp,reverb}=idea.fx
  const steel=amp==='acoustic',blue=amp==='combo'
  const amount=Math.sqrt(reverb*.01)
  const room=new Room(rate),verb=new Reverb(rate,reverb)
  const hp=new Filter(rate,'hp',steel?270:350,.74)
  const lp=new Filter(rate,'lp',steel?5160:blue?2980:3300,.76)
  const delayA=new Float32Array(Math.round(rate*(steel?.023:blue?.102:beat*.75)))
  const delayB=new Float32Array(Math.round(rate*(steel?.039:blue?.157:beat)))
  const repeat=steel?.10:blue?.14:.32
  const depth=amount*(steel?.18:blue?.29:.38)
  const width=amount*(steel?.82:blue?.5:.63)
  let a=0,b=0,side=0
  return {
    tick(x){
      if(!reverb)return x
      const l=delayA[a],r=delayB[b]
      const send=lp.tick(hp.tick(x))
      delayA[a]=send+r*repeat
      delayB[b]=send+l*repeat*.76
      if(++a===delayA.length)a=0
      if(++b===delayB.length)b=0
      const body=verb.tick(x+.56*depth*(l+r))
      side=room.tick(body)*width+.44*depth*(l-r)
      return body
    },
    side:()=>side
  }
}

export function renderPerformance(line,rate,bpm,frames,idea,bank,progress=()=>{}){
  const {amp,reverb}=idea.fx
  if(!bank||bank.length<14*3*18004)throw Error('Guitar samples did not load. Check your connection and retry.')
  if(!(['clean','combo','acoustic'].includes(amp)||tones.some(t=>t.id===amp))||
     !Number.isFinite(reverb)||reverb<0||reverb>100)throw Error('Choose a lead tone.')
  const {events}=line
  const audio=new Float32Array(frames)
  if(!events.length)return {audio}
  const beat=60/bpm,bar=beat*rate*4
  const offset=Math.round(Math.floor(events[0].at/4)*bar)
  const last=events.at(-1)
  const end=Math.min(frames,Math.round(Math.ceil((last.at+last.len-.00001)/4)*bar))
  const count=end-offset
  if(count<=0)throw Error('No lead in this section.')
  const dry=pickups(line,bank,rate,beat,offset,count,idea)
  progress(.24)
  const play=instrument(rate,idea),field=space(rate,beat,idea)
  const right=reverb?new Float32Array(frames):null
  const window=Math.round(rate*.118),blocks=[]
  let peak=0,power=0
  for(let i=0;i<count;i++){
    if(!(i&131071))progress(.24+.67*i/count)
    const y=field.tick(play(dry[i])),side=field.side()
    audio[offset+i]=y+side
    if(right)right[offset+i]=y-side
    power+=y*y+side*side
    if((i+1)%window===0||i===count-1){
      const rms=Math.sqrt(power/window)
      blocks.push(rms);peak=Math.max(peak,rms);power=0
    }
  }
  if(!Number.isFinite(peak)||peak<.00001)throw Error('The lead came out silent. Try another tone.')
  const active=blocks.filter(x=>x>.16*peak).sort((a,b)=>a-b)
  const target=amp==='combo'?.161:amp==='acoustic'?.155:.165
  const gain=Math.min(9,target/active[Math.floor(active.length*.66)])
  for(let i=offset;i<end;i++){
    const peak=Math.max(Math.abs(audio[i]),Math.abs(right?.[i]||0))*gain
    const safety=peak>.63?(.63+.28*Math.tanh((peak-.63)/.28))/peak:1
    const level=gain*safety*Math.min(1,(end-1-i)/(.038*rate))
    audio[i]*=level
    if(right)right[i]*=level
  }
  progress(.99)
  return {audio,right}
}
