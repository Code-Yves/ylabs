import {rideSections} from './production.js?v=56'
import {Filter} from './filters.js'
import {Reverb} from './effects.js?v=25'
import {ampDefault} from './compression.js'
import {guitarTone,spread,cleanChannel,driveDefaults,tones} from './amp.js?v=56'
import {partnerAmp,shapeGuitar,inputTrim,studioDouble,colourDouble,strength} from './finish.js?v=28'

// New leads are saved dry. Older projects have a printed amp tone, which
// remains available as the original source when effects are changed.
export function leadInput(raw,rate,fx={}){
  const amp=tones.some(t=>t.id===fx.amp)||fx.amp==='clean'?fx.amp:'printed'
  return {raw,rate,side:'left',amp,gain:1,...driveDefaults,compression:ampDefault,
    reverb:Math.max(0,Math.min(100,Number(fx.reverb)||0))}
}

// Each side uses the monitor amp engine. Studio Mix adds input matching,
// a complementary amp on paired takes and a finishing EQ after the amp.
function guitarPass(raw,settings,right,progress,preRoom){
  const {amp,rate,drive,depth,body,clarity,compression,reverb,gain,studioMix}=settings
  const amount=strength(settings),active=amount>0&&amp!=='dry'
  const metal=active&&!cleanChannel(amp)
  const mode=metal&&right?partnerAmp(amp):amp
  const row=guitarTone(raw,rate,gain,mode,{
    drive:metal&&right?Math.min(100,drive+2):drive,
    depth:metal&&right?Math.min(100,depth+3):depth,
    body,clarity,compression,reverb,progress,preRoom,monitorMatch:settings.monitorMatch&&!studioMix,alternate:right,inputTrim:active?inputTrim(raw,rate)**amount:1
  })
  return metal?shapeGuitar(row,rate,right,amount):row
}

function voiceSections(rows,settings){
  return rideSections(rows,settings.layout,settings.rate,strength(settings),'guitar')
}
export function processGuitars(settings,progress,cache){
  const {raw,other,rate,amp,side}=settings
  if(amp==='printed'){
    if(!settings.reverb)return [raw.slice()]
    const room=new Reverb(rate,settings.reverb)
    const row=new Float32Array(raw.length)
    for(let i=0;i<row.length;i++)row[i]=room.tick(raw[i])
    return [row]
  }
  const left=guitarPass(raw,settings,side==='right',other&&progress?v=>progress(v*.5):progress,cache?.left)
  if(side)return [left]
  if(!other&&settings.doubleTrack&&(strength(settings)||(!settings.studioMix&&amp!=='dry'))){
    return voiceSections(crossfeed(left,studioDouble(left,rate,settings.doubleVoice,cleanChannel(settings.amp)),settings),settings)
  }
  if(!other)return voiceSections(spread(left,rate,amp,settings.monitorMatch&&!settings.studioMix),settings)
  const right=guitarPass(other,settings,true,progress?v=>progress(.5+v*.5):null,cache?.right)
  return voiceSections(crossfeed(left,right,settings),settings)
}
// Narrow only the low side information of a mastered guitar pair.
// Filtering in both directions keeps the pick and the bass in time.
// The mid channel (including a mono fold-down) is unchanged below the knee.
export function focusPair(left,right,rate,amount){
  if(!amount)return
  const side=new Float32Array(left.length)
  const forward=new Filter(rate,'lp',112),reverse=new Filter(rate,'lp',112)
  for(let i=0;i<side.length;i++)side[i]=forward.tick(.5*(left[i]-right[i]))
  for(let i=side.length-1;i>=0;i--){
    const change=.69*amount*reverse.tick(side[i])
    const l=left[i]-change,r=right[i]+change
    // One gain for both channels keeps loud accents from shifting sideways.
    const peak=Math.max(Math.abs(l),Math.abs(r))
    const gain=peak>.9?(.9+.07*Math.tanh((peak-.9)/.07))/peak:1
    left[i]=l*gain;right[i]=r*gain
  }
}
function crossfeed(left,right,settings){
  const {studioMix,rate,soloSpans=[]}=settings
  const alternate=soloSpans.length?studioDouble(left,rate,settings.doubleVoice,cleanChannel(settings.amp)):null
  for(const [start,end] of soloSpans){
    const a=Math.max(0,Math.round(start*rate)),b=Math.min(left.length,Math.round(end*rate))
    for(let j=a;j<b;j++){
      const blend=Math.min(1,a?(j-a)/(.008*rate):1,b<left.length?(b-j-1)/(.008*rate):1)
      right[j]+=blend*(alternate[j]-right[j])
    }
  }
  if(settings.doubleTrack)colourDouble(right,rate,settings.doubleVoice)
  if(studioMix){
    const amount=strength(settings)
    if(!amount)return spread(left,rate,settings.amp)
    // Bring in the second guitar continuously from the normal stereo image.
    const base=amount<1?spread(left.slice(),rate,settings.amp):null
    // Match the intermediate blend to the actual recordings. A copied
    // take shares more low-frequency energy than a second performance.
    let norm=1
    if(base){
      let start=0,end=0,mixed=0
      const ref=base[1]||base[0]
      for(let i=0;i<left.length;i++){
        const a=ref[i],b=.032*left[i]+.968*right[i],v=a+(b-a)*amount
        start+=a*a;end+=b*b;mixed+=v*v
      }
      if(mixed>1e-10)norm=Math.min(1.42,Math.sqrt((start*(1-amount)+end*amount)/mixed))
    }
    for(let i=0;i<left.length;i++){
      const a=left[i],b=right[i]
      const l=base?base[0][i]:a,r=base?(base[1]||base[0])[i]:a
      left[i]=l*(1-amount)+(.978*a+.022*b)*amount
      right[i]=(r*(1-amount)+(.032*a+.968*b)*amount)*norm
    }
    focusPair(left,right,rate,amount)
    return [left,right]
  }
  for(let i=0;i<left.length;i++){
    const a=left[i],b=right[i]
    left[i]=.94*a+.06*b
    right[i]=.16*a+.84*b
  }
  return [left,right]
}
// Match the original immutable source, timing and every pre-room
// parameter. A selected bar range or rearrangement creates a new source.
const identities=new WeakMap()
let serial=0
export function roomKey(s,source){
  if(!source||s.amp==='printed'||s.amp==='dry')return null
  if(!identities.has(source))identities.set(source,++serial)
  return JSON.stringify([identities.get(source),s.rate,s.raw.length,!!s.other,s.side,
    s.amp,s.drive,s.depth,s.body,s.clarity,s.compression,s.studioMix,s.studioMix&&s.enhancement,
    s.bpm,s.grid,s.tighten,s.offset])
}
export function processCached(input,key,cache,progress){
  if(!key)return processGuitars(input,progress)
  if(key!==cache.key){
    cache.key=key
    cache.left={}
    cache.right={}
  }
  return processGuitars(input,progress,cache)
}

export async function reamp(input,progress,source){
  if(input.raw.length<input.rate||input.amp==='dry'||typeof Worker==='undefined')
    return processGuitars(input)
  // Render independent performances concurrently where device capacity allows.
  if(input.other&&navigator.hardwareConcurrency>=4){
    const {raw,other,...setup}=input
    const done=[0,0]
    const report=i=>v=>{done[i]=v;progress?.((done[0]+done[1])/2)}
    const [[left],[right]]=await Promise.all([
      background({...setup,raw,side:'left'},report(0),source),
      background({...setup,raw:other,side:'right'},report(1),source)
    ])
    return voiceSections(crossfeed(left,right,input),input)
  }
  return background(input,progress,source)
}
// Warm lanes are exclusive to a single job. Evict after inactivity and
// skip memoisation on long tracks when the device has little headroom.
const idle=new Map()
export function releaseTones(){
  for(const {timer,worker} of idle.values()){clearTimeout(timer);worker.terminate()}
  idle.clear()
}
function background(input,progress,source){
  const lane=input.side==='right'?'pair':input.side==='left'&&source===input.raw?'lead':'main'
  const budget=navigator.deviceMemory<=4?1700000:4600000
  const key=input.raw.length*(input.other?2:1)<=budget?roomKey(input,source):null
  return new Promise((resolve,reject)=>{
    let worker
    const fallback=()=>{
      worker?.terminate()
      try{resolve(processGuitars(input))}catch(error){reject(error)}
    }
    try{
      const prior=idle.get(lane)
      if(prior){clearTimeout(prior.timer);idle.delete(lane)}
      worker=prior?.worker||new Worker(new URL('tone-worker.js?v=56',import.meta.url),{type:'module'})
      worker.onmessage=({data})=>{
        if(typeof data==='number'){progress?.(data);return}
        if(!data)return fallback()
        worker.onmessage=worker.onerror=worker.onmessageerror=null
        if(key&&!idle.has(lane)){
          const timer=setTimeout(()=>{idle.delete(lane);worker.terminate()},75000)
          idle.set(lane,{timer,worker})
        }else worker.terminate()
        resolve(data)
      }
      worker.onerror=worker.onmessageerror=fallback
      worker.postMessage({input,key})
    }catch{fallback()}
  })
}
