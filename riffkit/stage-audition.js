// Preview one complete song through the existing output (including its
// volume knob and selected interface). No input access, count-in or scores.
export class Audition{
  constructor(player,changed,failed){
    this.player=player
    this.changed=changed
    this.failed=failed
    this.current=null
    this.buffers=new Map()
  }
  stop(){
    const play=this.current
    if(!play)return
    this.current=null
    play.cancel.abort()
    if(play.node){
      const {src,level}=play.node
      const now=this.player.ctx.currentTime
      level.gain.cancelScheduledValues(now)
      level.gain.setTargetAtTime(0,now,.004)
      try{src.stop(now+.022)}catch{}
    }
    this.changed(play.id,'stopped')
  }
  async toggle(id){
    const same=this.current?.id===id
    this.stop()
    if(same)return
    const play=this.current={id,cancel:new AbortController()}
    this.changed(id,'loading')
    try{
      const ctx=await this.player.wake()
      if(this.current!==play)return
      let buf=this.buffers.get(id)
      if(!buf){
        const r=await fetch(new URL('stage-audio/'+id+'.mp3?v=32',import.meta.url),{signal:play.cancel.signal})
        if(!r.ok)throw Error('Could not load preview')
        buf=await ctx.decodeAudioData(await r.arrayBuffer())
        if(this.current!==play)return
        this.buffers.set(id,buf)
      }
      const at=ctx.currentTime+.014
      const node=play.node=this.player.node(buf,at,0,1,false)
      const detach=node.src.onended
      node.src.onended=()=>{
        detach()
        if(this.current===play){
          this.current=null
          this.changed(id,'stopped')
        }
      }
      this.changed(id,'playing',buf.duration)
    }catch(e){
      if(this.current!==play)return
      this.stop()
      this.failed('Preview unavailable. Try again or open a part to play it.')
    }
  }
}
