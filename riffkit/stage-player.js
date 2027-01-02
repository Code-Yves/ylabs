import {recordBuffers} from './stage-record.js?v=56'
import {Transport} from './sound.js?v=56'
import {estimatedDelay} from './meters.js?v=23'

// Phase is measured on the Web Audio clock. Frame rate never drives
// playback, pitch judgement, count-in duration or loop boundaries.
export class Player{
  constructor(status,error){
    this.sound=new Transport(()=>{})
    this.status=status;this.error=error
    this.levels={drums:.64,bass:.49,guide:.53,lead:.48}
    this.frozen=0;this.playing=false;this.ready=false
    this.job=0;this.request=0;this.session=false
  }
  get ctx(){return this.sound.ctx}
  async wake(){
    const ctx=await this.sound.wake(this.session)
    if(this.master)this.sound.masterLevel.gain.value=this.master
    this.delay=estimatedDelay(ctx)
    return ctx
  }
  position(time=this.ctx?.currentTime-(this.delay||0)){
    return this.playing?(time-this.zero)/this.period:this.frozen
  }
  volume(name,v){
    this.levels[name]=v
    const node=this.nodes?.[name]
    if(!node)return
    const {gain}=node.level,now=this.ctx.currentTime
    // Changes during the count-in must replace the scheduled fade-in.
    if(node.at>now){
      gain.cancelScheduledValues(node.at)
      gain.setValueAtTime(0,node.at)
      gain.linearRampToValueAtTime(v,node.at+.004)
    }else{
      gain.cancelScheduledValues(now)
      gain.setTargetAtTime(v,now,.016)
    }
  }
  prepare(data){
    this.data=data;this.ready=false
    const job=++this.job
    if(this.playing||this.starting)this.status('Updating sound…')
    const finish=({id,result,error})=>{
      if(id!==this.job)return
      if(error)return this.fail(error)
      this.ready=true;this.render=result;this.buffers=null
      if(this.starting)this.begin()
      else if(this.playing)this.swap()
      if(!this.starting)this.status('')
    }
    if(data.record){
      this.finish=finish
      recordBuffers(data,()=>job===this.job).then(result=>finish({id:job,result}),e=>finish({id:job,error:e.message}))
      return
    }
    if(!this.worker&&!this.local)try{
      this.worker=new Worker(new URL('stage-worker.js?v=56',import.meta.url),{type:'module'})
      this.worker.onmessage=({data})=>finish(data)
      this.worker.onerror=e=>{
        e.preventDefault()
        this.worker?.terminate();this.worker=null
        this.local=true
        if(!this.data.record)this.fallback(this.job,this.finish)
      }
    }catch{this.local=true}
    this.finish=finish
    if(this.local)return this.fallback(job,finish)
    this.worker.postMessage({...data,id:job})
  }
  async fallback(id,finish){
    try{
      const [{band,loadGuitar},{loadKit},{loadBass}]=await Promise.all([import('./stage-band.js?v=56'),import('./drums.js?v=56'),import('./bass.js?v=56')])
      const [kit,bank,pickups]=await Promise.all([loadKit(),loadBass(),loadGuitar()])
      if(id===this.job)finish({id,result:band(this.data,kit,bank,pickups,this.cache??={})})
    }catch(e){if(id===this.job)this.fail(e.message)}
  }
  fail(reason){
    this.pause();this.ready=false;this.broken=true
    this.error(reason||'Could not prepare this loop. Try Play again.')
  }
  async play(count){
    if(this.starting||this.playing)return
    const req=++this.request
    this.waitCount=count
    this.starting=true;this.awake=false
    this.status('Preparing band…')
    try{
      await this.wake()
      if(req!==this.request)return
      this.awake=true
      if(this.broken){this.broken=false;this.prepare(this.data)}
      if(this.ready)this.begin()
    }catch(e){if(req===this.request)this.fail(e.message)}
  }
  begin(){
    if(!this.awake||!this.starting)return
    this.starting=false
    this.swap(this.waitCount)
    this.status('')
  }
  makeBuffers(){
    if(this.render.stems){this.buffers=this.render.stems;return}
    const {drums,bass,guide,guideR,lead,leadR,click,rate}=this.render
    this.buffers={drums:this.sound.buffer(drums,rate),bass:this.sound.buffer([bass],rate),
      guide:this.sound.buffer([guide,guideR],rate),click:this.sound.buffer([click],rate)}
    if(lead)this.buffers.lead=this.sound.buffer([lead,leadR],rate)
  }
  node(buffer,at,offset,amount,loop){
    const src=this.ctx.createBufferSource(),level=this.ctx.createGain()
    src.buffer=buffer;src.loop=loop
    src.connect(level);level.connect(loop&&this.master?this.sound.studioOut:this.sound.out)
    level.gain.setValueAtTime(0,at)
    level.gain.linearRampToValueAtTime(amount,at+.004)
    src.onended=()=>{src.disconnect();level.disconnect()}
    src.start(at,offset)
    return {src,level,at}
  }
  silence(t){
    for(const {src,level} of Object.values(this.nodes||{})){
      level.gain.cancelScheduledValues(t)
      level.gain.setTargetAtTime(0,t,.003)
      try{src.stop(t+.019)}catch{}
    }
    this.nodes={}
  }
  swap(count=false){
    if(!this.buffers)this.makeBuffers()
    const {ctx,buffers}=this,at=ctx.currentTime+.038
    const p=this.playing?this.position(at):this.frozen
    const period=buffers.drums.duration/this.data.segment.beats
    const beats=this.data.segment.beats
    const remain=count?4:Math.max(0,-p)
    this.silence(this.playing?at:ctx.currentTime)
    if(remain>0){
      const skip=Math.max(0,1-remain/4)*buffers.click.duration
      this.nodes.click=this.node(buffers.click,at,skip,.7,false)
    }
    const base=at+remain*period,offset=(Math.max(0,p)%beats)*period
    for(const name of ['drums','bass','guide','lead'])if(buffers[name])this.nodes[name]=this.node(buffers[name],base,offset,this.levels[name],true)
    this.zero=base-Math.max(0,p)*period
    this.period=period;this.playing=true
  }
  pause(){
    if(this.playing){
      this.frozen=Math.max(0,this.position())
      this.silence(this.ctx.currentTime)
    }
    this.starting=false;this.playing=false;this.request++
    this.status('')
  }
  seek(beat){
    const active=this.playing||this.starting
    this.pause();this.frozen=beat
    if(active)this.play(false)
  }
}
