import {riffTiming} from './riff-groups.js?v=26'
import {packRiff,unpackRiff} from './bar-cut.js?v=22'
let open
function db(){
  if(open)return open
  const pending=new Promise((resolve,reject)=>{
    const req=indexedDB.open('RiffKit-recordings',1)
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('audio',{keyPath:'id'})
      req.result.createObjectStore('details',{keyPath:'id'})
    }
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>{
      const connection=req.result
      const forget=()=>{if(open===pending)open=null}
      connection.onclose=forget
      connection.onversionchange=()=>{forget();connection.close()}
      resolve(connection)
    }
  })
  open=pending
  pending.catch(()=>{if(open===pending)open=null})
  return pending
}
// A suspended tab or browser storage reset may invalidate a cached handle.
// Retry only transaction creation, never work which may have committed.
async function run(mode,fn,retry=true){
  const pending=db(),database=await pending
  let tx
  try{tx=database.transaction(['audio','details'],mode)}
  catch(e){
    if(!retry||e.name!=='InvalidStateError')throw e
    if(open===pending)open=null
    return run(mode,fn,false)
  }
  return new Promise((resolve,reject)=>{
    tx.onabort=()=>reject(tx.error||Error('Device storage was interrupted. Try again.'))
    tx.onerror=()=>reject(tx.error||Error('The recording could not be stored.'))
    try{
      const req=fn(tx.objectStore('audio'),tx.objectStore('details'))
      tx.oncomplete=()=>resolve(req.result)
    }catch(e){tx.abort();reject(e)}
  })
}
// Optional on-device folder backup receives completed local saves only.
let onEdit=()=>{}
export function watchEdits(fn){onEdit=fn}
function saved(info){try{onEdit(info)}catch{}}
function riffNumber(name){
  const n=Number(/^riff\s*(\d+)$/i.exec(name?.trim())?.[1])
  return Number.isSafeInteger(n)&&n>0&&n<Number.MAX_SAFE_INTEGER?n:0
}
// Suggest one past the highest numbered riff. Only move a typed
// number if a different riff already owns it.
export function availableRiffName(items,name='',id){
  const number=riffNumber(name)
  if(name&&!number)return name
  let high=0,used=false
  for(const item of items){
    if(item.song)continue
    const n=riffNumber(item.name)
    if(id!=null&&item.id===id){
      if(number&&n===number)return name
      continue
    }
    high=Math.max(high,n)
    if(n===number)used=true
  }
  return number&&!used?name:'Riff '+(high+1)
}
// Check in the same write transaction as put. A second tab or a
// save-as-copy can consume a number after the original suggestion.
function withName(d,item,write){
  if(item.song||!riffNumber(item.name))return write(item.name)
  const req=d.getAll()
  req.onsuccess=()=>write(availableRiffName(req.result,item.name,item.id))
  return req
}
// Compare both the audio revision and separately editable list metadata.
// Do the check in the same write transaction, even across browser tabs.
export function versionFor(item){
  return item?{id:item.id,date:item.date,name:item.name,tuning:item.tuning,manualTuning:!!item.manualTuning}:null
}
export function sameVersion(current,expected){
  const stamp=versionFor(current)
  return !!stamp&&!!expected&&Object.entries(versionFor(expected)).every(([k,v])=>stamp[k]===v)
}
export function projectSource(take){
  if(!take.song)return packRiff(take)
  const {raw,analysis,leadSource,...project}=take
  // Recreate the tone from the stored dry lead, just as in the editor.
  if(leadSource&&project.leadFX)project.lead=leadSource
  return project
}
export async function saveTake(take,expected=null){
  const timing=riffTiming(take)
  let chosen,conflict=false
  await run('readwrite',(a,d)=>{
    const commit=()=>withName(d,take,name=>{
      chosen=name
      a.put(projectSource({...take,name}))
      const {rate,settings,id,date}=take
      return d.put({tuning:take.tuning,manualTuning:!!take.manualTuning,timing,name,id,date,song:!!take.song,bars:take.barCut?.bars,len:take.raw.length/rate,style:settings.simpleBeat?'Simple beat':settings.style,bpm:settings.bpm||Math.round(take.analysis.bpm)})
    })
    if(!expected)return commit()
    const check=d.get(take.id)
    check.onsuccess=()=>{
      if(sameVersion(check.result,expected))commit()
      else conflict=true
    }
    return check
  })
  if(conflict)throw new DOMException('The saved recording changed in another tab.','VersionError')
  saved({id:take.id})
  return chosen
}
export const list=()=>run('readonly',(a,d)=>d.getAll())
export async function remove(id){
  await run('readwrite',(a,d)=>{d.delete(id);return a.delete(id)})
  saved({id,removed:true})
}
// Keep the edit metadata separate from the recording. Both the editor
// and the local backup hydrate those fields in the same read transaction.
export async function setTuning(id,tuning){
  if(!['E standard','Drop D'].includes(tuning))throw new Error('Invalid tuning')
  await editDetails(id,{tuning,manualTuning:true})
}
async function editDetails(id,changes){
  const found=await run('readwrite',(_,d)=>{
    const req=d.get(id)
    req.onsuccess=()=>{
      if(!req.result)return
      const entry={...req.result,...changes}
      if(!changes.name){d.put(entry);return}
      withName(d,entry,name=>{
        changes.name=name
        d.put({...entry,name})
      })
    }
    return req
  })
  if(!found)throw Error('This recording is no longer on this device.')
  saved({id})
  return changes
}
export async function renameTake(id,value){
  const name=value.trim()
  if(!name||name.length>70)throw Error('Enter a name of 1 to 70 characters.')
  return (await editDetails(id,{name})).name
}
// v21 and older only stored audio and clip boundaries. Calculate one
// missing result at a time and cache just the summary, outside the audio
// and backup records. Never overwrite a concurrent rename, save or delete.
export async function fillScore(item,load=retrieve){
  if(item.song||item.timing!==undefined)return item.timing
  const project=await load(item.id)
  if(!project||project.date!==item.date)return null
  const timing=riffTiming(project)
  try{
    await run('readwrite',(_,d)=>{
      const check=d.get(item.id)
      check.onsuccess=()=>{
        const current=check.result
        if(current?.date===item.date&&current.timing===undefined)d.put({...current,timing})
      }
      return check
    })
  }catch{} // A read-only library can still show the computed result.
  return timing
}
export const packed=id=>run('readonly',(a,d)=>{
  const audio=a.get(id),details=d.get(id)
  details.onsuccess=()=>{
    if(audio.result&&details.result?.name)audio.result.name=details.result.name
    if(audio.result&&details.result?.tuning!==undefined){
      if(details.result.manualTuning)audio.result.manualTuning=true
      if(details.result.tuning)audio.result.tuning=details.result.tuning
      else delete audio.result.tuning
    }
    // Translate the early preset name on a read copy only. The original
    // record is untouched until the musician explicitly saves an edit.
    if(audio.result?.settings?.style==='Metal')audio.result.settings.style='Heavy metal'
  }
  return audio
})
export const retrieve=id=>packed(id).then(unpackRiff)

function restoredDetails(p){
  const {name,id,rate,date,settings,analysis,song,barCut,timeCut}=p
  const len=song?song.sections.reduce((n,s)=>n+s.width*s.loops,0)*240/song.bpm:
    (barCut||timeCut)?.frames/rate||p.raw.length/rate
  return {name,id,date,tuning:p.tuning,manualTuning:!!p.manualTuning,song:!!song,bars:barCut?.bars,len,
    style:settings.simpleBeat?'Simple beat':settings.style,bpm:song?.bpm||settings.bpm||Math.round(analysis.bpm)}
}
// A restore is insert-only. An existing project can never be overwritten.
export async function insert(project,restoredFrom=null){
  const next={...restoredDetails(project),restoredFrom}
  let changed=false
  await run('readwrite',(a,d)=>{
    const check=d.get(project.id)
    check.onsuccess=()=>{
      if(check.result)return
      a.add(project);d.add(next);changed=true
    }
    return check
  })
  if(!changed)throw Error('A recording changed on this device. Try again to keep both edits.')
  return next
}
