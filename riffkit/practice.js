import {clickBar,startGuide} from './song.js?v=56'

import {beatPhrase} from './rhythm-track.js?v=56'

export function drumLoop(bpm,kit,settings,rate=44100,memo){
  if(settings.backing==='click'){
    const bar=clickBar(rate,bpm),loop=new Float32Array(bar.length*4)
    for(let i=0;i<4;i++)loop.set(bar,i*bar.length)
    return [loop]
  }
  return beatPhrase(bpm,kit,settings,rate,0,memo).rows
}

export class PracticeLoop{
  constructor(sound){this.sound=sound}
  get playing(){return !!this.source}
  get counting(){return !!this.count&&this.sound.ctx.currentTime<this.zero}
  volume(value){
    this.volumeGoal=value
    if(this.counting)this.count.volume(value)
    this.level?.gain.setTargetAtTime(value,this.sound.ctx.currentTime,.01)
  }
  stop(){
    this.worker?.terminate()
    this.worker=null;this.active=null;this.queued=null
    this.count?.stop();this.count=null
    this.fade(this.sound.ctx?.currentTime)
    this.beat=null
  }
  fade(when){
    if(!this.source)return
    const {source,level}=this
    level.gain.cancelScheduledValues(when)
    level.gain.setTargetAtTime(0,when,.007)
    source.onended=()=>{source.disconnect();level.disconnect()}
    source.stop(when+.045)
    this.source=this.level=null
  }
  // Keep the playing loop and the timing meter on the same clock while
  // the next kit or tempo renders. Coalesce changes during a slider drag.
  start(bpm,kit,settings,volume,onReady,countIn=false){
    this.volumeGoal=volume
    const {style,variation,beat,kitTone,intensity,double,backing,drumPunch,drumReverb}=settings
    const job={bpm,countIn,settings:{style,variation,beat,kitTone,intensity,double,backing,drumPunch,drumReverb},kit,onReady}
    if(this.active){job.countIn||=this.active.countIn&&!this.playing;this.queued=job;return}
    this.prepare(job)
  }
  prepare(job){
    const {kit,bpm,settings}=job
    if(!this.playing||typeof Worker==='undefined'||this.local){
      this.swap(drumLoop(bpm,kit,settings),job)
      return
    }
    this.active=job
    try{
      const init=!this.worker
      if(init){
        const worker=this.worker=new Worker(new URL('practice-worker.js?v=56',import.meta.url),{type:'module'})
        worker.onmessage=({data})=>{
          if(this.worker!==worker)return
          const completed=this.active,next=this.queued
          this.active=this.queued=null
          if(next)this.prepare(next)
          else this.swap(data,completed)
        }
        worker.onerror=e=>{
          e.preventDefault()
          if(this.worker===worker)this.fallback()
        }
      }
      this.worker.postMessage({kit:init?kit:null,bpm,settings})
    }catch{this.fallback()}
  }
  fallback(){
    const job=this.queued||this.active
    this.worker?.terminate()
    this.worker=this.queued=this.active=null
    this.local=true
    this.prepare(job)
  }
  swap(rows,job){
    const {ctx,out}=this.sound
    const source=ctx.createBufferSource(),level=ctx.createGain()
    source.buffer=this.sound.buffer(rows,44100)
    source.loop=true
    // Land at the same fractional beat. Change hit spacing, never pitch.
    const beat=source.buffer.duration/16,previous=this.beat
    const counting=this.counting
    // Share the exact click bar and audio clock with Record. Edits to a
    // pending beat leave its count-in running, unless the tempo changed.
    if((!this.playing&&job.countIn)||(counting&&beat!==previous)){
      this.count?.stop()
      this.count=startGuide(this.sound,null,job.bpm,this.volumeGoal,true,true,{countOnly:true})
    }
    const waiting=this.count&&ctx.currentTime<this.count.zero
    let at=waiting?this.count.zero:ctx.currentTime+.025
    // Never fade through a strong attack when switching grooves.
    // Keep the previous clock running and crossfade between strokes.
    if(!waiting&&this.playing&&previous===beat){
      const step=beat/4
      const remaining=step-((at-this.zero)%step+step)%step
      if(remaining<.028)at+=remaining+.016
    }
    const offset=this.playing&&!waiting?Math.max(0,(at-this.zero)/this.beat%16)*beat:0
    this.fade(waiting?ctx.currentTime:at)
    this.zero=at-offset;this.beat=beat
    this.source=source;this.level=level
    source.connect(level);level.connect(out)
    if(waiting)level.gain.value=this.volumeGoal
    else{
      level.gain.setValueAtTime(0,at)
      level.gain.linearRampToValueAtTime(this.volumeGoal,at+.012)
    }
    source.start(at,offset)
    job.onReady?.(previous!==beat)
  }
}
