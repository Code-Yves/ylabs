import {produce} from './lead-engine.js?v=52'
self.onmessage=async({data})=>{
  try{
    const result=await produce(data,progress=>self.postMessage({progress}))
    self.postMessage({result},[result.audio.buffer])
  }catch(e){self.postMessage({error:e.message||'Could not generate this lead.'})}
}
