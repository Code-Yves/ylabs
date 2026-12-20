import {analyzeSession} from './song.js?v=22'
self.onmessage=({data:{track,rate,options}})=>{
  try{self.postMessage({result:analyzeSession(track,rate,options)})}
  catch(e){self.postMessage({error:e.message})}
}
