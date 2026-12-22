import {renderSaved} from './preview-mix.js?v=25'

// A new selection cancels work on the previous one, including its amp
// render. Keep the offline fallback for browsers without module workers.
export function renderInWorker(input,signal){
  return new Promise((resolve,reject)=>{
    if(signal.aborted){resolve(null);return}
    let worker
    function release(){
      worker?.terminate()
      signal.removeEventListener('abort',cancel)
    }
    function cancel(){release();resolve(null)}
    function fallback(){
      release()
      if(signal.aborted){resolve(null);return}
      try{resolve(renderSaved(input))}catch(e){reject(e)}
    }
    try{
      worker=new Worker(new URL('preview-worker.js?v=25',import.meta.url),{type:'module'})
      signal.addEventListener('abort',cancel,{once:true})
      worker.onmessage=({data})=>{
        release()
        if(data.error)reject(Error(data.error))
        else resolve(data.rows)
      }
      worker.onerror=fallback
      worker.postMessage(input)
    }catch{fallback()}
  })
}

// A small cache makes A/B comparisons instant. The save timestamp changes
// on edits. Keep only recent renders and never write previews to storage.
export class Auditions{
  constructor(sound,prepare){
    this.sound=sound
    this.prepare=prepare
    this.cache=new Map()
    this.frames=0
  }
  remember(key,buf){
    const limit=1500000 // At most 12 MB of stereo audio
    if(buf.length>limit)return
    while(this.frames+buf.length>limit){
      const oldest=this.cache.keys().next().value
      this.frames-=this.cache.get(oldest).length
      this.cache.delete(oldest)
    }
    this.cache.set(key,buf)
    this.frames+=buf.length
  }
  stop(){
    const a=this.active
    if(!a)return
    this.active=null
    a.controller.abort()
    if(a.node){
      const at=a.node.context.currentTime
      a.node.onended=null
      a.level.gain.cancelScheduledValues(at)
      a.level.gain.setTargetAtTime(0,at,.002)
      try{a.node.stop(at+.015)}catch{}
    }
    a.paint('idle')
  }
  async toggle(item,paint){
    const key=item.id+':'+item.date
    const same=this.active?.key===key
    this.stop()
    if(same)return
    const a=this.active={key,paint,controller:new AbortController()}
    const {signal}=a.controller
    paint('loading')
    try{
      // Resume Web Audio from the tap itself, before any IndexedDB work.
      const ctx=await this.sound.wake(!!this.isLive?.())
      if(signal.aborted)return
      let buf=this.cache.get(key)
      if(!buf){
        buf=await this.prepare(item,signal)
        if(signal.aborted)return
        this.remember(key,buf)
      }else{
        this.cache.delete(key)
        this.cache.set(key,buf)
      }
      const node=a.node=ctx.createBufferSource(),level=a.level=ctx.createGain()
      node.buffer=buf;node.loop=true
      node.connect(level);level.connect(this.sound.outputLevel||ctx.destination)
      const now=ctx.currentTime+.012
      level.gain.setValueAtTime(0,now)
      level.gain.linearRampToValueAtTime(1,now+.004)
      node.onended=()=>{if(this.active===a)this.stop()}
      node.start(now)
      paint('playing',buf.duration)
    }catch(e){
      if(signal.aborted)return
      this.stop()
      paint('error',e.message||'Could not play this preview. Try again.')
    }
  }
}

export function previewButton(item,button,player,icon,status){
  const row=button.closest('.saved')
  const label=()=>button.setAttribute('aria-label',(row.classList.contains('preparing')?'Cancel preview of ':
    row.classList.contains('previewing')?'Stop preview of ':'Preview ')+item.name)
  const paint=(state,value)=>{
    const playing=state==='playing',loading=state==='loading',on=playing||loading
    button.title=loading?'Cancel preview':playing?'Stop preview':'Preview'
    button.setAttribute('aria-pressed',on)
    button.innerHTML=icon(on?'Square':'Play')
    row.classList.toggle('preparing',loading)
    row.classList.toggle('previewing',playing)
    label()
    if(playing)row.style.setProperty('--duration',value+'s')
    status.textContent=state==='error'?value:''
    status.hidden=state!=='error'
  }
  paint('idle')
  button.onclick=()=>player.toggle(item,paint)
  return label
}
