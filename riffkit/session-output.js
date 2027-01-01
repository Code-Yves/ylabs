import {route} from './output.js?v=54'

// Only carry a deliberate output choice within this tab. Never persist
// device identifiers in a project, a backup or across browser sessions.
const key='riffkit-listening-route'
export function chosenOutput(){
  try{return sessionStorage.getItem(key)||''}catch{return ''}
}
export function rememberOutput(id){
  try{
    if(id&&typeof id==='string'&&id!=='default')sessionStorage.setItem(key,id)
    else sessionStorage.removeItem(key)
  }catch{}
}
export function followOutput(sound,notify,initial=chosenOutput()){
  let routeId=initial,started
  sound.prepareOutput=async ctx=>{
    if(started?.ctx===ctx)return started.pending
    const id=routeId
    const pending=(async()=>{
      if(!id||id===ctx.sinkId)return
      try{await route(ctx,id)}
      catch{
        routeId=''
        rememberOutput('')
        notify('Selected output unavailable. Check the system output before monitoring.')
      }
    })()
    started={ctx,pending}
    return pending
  }
  return id=>{routeId=id;rememberOutput(id)}
}
