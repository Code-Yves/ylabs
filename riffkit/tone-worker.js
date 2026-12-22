import {processGuitars} from './reamp.js?v=25'
self.onmessage=({data})=>{
  const rows=processGuitars(data,value=>self.postMessage(value))
  self.postMessage(rows,rows.map(row=>row.buffer))
}
