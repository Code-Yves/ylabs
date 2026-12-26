import {band,loadGuitar,plucks} from './stage-band.js?v=32'
import {secondTake,leadPair} from './stage-guitar.js?v=32'
import {loadKit} from './drums.js?v=28'
import {loadBass} from './bass.js?v=28'

// Give the right rhythm take and solo amp their own lanes. Safari versions
// without nested workers can use the same renderers in the parent.
function lane(){
  let other,serial=false
  const pending=new Map()
  function stop(){
    serial=true;other?.terminate()
    for(const resolve of pending.values())resolve(null)
    pending.clear()
  }
  return (id,args)=>{
    if(serial)return null
    try{
      if(!other){
        other=new Worker(new URL('stage-worker.js?v=32',import.meta.url),{type:'module'})
        other.onmessage=({data:{id,track}})=>{
          pending.get(id)?.(track);pending.delete(id)
        }
        other.onerror=e=>{e.preventDefault();stop()}
        other.onmessageerror=stop
      }
      other.postMessage({id,side:args})
      return new Promise(resolve=>pending.set(id,resolve))
    }catch{stop();return null}
  }
}
const second=lane(),solo=lane()
let waiting,latest
const cache={}
self.onmessage=({data})=>{
  if(data.side){
    const {segment,beat,frames,rate,c,pcm,solo}=data.side
    const track=solo?leadPair(segment,beat,frames,rate,c,pcm,plucks):secondTake(segment,beat,frames,rate,c,pcm)
    self.postMessage({id:data.id,track},solo?[track.lead.buffer,track.leadR.buffer]:[track.buffer])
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
    const result=await band(data,kit,bank,pickups,cache,args=>(args.solo?solo:second)(id,args))
    if(id!==latest)return
    const {drums,bass,guide,guideR,click,lead,leadR}=result
    self.postMessage({id,result},[...drums,bass,guide,guideR,click,lead,leadR].filter(Boolean).map(row=>row.buffer))
  }catch(e){self.postMessage({id,error:e.message})}
}
