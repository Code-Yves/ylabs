import {drumLoop} from './practice.js?v=56'

let kit
const memo={}
self.onmessage=({data})=>{
  if(data.kit)kit=data.kit
  const rows=drumLoop(data.bpm,kit,data.settings,44100,memo)
  self.postMessage(rows,rows.map(row=>row.buffer))
}
