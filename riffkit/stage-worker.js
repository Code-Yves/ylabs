import {band} from './stage-band.js?v=29'
import {loadKit} from './drums.js?v=28'
import {loadBass} from './bass.js?v=28'

let waiting,latest
self.onmessage=({data})=>{
  latest=data.id
  clearTimeout(waiting)
  waiting=setTimeout(()=>prepare(data),60)
}
async function prepare(data){
  const id=data.id
  try{
    const [kit,bank]=await Promise.all([loadKit(),loadBass()])
    if(id!==latest)return
    const result=band(data,kit,bank)
    const {drums,bass,guide,click}=result
    self.postMessage({id,result},[...drums,bass,guide,click].map(row=>row.buffer))
  }catch(e){self.postMessage({id,error:e.message})}
}
