import {clamp,analyze} from './pulse.js?v=22'
import {headroom} from './master.js?v=54'
import {session,latencyTarget} from './capture.js?v=54'
export function inspect(track,rate){
  return new Promise((resolve,reject)=>{
    let worker
    const fallback=()=>{worker?.terminate();try{resolve(analyze(track,rate))}catch(e){reject(e)}}
    try {
      worker=new Worker(new URL('analyze.js?v=22',import.meta.url),{type:'module'})
      worker.onmessage=({data})=>{worker.terminate();data.error?reject(Error(data.error)):resolve(data.result)}
      worker.onerror=fallback
      worker.postMessage({track,rate})
    } catch {fallback()}
  })
}
export {guitarTone} from './amp.js?v=54'
export function mono(buffer) {
  const l=buffer.getChannelData(0)
  if(buffer.numberOfChannels===1)return l.slice()
  const r=buffer.getChannelData(1)
  let a=0,b=0,sum=0
  for(let i=0;i<l.length;i+=4){a+=l[i]**2;b+=r[i]**2;sum+=(l[i]+r[i])**2}
  if(b<a*.025||a<b*.025||sum<Math.max(a,b)*.45)return a>b?l.slice():r.slice()
  const out=new Float32Array(l.length)
  for(let i=0;i<l.length;i++)out[i]=(l[i]+r[i])*.5
  return out
}
export function ceiling(n){
  const a=Math.abs(n)
  return a<=.72?n:Math.sign(n)*(.72+.16*Math.tanh((a-.72)*6.25))
}
// The same encoder is used for a small synchronous recovery WAV and
// cancellable full-length exports. Yield between chunks, never samples.
export function wav(...args){
  const stream=encodeWav(...args)
  for(;;){
    const part=stream.next()
    if(part.done)return part.value
  }
}
export async function exportWav(args,active,report){
  const stream=encodeWav(...args)
  let then=performance.now()
  for(;;){
    if(!active())return null
    const part=stream.next()
    if(part.done)return part.value
    if(performance.now()-then<9)continue
    report(part.value)
    if(globalThis.scheduler?.yield)await scheduler.yield()
    else await new Promise(resolve=>setTimeout(resolve,0))
    then=performance.now()
  }
}
function* encodeWav(guitar,drums,rate,G,D,type,bass=null,B=0,studioMix=false,lead=null,A=0,leadRight=null){
  const level=type==='mix'?1-(1-headroom)*Number(studioMix):1
  const pair=Array.isArray(guitar)
  const first=pair?guitar[0]:guitar
  const size=first.length,channels=(type==='lead'&&!leadRight)||type==='bass'||type==='original'||(type==='guitar'&&!pair)?1:2
  const bytes=size*channels*3,buf=new ArrayBuffer(44+bytes),v=new DataView(buf),out=new Uint8Array(buf)
  let offset=0
  function str(s){for(const c of s)v.setUint8(offset++,c.charCodeAt(0))}
  function i16(n){v.setUint16(offset,n,true);offset+=2}
  function i32(n){v.setUint32(offset,n,true);offset+=4}
  str('RIFF');i32(bytes+36);str('WAVEfmt ');i32(16);i16(1);i16(channels);i32(rate);i32(rate*channels*3);i16(channels*3);i16(24);str('data');i32(bytes)
  for(let base=0;base<size;base+=32768){
    const end=Math.min(base+32768,size)
    for(let i=base;i<end;i++)for(let c=0;c<channels;c++){
      const g=pair?guitar[c][i]:first[i]
      const solo=((c&&leadRight)||lead)?.[i]||0
      const n=type==='mix'?level*ceiling(g*G+drums[c][i]*D+(bass?.[i]||0)*B+solo*A):type==='lead'?solo:type==='bass'?bass[i]:type==='drums'?ceiling(drums[c][i]):type==='guitar'&&Math.abs(g)>.95?Math.sign(g)*(.95+.05*Math.tanh((Math.abs(g)-.95)*20)):g
      const z=Math.round(clamp(n,-1,1)*8388607)
      out[offset++]=z&255;out[offset++]=(z>>8)&255;out[offset++]=(z>>16)&255
    }
    yield end/size
  }
  return new Blob([buf],{type:'audio/wav'})
}

export class Transport {
  constructor(ended){this.ended=ended;this.pos=0;this.loop=false;this.playing=false;this.gains=[.84,.86,0,0]}
  // Listening level is downstream of both mixers. It changes the sound
  // sent to any output (including Bluetooth), never recordings or WAVs.
  setOutputLevel(percent){
    const v=Math.max(0,Math.min(100,Number(percent)||0))/100
    this.listeningGain=v*v
    if(this.outputLevel)this.outputLevel.gain.setTargetAtTime(this.listeningGain,this.ctx.currentTime,.009)
  }
  async wake(recording=false){
    session(recording?'play-and-record':'playback')
    if(!this.ctx||this.ctx.state==='closed'){
      const Ctx=window.AudioContext||window.webkitAudioContext
      if(!Ctx)throw Error('Audio is unavailable in this browser. Try Safari.')
      // Use one shared, low-latency context even when the drums start first.
      // The native output rate avoids a second resampler on the monitor.
      try{this.ctx=new Ctx({latencyHint:latencyTarget})}
      catch{this.ctx=new Ctx({latencyHint:'interactive'})}
      const c=this.ctx
      // Keep playback at the same level as the WAV. The shaper maps
      // ±1 to ±2, so attenuate first to leave headroom for summed hits.
      const master=c.createWaveShaper()
      master.curve=Float32Array.from({length:8193},(_,i)=>ceiling(2*(i/4096-1)))
      this.out=c.createGain()
      this.out.gain.value=.5
      this.out.connect(master)
      this.outputLevel=c.createGain()
      this.outputLevel.gain.value=this.listeningGain??1
      this.outputLevel.connect(c.destination)
      master.connect(this.outputLevel)
      // A separate output keeps the master trim off the tuner, input and guides.
      const studio=c.createWaveShaper()
      studio.curve=Float32Array.from({length:8193},(_,i)=>headroom*ceiling(2*(i/4096-1)))
      this.studioOut=c.createGain()
      this.studioOut.gain.value=.5
      this.studioOut.connect(studio)
      this.masterLevel=c.createGain()
      studio.connect(this.masterLevel);this.masterLevel.connect(this.outputLevel)
    }
    if(this.ctx.state!=='running')await this.ctx.resume()
    if(this.prepareOutput)await this.prepareOutput(this.ctx)
    return this.ctx
  }
  buffer(rows,rate){
    const buffer=this.ctx.createBuffer(rows.length,rows[0].length,rate)
    rows.forEach((row,i)=>buffer.copyToChannel(row,i))
    return buffer
  }
  previewDrums(buffer,offset,volume){
    this.play(null,buffer,true,offset,null,false,null,null,volume)
  }
  play(g,d,loop,offset=0,bass=null,studioMix=false,lead=null,startAt=null,previewGain=null){
    this.pause()
    const at=startAt??this.ctx.currentTime+.022
    this.playing=true;this.loop=loop;this.pos=offset;this.start=at-offset;this.len=d.duration
    this.sync([g,d,bass,lead],studioMix,at,offset,previewGain,false)
  }
  setLoop(on){
    if(this.playing&&this.loop&&!on&&this.ctx.currentTime-this.start>=this.len){
      this.start=this.ctx.currentTime-this.time()
    }
    this.loop=on
    for(const n of this.nodes||[])n.source.loop=on
  }
  // Keep a running musical clock across mix changes. Only swap the
  // changed buffers and crossfade them at the same song sample.
  remix(g,d,bass,studioMix,lead,previewGain=null,region=null){
    if(!this.playing)return
    const now=this.ctx.currentTime,at=Math.max(now+.012,this.start)
    const offset=at-this.start
    if(!this.loop&&offset>=this.len-.012)return
    if(Math.abs(d.duration-this.len)>.0001){
      this.play(g,d,this.loop,offset%d.duration,bass,studioMix,lead,at,previewGain)
      return
    }
    const pos=region?region.begin+(offset-region.begin)%(region.end-region.begin):offset%this.len
    this.sync([g,d,bass,lead],studioMix,at,pos,previewGain,true)
  }
  sync(buffers,studioMix,at,offset,previewGain,swap){
    const ctx=this.ctx,destination=studioMix?this.studioOut:this.out
    if(studioMix){
      const v=(1-(1-headroom)*Number(studioMix))/headroom
      const level=this.masterLevel.gain
      level.cancelScheduledValues(ctx.currentTime)
      if(swap)level.setTargetAtTime(v,at,.008)
      else level.value=v
    }
    const old=this.nodes||[]
    this.nodes=[]
    for(const [index,buf] of buffers.entries()){
      const prior=old.find(n=>n.index===index)
      if(prior&&prior.buf===buf&&prior.destination===destination){
        this.nodes.push(prior)
        continue
      }
      if(prior)this.release(prior,at,.012)
      if(!buf)continue
      const source=ctx.createBufferSource(),level=ctx.createGain(),gate=ctx.createGain()
      source.buffer=buf;source.loop=this.loop
      source.connect(level);level.connect(gate);gate.connect(destination)
      level.gain.value=buffers[0]?this.gains[index]:(previewGain??1)
      gate.gain.setValueAtTime(0,at)
      gate.gain.linearRampToValueAtTime(1,at+(swap?.012:.002))
      const current={source,level,gate,index,buf,destination,preview:previewGain!=null,at,rise:swap?.012:.002}
      this.nodes.push(current)
      if(index===1)source.onended=()=>{
        if(this.playing&&this.nodes.includes(current)&&!this.loop){this.pause();this.pos=0;this.ended()}
      }
      source.start(at,Math.max(0,Math.min(offset,buf.duration-1/(buf.sampleRate||44100))))
    }
  }
  release({source,gate,at,rise},when,duration){
    source.onended=null
    const g=gate.gain
    // A rapid stop during the start ramp must never jump up to unity.
    if(g.cancelAndHoldAtTime)g.cancelAndHoldAtTime(when)
    else{
      g.cancelScheduledValues(when)
      g.linearRampToValueAtTime(clamp((when-at)/rise,0,1),when)
    }
    g.linearRampToValueAtTime(0,when+duration)
    try{source.stop(when+duration+.001)}catch{}
  }
  time(){
    if(!this.playing)return this.pos
    const t=Math.max(0,this.ctx.currentTime-this.start)
    return this.loop?t%this.len:Math.min(this.len,t)
  }
  setVolume(G,D,B=0,A=0){
    this.gains=[G,D,B,A]
    if(this.playing)for(const n of this.nodes){
      if(this.nodes.length>=2||n.preview)n.level.gain.setTargetAtTime(this.gains[n.index],this.ctx.currentTime,.009)
    }
  }
  pause(){
    this.pos=this.time();this.playing=false
    for(const n of this.nodes||[])this.release(n,this.ctx.currentTime,.005)
    this.nodes=[]
  }
}
