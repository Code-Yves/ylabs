import {render} from './drums.js?v=28'

// Render from the existing hit list so a kit or room change cannot
// re-arrange a section, or alter the timing of any of the saved riffs.
self.onmessage=({data})=>{
  try{
    const {hits,rate,len,kit,tone,studio}=data
    const rows=render(hits,len,rate,kit,tone,studio,false,data)
    self.postMessage({rows},rows.map(row=>row.buffer))
  }catch{
    self.postMessage({rows:null})
  }
}
