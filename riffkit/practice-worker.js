import {drumLoop} from './practice.js?v=27'

let kit
self.onmessage=({data})=>{
  if(data.kit)kit=data.kit
  const rows=drumLoop(data.bpm,kit,data.settings)
  self.postMessage(rows,rows.map(row=>row.buffer))
}
