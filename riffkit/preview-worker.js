import {renderSaved} from './preview-mix.js?v=25'
self.onmessage=({data})=>{
  try{
    const rows=renderSaved(data)
    self.postMessage({rows},rows.map(row=>row.buffer))
  }catch(error){
    self.postMessage({error:error.message||'Could not prepare this preview.'})
  }
}
