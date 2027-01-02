import {renderBand} from './band-render.js?v=56'
import {roomCache,retainKit,updateRoom} from './drum-worker.js?v=56'
self.onmessage=async({data})=>{
  if(data.remix)return updateRoom({data})
  try{
    const result=await renderBand(data,undefined,roomCache)
    const {hits,rows,bass}=result
    retainKit(data.kit,hits)
    self.postMessage(result,[...rows,bass?.full,bass?.low].filter(Boolean).map(x=>x.buffer))
  }catch{self.postMessage(null)}
}
