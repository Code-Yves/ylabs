// Performance path for v2 scores. The centre is one played guitar, with
// independent early reflections and a damped, tempo-aware stereo return.
import {pickups,soundFamily} from './lead-pick.js?v=55'
import {Room,tones} from './amp.js?v=56'
import {Reverb} from './effects.js?v=25'
import {Filter} from './filters.js'

// The electric sources already contain the speaker and amp. A second
// high-gain chain would flatten the picks. Shape the captured tone here
// and leave the live/recorded guitar amp and the original input unchanged.
const profiles={
  // low cut, body Hz/dB, presence Hz/dB, high cut, parallel drive
  studio:[117,695,1.8,2300,.8,7650,0],
  chug:[125,480,2.3,1570,1.1,6320,.21],
  industrial:[147,780,2.85,2560,-1.6,5350,.26],
  razor:[114,510,-.9,2950,2.1,8060,.12],
  combo:[94,421,1.0,1575,1.12,6380,.12],
  acoustic:[92,241,1.9,3090,.65,10200,0],
  clean:[82,313,-1.4,3940,2.45,9390,0]
}
function instrument(rate,idea){
  const {amp}=idea.fx
  const [cut,body,db,bite,biteDb,top,mix]=profiles[amp]||profiles.studio
  const hp=new Filter(rate,'hp',cut,.68),lp=new Filter(rate,'lp',top,.72)
  const warm=new Filter(rate,'peak',body,.87,db)
  const pick=new Filter(rate,'peak',bite,1.21,biteDb)
  const heavy=soundFamily(amp)==='metal'
  const ring=new Filter(rate,'band',heavy?3540:4210,1.37)
  const r=1-Math.exp(-1/(.0028*rate)),f=1-Math.exp(-1/(.078*rate))
  let env=0
  return raw=>{
    let x=hp.tick(raw)
    if(mix)x+=mix*(.245*Math.tanh(5*x)-x)
    const y=lp.tick(pick.tick(warm.tick(x))),edge=ring.tick(y)
    env+=(edge*edge-env)*(edge*edge>env?r:f)
    return y-(heavy?.39:.2)*edge*env/(env+.0026)
  }
}
function space(rate,beat,idea){
  const {amp,reverb}=idea.fx
  const steel=amp==='acoustic',blue=amp==='combo'||amp==='clean'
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
  if(!bank?.clips||bank.family!==soundFamily(amp))throw Error('Guitar samples did not load. Check your connection and retry.')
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
