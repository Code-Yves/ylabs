import {analyze} from './pulse.js?v=22'
self.onmessage=({data:{track,rate}})=>{
  try{self.postMessage({result:analyze(track,rate)})}
  catch(e){self.postMessage({error:e.message})}
}
