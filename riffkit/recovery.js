import {projectSource} from './library.js?v=53'
import {unpackRiff} from './bar-cut.js?v=22'

// Isolate temporary material from the saved library, file backups and
// migrations. Only the tiny index is read when the studio opens.
const stores=['index','sessions','audio']
const key=id=>'riffkit-draft-'+id
let opening
function database(){
  if(opening)return opening
  const pending=new Promise((resolve,reject)=>{
    const request=indexedDB.open('RiffKit-recovery',1)
    request.onupgradeneeded=()=>{
      for(const name of stores)request.result.createObjectStore(name)
    }
    request.onsuccess=()=>{
      const db=request.result
      db.onversionchange=()=>{db.close();opening=null}
      db.onclose=()=>{if(opening===pending)opening=null}
      resolve(db)
    }
    request.onerror=()=>reject(request.error)
  })
  opening=pending
  pending.catch(()=>{if(opening===pending)opening=null})
  return pending
}
async function transaction(mode,work){
  const db=await database()
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,mode)
    const result={}
    tx.onabort=()=>reject(result.error||tx.error||Error('Local draft interrupted.'))
    tx.oncomplete=()=>resolve(result.value)
    const abort=error=>{result.error=error;tx.abort()}
    try{work(...stores.map(k=>tx.objectStore(k)),result,abort)}
    catch(error){abort(error)}
  })
}
const range=(id,lo=0)=>IDBKeyRange.bound([id,lo],[id,Number.MAX_SAFE_INTEGER])
async function edit(id,revision,write){
  return transaction('readwrite',(index,states,media,out,abort)=>{
    const check=index.get(id)
    check.onsuccess=()=>{
      if((check.result?.revision||0)!==revision){
        abort(Error('This draft changed in another tab.'));return
      }
      try{write(index,states,media)}catch(error){abort(error)}
    }
  })
}
export function discard({id,revision}){
  return edit(id,revision,(index,states,media)=>{
    index.delete(id);states.delete(id);media.delete(range(id))
  })
}
export async function drafts(){
  const rows=await transaction('readonly',(index,_,m,result)=>{
    const read=index.getAll()
    read.onsuccess=()=>{result.value=read.result}
  })
  let held=[]
  try{held=(await navigator.locks.query()).held.map(l=>l.name)}catch{}
  return rows.filter(row=>!held.includes(key(row.id))).sort((a,b)=>b.date-a.date)
}
export async function restore(row){
  const bundle=await transaction('readonly',(index,states,media,out)=>{
    const head=index.get(row.id),state=states.get(row.id),files=media.getAll(range(row.id)),ids=media.getAllKeys(range(row.id))
    ids.onsuccess=()=>{
      out.value={head:head.result,state:state.result,files:files.result,ids:ids.result}
    }
  })
  if(bundle.head?.revision!==row.revision||!bundle.state)throw Error('Draft changed. Reopen the drafts list.')
  return inflate(bundle.state,new Map(bundle.ids.map((pair,i)=>[pair[1],bundle.files[i]])))
}

// PCM is immutable. A knob drag or a title change writes only the edit
// record. IndexedDB commits new source arrays and edits atomically.
export function snapshot(take,settings,pending=null,history=[],checkpoint=null,position=0){
  const project=projectSource({...take,settings}),audio=new Map()
  if(project.song){
    const {source,...meta}=project.song
    audio.set(0,source);project.song=meta
    if(project.lead){audio.set(1,project.lead);delete project.lead}
    if(pending){
      const {source:added,...changes}=pending
      if(source!==added)audio.set(2,added)
      pending=changes
    }
  }else{audio.set(0,project.raw);delete project.raw}
  const state=structuredClone({project,pending,history,checkpoint,position})
  return {state,audio}
}
export function inflate(state,audio){
  const {project,pending,recording}=state
  if(project){
    if(project.song){
      project.song.source=audio.get(0)
      if(audio.has(1))project.lead=audio.get(1)
      if(pending)pending.source=audio.get(2)||project.song.source
    }else project.raw=audio.get(0)
    // Never let recovery overwrite the original or conflict with a rename.
    delete project.id;delete project.date
    state.project=unpackRiff(project)
  }
  if(recording){
    const samples=new Float32Array(recording.frames)
    let offset=0
    for(const [id,row] of audio)if(id>=3){samples.set(row,offset);offset+=row.length}
    if(offset!==recording.frames)throw Error('The interrupted recording is incomplete.')
    recording.samples=samples
  }
  return state
}

export class Journal{
  constructor(onStatus=()=>{},previous=null){
    this.id=previous?.id||crypto.randomUUID()
    this.revision=previous?.revision||0
    this.saved=new Map();this.queue=Promise.resolve();this.onStatus=onStatus
    this.latest=0;this.chunk=3;this.frames=0
    this.lease=new Promise(resolve=>{this.release=resolve})
    this.access=globalThis.navigator?.locks?.request?
      new Promise(resolve=>{
        navigator.locks.request(key(this.id),{ifAvailable:true},lock=>{
          resolve(!!lock)
          return lock?this.lease:null
        }).catch(()=>resolve(true))
      }):Promise.resolve(true)
  }
  write({state,audio},recording=null){
    if(this.closed)return
    const seq=++this.latest
    this.onStatus('pending')
    this.queue=this.queue.then(async()=>{
      if(!await this.access)throw Error('Draft open in another tab.')
      const {id,revision}=this
      // A new capture, even in a still-open song, starts a new sequence.
      const resume=recording&&recording.pass===this.pass
      const chunk=resume?this.chunk:3,frames=resume?this.frames:0
      let packet
      if(recording){
        packet=new Float32Array(recording.frames-frames)
        let offset=packet.length
        for(let i=recording.parts.length-1;offset>0&&i>=0;i--){
          const buffer=recording.parts[i]
          offset-=buffer.length
          packet.set(buffer,offset)
        }
        if(offset!==0)throw Error('Capture changed.')
        state.recording={...recording.info,frames:recording.frames}
      }
      const row={id,date:Date.now(),revision:revision+1,
        name:state.project?.name||state.recording?.name||'Untitled',
        song:!!state.project?.song,recording:!!recording,edits:!!state.pending}
      await edit(id,revision,(index,states,media)=>{
        if(!resume)media.delete(range(id,3))
        for(let i=0;i<3;i++){
          if(!audio.has(i))media.delete([id,i])
          else if(audio.get(i)!==this.saved.get(i))media.put(audio.get(i),[id,i])
        }
        if(packet?.length)media.put(packet,[id,chunk])
        states.put(state,id);index.put(row,id)
      })
      this.revision++
      this.saved=audio
      this.pass=recording?.pass;this.chunk=chunk+(packet?.length?1:0);this.frames=recording?.frames||0
      if(seq===this.latest&&!this.closed)this.onStatus('protected')
    }).catch(e=>{if(!this.closed)this.onStatus('error',e)})
    return this.queue
  }
  async close(remove=true){
    if(this.closed)return
    this.closed=true
    try{
      await this.queue
      if(remove&&this.revision&&await this.access)await discard(this)
    }finally{this.release();this.saved.clear()}
  }
}
