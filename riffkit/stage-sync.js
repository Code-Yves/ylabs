import {checkTab,downsample} from './stage-follow.js?v=48'
export {checkTab}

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
  events.push({at:time*scale,len:Math.min(e.seconds,duration-time)*scale,notes:e.notes,muted:!!e.muted,weak:e.weak})
 }
 events.sort((a,b)=>a.at-b.at)
 for(let k=0;k+1<events.length;k++)events[k].len=Math.min(events[k].len,events[k+1].at-events[k].at)
 const ticks=[]
 let section=0,count=0
 for(const t of result.pulses){
  if(result.sections[section+1]?.start<=t){section++;count=0}
  const time=t+shift(section)
  if(time>=0&&time<duration)ticks.push({at:time*scale,count:count%4})
  count++
 }
 ticks.sort((a,b)=>a.at-b.at)
 return {events,ticks}
}
