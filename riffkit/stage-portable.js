// A guide link contains only a sealed set of cues in its fragment.
// The existing local guitar audio is required to open it.
import {checkTab,isTimed} from './stage-sync.js?v=49'
const decode=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes)
const bytes=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
const timedNames=['mix','vocals','guitar','drums','bass','piano','other']
async function unpackGuide(compressed,song){
 const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate'))
 const reader=stream.getReader()
 const chunks=[]
 let size=0
 for(;;){
  const {value,done}=await reader.read()
  if(done)break
  if((size+=value.length)>100000){await reader.cancel();throw Error('Guide is too large.')}
  chunks.push(value)
 }
 const [bpm,duration,firstBeat,sections,shapes,pulses,hits,holds,keys]=JSON.parse(await new Blob(chunks).text())
 function times(steps){
  let ms=0
  return steps.map(n=>{if(!Number.isSafeInteger(n))throw Error('Invalid time');return (ms+=n)/1000})
 }
 if(!Array.isArray(shapes)||shapes.length>320||hits.length>10000||holds.length!==hits.length||keys.length!==hits.length)throw Error('Invalid note data')
 for(const shape of shapes){
  if(!Array.isArray(shape)||shape.length>2||!Array.isArray(shape[0])||shape[0].length>6)throw Error('Invalid chord')
 }
 const events=times(hits).map((t,i)=>[t,holds[i]/1000,...shapes[keys[i]]])
 const chart=checkTab({format:'riffkit-timed-v1',bpm,duration,firstBeat,sections,beats:times(pulses),events},song)
 if(JSON.stringify(chart).length>100000)throw Error('Guide is too large.')
 return chart
}
export async function linkedGuide(hash,items){
 const missing='Open the guide link in the Chrome profile where you saved the original cut. No matching guitar recording was found.'
 const invalid='This guide link is incomplete. Open the full link again.'
 const m=hash.match(/^#guide1\.(\d{1,9})\.([\w.-]+)$/)
 if(!m||hash.length>80000)throw Error(invalid)
 const length=Number(m[1])
 let sealed
 try{sealed=bytes(m[2].replaceAll('.',''))}catch{throw Error(invalid)}
 if(sealed.length<30||length<4||length>320000000)throw Error(invalid)
 const candidates=items.filter(s=>s.stems?.guitar?.size===length)
 const found=[]
 let body
 for(const song of candidates){
  const digest=await crypto.subtle.digest('SHA-256',await song.stems.guitar.arrayBuffer())
  const key=await crypto.subtle.importKey('raw',digest,'AES-GCM',false,['decrypt'])
  try{
   body=await crypto.subtle.decrypt({name:'AES-GCM',iv:sealed.subarray(0,12)},key,sealed.subarray(12))
   found.push(song)
  }catch(e){if(e.name!=='OperationError')throw e}
 }
 if(!found.length)throw Error(candidates.length?'The link did not match the saved guitar. Open the full link in the original Chrome profile.':missing)
 return {found,chart:await unpackGuide(body,found[0])}
}

// Only copy known settings. No file paths, local IDs or executable values.
function values(o,keys,lo,hi){
 const out={}
 for(const key of keys)if(Number.isFinite(o?.[key])&&o[key]>=lo&&o[key]<=hi)out[key]=o[key]
 return out
}
function snapshot(data,duration){
 const out={}
 if(data?.guide)out.guide=checkTab(data.guide,{duration})
 if(data?.soloGuitar===true)out.soloGuitar=true
 if(data?.mix)out.mix=values(data.mix,timedNames,0,1.25)
 if(Number.isFinite(data?.cue)&&data.cue>=0&&data.cue<duration)out.cue=data.cue
 if(data?.sync){
  const {tuning,weak,offsets}=data.sync
  out.sync={offsets:values(offsets,['all',...Array.from({length:64},(_,i)=>'s'+i)],-2000,2000),weak:weak===true,
   tuning:['standard','drop'].includes(tuning)?tuning:'auto'}
 }
 return out
}
export function songTag(song){
 const id=song.id
 const get=key=>JSON.parse(localStorage.getItem(key+id)||'null')
 const data=snapshot({guide:get('stage-tab-'),sync:get('rk-sync-'),cue:get('stage-cue-'),mix:get('rk-mix-'),soloGuitar:song.soloGuitar},song.duration)
 const raw=new TextEncoder().encode(JSON.stringify(data))
 if(raw.length>110000)throw Error('Guide too large to embed.')
 let binary=''
 for(let i=0;i<raw.length;i+=8192)binary+=String.fromCharCode(...raw.subarray(i,i+8192))
 return 'RiffKit1.'+btoa(binary).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')+'.'
}
export async function readSongTag(file,duration){
 const header=new TextDecoder('latin1').decode(await file.slice(0,192000).arrayBuffer())
 const match=/RiffKit1\.([\w-]+)\./.exec(header)
 if(!match)return null
 const data=snapshot(JSON.parse(decode(bytes(match[1]))),duration)
 if(data.guide&&JSON.stringify(data.guide).length>100000)throw Error('Embedded rhythm guide is too large.')
 return data
}
export function restoreSettings(id,settings){
 const pairs=[['stage-tab-',settings?.guide],['rk-sync-',settings?.sync],['rk-mix-',settings?.mix],['stage-cue-',settings?.cue]]
 for(const [prefix,value] of pairs)if(value!=null)localStorage.setItem(prefix+id,JSON.stringify(value))
}

// An old guide can be restored from the song menu. Reopening the same link
// leaves subsequent manual adjustments in place.
export function installGuide(song,chart){
 if(!isTimed(chart))throw Error('Timed guide required.')
 const tab='stage-tab-'+song.id,sync='rk-sync-'+song.id,undo='stage-guide-undo-'+song.id
 const next=JSON.stringify(checkTab(chart,song))
 const prior=localStorage.getItem(tab),prefs=localStorage.getItem(sync)
 if(prior===next)return
 const previous=localStorage.getItem(undo)
 if(prior||prefs)localStorage.setItem(undo,JSON.stringify([prior,prefs]))
 try{localStorage.setItem(tab,next)}
 catch(e){
  if(previous===null)localStorage.removeItem(undo)
  else localStorage.setItem(undo,previous)
  throw e
 }
 localStorage.removeItem(sync)
}
export function undoGuide(id){
 const k='stage-guide-undo-'+id,raw=localStorage.getItem(k)
 if(!raw)return
 const [tab,sync]=JSON.parse(raw)
 for(const [key,val] of [['stage-tab-'+id,tab],['rk-sync-'+id,sync]]){
  if(val===null)localStorage.removeItem(key)
  else localStorage.setItem(key,val)
 }
 localStorage.removeItem(k)
}

export async function readPortableSong(file){
 const missing='Drop a saved RiffKit song here. For other audio, choose Add song → Import audio.'
 if(!/\.(flac|mp3)$/i.test(file.name)||file.size>550000000)throw Error(missing)
 const prefix=new TextDecoder('latin1').decode(await file.slice(0,192000).arrayBuffer())
 if(!prefix.includes('RiffKit1.'))throw Error(missing)
 const data=await file.arrayBuffer()
 const wav=new Blob([data],{type:file.name.toLowerCase().endsWith('.flac')?'audio/flac':'audio/mpeg'})
 const audio=await new OfflineAudioContext(2,1,44100).decodeAudioData(data)
 if(audio.duration>1800.1||audio.duration<.01)throw Error('Please use a song up to 30 minutes long.')
 const settings=await readSongTag(file,audio.duration)
 if(!settings)throw Error(missing)
 const song={id:crypto.randomUUID(),title:file.name.replace(/\.(mp3|flac)$/i,'').slice(0,96),
  wav,duration:audio.duration,created:Date.now()}
 if(settings.soloGuitar)song.soloGuitar=song.ready43=true
 return {song,settings}
}
