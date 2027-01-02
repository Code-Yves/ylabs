import {produce} from './lead-engine.js?v=56'
self.onmessage=async({data})=>{
  try{
    const result=await produce(data,progress=>self.postMessage({progress}))
    self.postMessage({result},result.right?[result.audio.buffer,result.right.buffer]:[result.audio.buffer])
  }catch(e){self.postMessage({error:e.message||'Could not generate this lead.'})}
}
