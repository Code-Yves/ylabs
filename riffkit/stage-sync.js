import {checkTab as checkPatterns,downsample} from './stage-follow.js?v=48'

// A timed guide describes one already-trimmed recording. Each event is
// [attack seconds, hold seconds, [[string, fret], ...], optional technique].
// A string index of zero is the lowest string in standard tuning.
export const isTimed=tab=>tab?.format==='riffkit-timed-v1'
export function checkTab(tab,song){
 if(!isTimed(tab))return checkPatterns(tab)
 const invalid=()=>{throw Error('Invalid timed rhythm guide. Choose the original JSON file.')}
 const between=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max
 const list=(v,max)=>Array.isArray(v)&&v.length>0&&v.length<=max
 const {duration,bpm,sections,beats,events,firstBeat=0}=tab
 if(!between(duration,.1,3600)||!between(bpm,36,280)||!Number.isInteger(firstBeat)||!between(firstBeat,0,3)
    ||!list(sections,64)||!list(beats,10000)||!list(events,10000))invalid()
 const ordered=(time,prev)=>between(time,0,duration)&&time<duration&&time>prev
 let prev=-1
 for(const row of sections){
  if(!list(row,2)||typeof row[0]!=='string'||!row[0].trim()||row[0].length>48||!ordered(row[1],prev))invalid()
  prev=row[1]
 }
 if(sections[0][1]!==0)invalid()
 prev=-1
 for(const time of beats){
  if(!ordered(time,prev)||time-prev<.1)invalid()
  prev=time
 }
 prev=-1
 for(const row of events){
  if(!list(row,4))invalid()
  const [time,length,chord,mark]=row
  if(!ordered(time,prev)||time-prev<.025||!between(length,.001,duration)||time+length>duration+.001||!list(chord,6))invalid()
  const used=new Set()
  for(const pair of chord){
   if(!list(pair,2)||!Number.isInteger(pair[0])||!between(pair[0],0,5)||used.has(pair[0])
      ||!Number.isInteger(pair[1])||!between(pair[1],0,24))invalid()
   used.add(pair[0])
  }
  if(mark!==undefined&&mark!=='PM'&&mark!=='~'){
   if(typeof mark!=='string'||!/^([0-9]|1[0-9]|2[0-4])?\/$/.test(mark)||chord.length!==1
      ||Number(mark.slice(0,-1))>=chord[0][1])invalid()
  }
  prev=time
 }
 // The exported guitar WAV is the original 44.1 kHz stereo PCM plus its header.
 const length=song?.stems?.guitar?.size/176400||song?.duration
 if(song&&(!Number.isFinite(length)||Math.abs(length-duration)>.08)){
  throw Error('This guide needs the '+duration.toFixed(2)+' second cut. Choose that recording in Songs.')
 }
 return tab
}

function timedGuide(tab){
 const sections=tab.sections.map(([name,start])=>({name,start}))
 let section=0
 const events=tab.events.map(([start,seconds,chord,mark])=>{
  while(sections[section+1]?.start<=start)section++
  return {start,seconds,section,notes:chord.map(([s,f])=>({s,f})),weak:false,
   muted:mark==='PM',vibrato:mark==='~',slide:mark?.endsWith('/')?mark:undefined}
 })
 return {sections,events,source:'timed',drop:false,total:events.length,pulses:tab.beats,firstBeat:tab.firstBeat||0}
}

// Keep analysis separate from the user's original take, mix and tab. An interrupted
// pass can never replace a recording or require another round of stem separation.
function cache(id,value){
 return new Promise((resolve,reject)=>{
  const open=indexedDB.open('riffkit-follow',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('guides')
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
   const db=open.result
   try{
    const tx=db.transaction('guides',value===undefined?'readonly':'readwrite')
    const store=tx.objectStore('guides')
    const request=value===undefined?store.get(id):value===null?store.delete(id):store.put(value,id)
    tx.oncomplete=()=>resolve(request.result)
    tx.onabort=()=>reject(tx.error)
   }catch(e){reject(e)}finally{db.close()}
  }
 })
}
export function invalidate(id){return cache(id,null).catch(()=>{})}

export async function followRecording(song,audio,chart,tuning,signal,notify){
 signal.throwIfAborted()
 if(isTimed(chart))return timedGuide(checkTab(chart,song))
 const blob=song.stems?.guitar
 const source=blob?'guitar':'mix'
 const signature=JSON.stringify([chart?.excerpt===true?48:46,source,song.created,song.duration,blob?.size,song.wav?.size,song.beats?.length,chart,tuning])
 const cached=await cache(song.id).catch(()=>null)
 if(cached?.signature===signature)return cached.result
 signal.throwIfAborted()
 if(!chart&&!blob)return {events:[],sections:[],pulses:[],total:0,drop:false,source}
 const result=await new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./stage-follow.js?v=48',import.meta.url),{type:'module'})
  function stop(){worker.terminate();signal.removeEventListener('abort',abort)}
  function abort(){stop();reject(signal.reason)}
  signal.addEventListener('abort',abort,{once:true})
  worker.onerror=e=>{e.preventDefault();stop();reject(Error('The note matcher could not start. Reload Stage and try again.'))}
  worker.onmessage=({data})=>{
   if(data.progress!==undefined){notify(data.progress);return}
   stop()
   if(data.error)reject(Error(data.error))
   else resolve({...data.result,source})
  }
  try{
   let channels
   if(!blob){
    const b=audio.mix
    channels=downsample(b.getChannelData(0),b.getChannelData(b.numberOfChannels>1?1:0))
   }
   worker.postMessage({blob,chart,channels,tuning,beats:song.beats||[]},channels?.map(c=>c.buffer)||[])
  }catch(e){stop();reject(e)}
 })
 signal.throwIfAborted()
 await cache(song.id,{signature,result}).catch(()=>{})
 return result
}

export function mappedGuide(result,offsets,bpm,duration,strict){
 const scale=bpm/60
 const shift=section=>((+offsets.all||0)+(+offsets['s'+section]||0))/1000
 const events=[]
 for(const e of result.events){
  if(e.weak&&strict)continue
  const time=e.start+shift(e.section)
  if(time<0||time>=duration)continue
  events.push({at:time*scale,len:Math.min(e.seconds,duration-time)*scale,notes:e.notes,muted:!!e.muted,weak:e.weak,
   slide:e.slide,vibrato:e.vibrato})
 }
 events.sort((a,b)=>a.at-b.at)
 for(let k=0;k+1<events.length;k++)events[k].len=Math.min(events[k].len,events[k+1].at-events[k].at)
 const ticks=[]
 let section=0,count=result.firstBeat||0
 for(const t of result.pulses){
  while(result.sections[section+1]?.start<=t){section++;if(result.source!=='timed')count=0}
  const time=t+shift(section)
  if(time>=0&&time<duration)ticks.push({at:time*scale,count:count%4})
  count++
 }
 ticks.sort((a,b)=>a.at-b.at)
 return {events,ticks}
}
