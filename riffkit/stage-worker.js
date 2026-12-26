import {band,loadGuitar} from './stage-band.js?v=31'
import {secondTake} from './stage-guitar.js?v=31'
import {loadKit} from './drums.js?v=28'
import {loadBass} from './bass.js?v=28'

// Split the two neural amps between CPU cores. Older browsers without
// nested workers run the identical right take locally.
let other,serial=false
const pending=new Map()
function parallel(id,args){
  if(serial)return null
  try{
    if(!other){
      other=new Worker(new URL('stage-worker.js?v=31',import.meta.url),{type:'module'})
      other.onmessage=({data:{id,track}})=>{
        pending.get(id)?.(track)
        pending.delete(id)
      }
      other.onerror=e=>{
        e.preventDefault()
        serial=true
        other.terminate()
        for(const resolve of pending.values())resolve(null)
        pending.clear()
      }
    }
    other.postMessage({id,side:args})
    return new Promise(resolve=>pending.set(id,resolve))
  }catch{serial=true;return null}
}

let waiting,latest
const cache={}
self.onmessage=({data})=>{
  if(data.side){
    const {segment,beat,frames,rate,c,pcm}=data.side
    const track=secondTake(segment,beat,frames,rate,c,pcm)
    self.postMessage({id:data.id,track},[track.buffer])
    return
  }
  latest=data.id
  clearTimeout(waiting)
  waiting=setTimeout(()=>prepare(data),60)
}
async function prepare(data){
  const id=data.id
  try{
    const [kit,bank,pickups]=await Promise.all([loadKit(),loadBass(),loadGuitar()])
    if(id!==latest)return
    const result=await band(data,kit,bank,pickups,cache,args=>parallel(id,args))
    if(id!==latest)return
    const {drums,bass,guide,guideR,click}=result
    self.postMessage({id,result},[...drums,bass,guide,guideR,click].map(row=>row.buffer))
  }catch(e){self.postMessage({id,error:e.message})}
}
