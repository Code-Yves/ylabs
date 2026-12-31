import {rhythmTrack} from './rhythm-track.js?v=28'
import {bassEvents,bassTrack,loadBass} from './bass.js?v=28'
import {finishBass,strength} from './finish.js?v=28'
import {cleanChannel} from './amp.js?v=28'

// A song needs only its score and version to render the kit. Send a dry
// guitar to the worker only when bass detection needs its samples.
export async function renderBand({raw,analysis,rate,plan,settings,version,kit},getBass=loadBass){
  const loading=settings.autoBass?getBass().then(bank=>({bank}),error=>({error})):null
  const {hits,rows}=rhythmTrack(analysis,settings,rate,kit,strength(settings),{version})
  let bass=null,reason
  if(loading){
    const {bank,error}=await loading
    if(error)reason=error.message
    else{
      const notes=bassEvents(raw,rate,plan)
      if(notes.length){
        const row=bassTrack(raw.length,rate,notes,bank)
        bass=settings.studioMix?finishBass(row,rate,cleanChannel(settings.amp)):{full:row}
      }else reason='No clear low notes found for bass. Try a clean guitar recording.'
    }
  }
  return {hits,rows,bass,reason}
}

// A cancelled or unavailable worker leaves the synchronous renderer intact.
// Keep user audio in the editor and transfer only newly rendered tracks.
export function scheduleBand(input){
  if(typeof Worker==='undefined'||input.analysis.len<1)return null
  let worker,finish
  const result=new Promise(resolve=>{finish=resolve})
  function end(value=null){worker?.terminate();worker=null;finish(value)}
  try{
    worker=new Worker(new URL('./band-worker.js?v=53',import.meta.url),{type:'module'})
    worker.onmessage=e=>end(e.data)
    worker.onerror=e=>{e.preventDefault();end()}
    worker.onmessageerror=()=>end()
    worker.postMessage(input)
  }catch{end()}
  return {result,cancel:()=>end()}
}
