import {processCached} from './reamp.js?v=56'
const memo={}
self.onmessage=({data:{input,key}})=>{
  const rows=processCached(input,key,memo,value=>self.postMessage(value))
  self.postMessage(rows,rows.map(row=>row.buffer))
}
