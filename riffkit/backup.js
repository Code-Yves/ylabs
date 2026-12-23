// A .riffkit backup is a sequence of self-contained project records. Each
// contains JSON edit data and the unmodified mono Float32 source. Keep the
// archive as Blob slices so large libraries never need one giant ArrayBuffer.
const magic='RIFFKIT1',HEADER=48,META_LIMIT=4*1024**2,MAX_FRAMES=192000*190
const encode=new TextEncoder(),decode=new TextDecoder('utf-8',{fatal:true})
export class BackupError extends Error{}
const valid=(v)=>{if(!v)throw new BackupError('This is not a complete RiffKit backup. Choose the original .riffkit file.')}
const array=(a,max=40000)=>Array.isArray(a)&&a.length<=max
const finite=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max
const int=(v,min,max)=>Number.isInteger(v)&&finite(v,min,max)
const tempo=n=>finite(n,35,360)
const style=s=>['Heavy metal','Thrash','Groove','Metalcore','Doom','Death metal'].includes(s)
const edge=p=>array(p,4)&&finite(p[0],-10,200)&&finite(p[1],0,1e4)
const asHex=b=>Array.from(b,n=>n.toString(16).padStart(2,'0')).join('')
const sha=async blob=>new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))

function clean(value,depth=0){
  valid(depth<20)
  if(typeof value==='number')valid(finite(value,-1e15,1e15))
  if(typeof value==='string')valid(value.length<=2048)
  if(value&&typeof value==='object'){
    for(const key in value){
      valid(!['constructor','prototype','__proto__'].includes(key))
      clean(value[key],depth+1)
    }
  }
}
function validate({id,name,date,rate,song,settings,analysis,barCut,timeCut,tuning},frames){
  if(tuning!=null)valid(typeof tuning==='string'&&tuning.length<=48)
  valid(typeof id==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(id))
  valid(typeof name==='string'&&name.trim()&&name.length<=160&&finite(date,0,1e15))
  valid(int(rate,8000,192000)&&int(frames,1,Math.min(MAX_FRAMES,rate*190)))
  valid(settings&&style(settings.style)&&(settings.bpm==null||tempo(settings.bpm)))
  if(settings.grid!=null)valid([2,3,4,6,8].includes(+settings.grid))
  if(settings.kitTone!=null)valid(['metal','arena','industrial','doom','thrash','guide'].includes(settings.kitTone))
  if(song){
    valid(!barCut&&!timeCut&&tempo(song.bpm)&&array(song.groups,256)&&song.groups.length)
    valid(song.transitions==null||['original','smooth','fills'].includes(song.transitions))
    valid(array(song.sections,512)&&song.sections.length)
    for(const g of song.groups){
      valid(int(g.bars,1,300)&&array(g.takes,512)&&int(g.choice,0,g.takes.length-1))
      valid(g.rhythm?.style==null||style(g.rhythm.style))
      for(const t of g.takes){
        valid(finite(t.start,-10,200)&&finite(t.peak,0,100)&&finite(t.rms,0,100))
        valid(t.rhythm?.style==null||style(t.rhythm.style))
        valid(array(t.attacks,300)&&t.attacks.length>=g.bars&&t.attacks.every(bar=>array(bar,2048)&&bar.every(edge)))
        valid(array(t.levels,300)&&t.levels.length>=g.bars&&t.levels.every(bar=>array(bar,32)&&bar.every(Number.isFinite)))
      }
    }
    const section=s=>{
      valid(int(s.riff,0,song.groups.length-1)&&int(s.width,1,song.groups[s.riff].bars)&&int(s.loops,1,256))
      valid(typeof s.part==='string'&&/^[\w -]{1,45}$/.test(s.part))
    }
    song.sections.forEach(section)
    if(song.hiddenParts){valid(array(song.hiddenParts,512));song.hiddenParts.forEach(section)}
    valid(song.sections.reduce((n,s)=>n+s.width*s.loops,0)*240/song.bpm<=180.001)
  }else{
    valid(tempo(analysis?.bpm)&&finite(analysis.len,0,190)&&array(analysis.peaks)&&analysis.peaks.every(edge))
    valid(!analysis.beats||(array(analysis.beats)&&analysis.beats.every(n=>finite(n,-200,400))))
    valid(!analysis.loudness||(array(analysis.loudness)&&analysis.loudness.every(Number.isFinite)))
    valid(!barCut||!timeCut)
    if(barCut)valid(tempo(barCut.bpm)&&int(barCut.bars,1,300))
    const cut=barCut||timeCut
    if(cut)valid(int(cut.start,-rate*7,frames)&&int(cut.frames,1,Math.min(MAX_FRAMES,frames+rate*7)))
  }
}
function verifyAudio(audio){
  for(let i=0;i<audio.length;i++)valid(Number.isFinite(audio[i])&&Math.abs(audio[i])<100)
}
export async function packProject(project){
  const {raw,song,lead,...rest}=project
  const audio=song?song.source:raw
  valid(audio instanceof Float32Array)
  const payload=song?{...rest,song:{...song,source:undefined}}:rest
  valid(!Object.hasOwn(payload,'leadFrames'))
  if(lead){
    valid(song&&lead instanceof Float32Array&&int(lead.length,1,payload.rate*181))
    verifyAudio(lead)
    payload.leadFrames=lead.length
  }
  if(payload.settings?.style==='Metal')payload.settings={...payload.settings,style:'Heavy metal'}
  const json=encode.encode(JSON.stringify(payload,(_,v)=>ArrayBuffer.isView(v)?Array.from(v):v))
  valid(json.length<=META_LIMIT)
  const meta=JSON.parse(decode.decode(json))
  clean(meta)
  validate(meta,audio.length)
  verifyAudio(audio)
  const header=new Uint8Array(HEADER),view=new DataView(header.buffer)
  header.set(encode.encode(magic))
  view.setUint32(8,json.length,true)
  view.setUint32(12,audio.length+(lead?.length||0),true)
  const data=new Blob(lead?[json,audio,lead]:[json,audio])
  const hash=await sha(data)
  header.set(hash,16)
  return {hash:asHex(hash),blob:new Blob([header,data],{type:'application/octet-stream'})}
}
export async function* unpackProjects(file){
  let at=0
  valid(file.size>=HEADER)
  while(at<file.size){
    const bytes=await file.slice(at,at+HEADER).arrayBuffer(),view=new DataView(bytes)
    valid(bytes.byteLength===HEADER&&decode.decode(bytes.slice(0,8))===magic)
    const len=view.getUint32(8,true),frames=view.getUint32(12,true)
    at+=HEADER
    const end=at+len+frames*4
    valid(len>0&&len<=META_LIMIT&&frames>0&&frames<=MAX_FRAMES*2&&end<=file.size)
    const hash=asHex(new Uint8Array(bytes,16))
    valid(asHex(await sha(file.slice(at,end)))===hash)
    let project
    try{project=JSON.parse(decode.decode(await file.slice(at,at+len).arrayBuffer()))}catch{valid(false)}
    clean(project)
    valid(!project.raw&&!project.fullRiff&&!project.song?.source)
    const leadFrames=project.leadFrames??0
    valid(!Object.hasOwn(project,'leadSource'))
    if(project.leadFX!=null){
      valid(leadFrames&&['printed','clean','chug','studio','industrial','razor'].includes(project.leadFX.amp))
      valid(finite(project.leadFX.reverb,0,100))
    }
    valid(!Object.hasOwn(project,'lead')&&int(leadFrames,0,project.rate*181)&&(!leadFrames||project.song))
    validate(project,frames-leadFrames)
    const audio=new Float32Array(await file.slice(at+len,end).arrayBuffer())
    verifyAudio(audio)
    if(leadFrames){
      project.lead=audio.subarray(frames-leadFrames)
      project.song.source=audio.subarray(0,frames-leadFrames)
      delete project.leadFrames
    }else if(project.song)project.song.source=audio
    else project.raw=audio
    at=end
    yield {project,hash}
  }
}
export async function unpackOne(file){
  const records=unpackProjects(file)
  const first=await records.next()
  valid(!first.done&&(await records.next()).done)
  return first.value
}
export async function makeBackup(items,get,progress=()=>{},onSkip=null){
  if(!items.length)throw Error('Save a riff or song before creating a backup.')
  const parts=[]
  for(const [i,item] of items.entries()){
    const project=await get(item.id)
    if(!project)throw Error('The list changed. Please start the backup again.')
    try{parts.push((await packProject(project)).blob)}
    catch(e){
      if(!onSkip||!(e instanceof BackupError))throw e
      onSkip(item)
    }
    progress(i+1,items.length)
  }
  if(!parts.length)throw Error('No compatible projects were found. Try opening and saving the recordings again.')
  return new Blob(parts,{type:'application/octet-stream'})
}
// Preflight the entire file before changing any records. On restore, insert
// only missing items. Modified versions keep independent local IDs.
export async function inspectBackup(file){
  const seen=new Set()
  let riffs=0,songs=0
  for await(const {project:p,hash} of unpackProjects(file)){
    valid(!seen.has(hash));seen.add(hash)
    if(p.song)songs++
    else riffs++
  }
  return {riffs,songs}
}
export async function restoreBackup(file,store,progress=()=>{}){
  const items=await store.list(),restored=new Set(items.map(i=>i.restoredFrom).filter(Boolean))
  let count=0,skipped=0,copies=0
  for await(const {project,hash} of unpackProjects(file)){
    const local=await store.packed(project.id)
    if(restored.has(hash)||local&&(await packProject(local)).hash===hash)skipped++
    else{
      if(local){
        project.id=crypto.randomUUID()
        project.name=(project.name.slice(0,57)+' (restored)')
        copies++
      }
      await store.insert(project,local?hash:null)
      count++
    }
    progress(count+skipped)
  }
  return {count,skipped,copies}
}
