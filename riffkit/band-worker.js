import {renderBand} from './band-render.js?v=53'
self.onmessage=async({data})=>{
  try{
    const result=await renderBand(data)
    const {rows,bass}=result
    self.postMessage(result,[...rows,bass?.full,bass?.low].filter(Boolean).map(x=>x.buffer))
  }catch{self.postMessage(null)}
}
