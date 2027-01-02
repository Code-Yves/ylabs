import {render} from './drums.js?v=56'

// One editor owns this worker. Initial rendering and knob changes
// share a kit and the exact score that is currently playing.
export const roomCache={}
let kit,hits
export function retainKit(input,score){kit=input;hits=score}
export function updateRoom({data}){
  try{
    if(data.kit)retainKit(data.kit,data.hits)
    const {rate,len,tone,studio}=data
    const rows=render(hits,len,rate,kit,tone,studio,false,data,roomCache)
    self.postMessage({rows},rows.map(row=>row.buffer))
  }catch{
    self.postMessage({rows:null})
  }
}
self.onmessage=updateRoom
