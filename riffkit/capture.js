import {AttackDetector} from './attacks.js?v=22'
import {LiveAmp} from './amp.js?v=28'
export const isSolo=name=>/focusrite|scarlett/i.test(name||'')
const stop=s=>s?.getTracks().forEach(t=>t.stop())
export function session(mode){try{if(navigator.audioSession)navigator.audioSession.type=mode}catch{}}
// Aim for one 128-frame render quantum at 48 kHz. Devices can round
// either request up. Never reject a wired interface over buffer size.
export const latencyTarget=128/48000
export function inputConstraints(id,sampleRate){
  const audio={channelCount:{ideal:2},echoCancellation:false,autoGainControl:false,noiseSuppression:false,voiceIsolation:false}
  audio.latency={ideal:latencyTarget}
  if(sampleRate)audio.sampleRate={ideal:sampleRate}
  if(id)audio.deviceId={exact:id}
  return {audio,video:false}
}
export function autoInput(devices){
  return devices.find(d=>d.kind==='audioinput'&&d.deviceId!=='default'&&isSolo(d.label))?.deviceId
}
export function chooseChannel(label,channels){
  return channels>1&&isSolo(label)?1:0
}
export function captureError(err){
  if(err.name==='NotAllowedError'||err.name==='SecurityError')
    return 'Audio access is blocked. Open this link directly in Safari, allow Microphone for this website, then retry. This permission also covers USB interfaces.'
  if(err.name==='NotFoundError'||err.name==='OverconstrainedError')
    return 'Input unavailable. Reconnect the Scarlett, check its USB light and try again.'
  if(err.name==='NotReadableError'||err.name==='AbortError')
    return 'Could not start this input. Close other recording apps and reconnect the interface.'
  return err.message||'Audio input is unavailable. Check your input in Safari.'
}
export class Capture {
  constructor(ctx,{meter,ended,limit,output,attack}){
    this.attack=attack;this.pass=0
    this.output=output||ctx.destination
    this.ctx=ctx;this.meter=meter;this.ended=ended;this.limit=limit
    this.parts=[];this.frames=0;this.active=false;this.closed=false
  }
  async open(id){
    if(!navigator.mediaDevices?.getUserMedia)throw Error('Open this link directly in Safari to record.')
    const api=navigator.mediaDevices
    const list=async()=>{try{return (await api.enumerateDevices()).filter(d=>d.kind==='audioinput')}catch{return []}}
    const acquire=async key=>{
      const s=await api.getUserMedia(inputConstraints(key,this.ctx.sampleRate))
      if(this.closed){stop(s);throw Error('Input closed.')}
      return s
    }
    session('play-and-record')
    const before=await list()
    if(this.closed)return
    const wanted=id===undefined?autoInput(before):id
    // Some mobile browsers expose a USB route without accepting its
    // identifier in a constraint. In auto mode, also try the OS route.
    const openRoute=async key=>{
      try{return await acquire(key)}
      catch(e){
        if(!this.closed&&key&&id===undefined&&['OverconstrainedError','NotFoundError'].includes(e.name)){
          return await acquire('')
        }
        throw e
      }
    }
    this.stream=await openRoute(wanted)
    this.devices=await list()
    if(this.closed)return
    // Only after permission do many browsers expose names and stable device IDs.
    const solo=autoInput(this.devices)
    if(id===undefined&&solo&&!isSolo(this.stream.getAudioTracks()[0].label)&&solo!==wanted){
      stop(this.stream)
      this.stream=await openRoute(solo)
    }
    if(this.closed)return
    const track=this.stream.getAudioTracks()[0],settings=track.getSettings?.()||{}
    this.label=track.label||'System audio input'
    this.id=settings.deviceId||this.devices.find(d=>d.label===track.label)?.deviceId||''
    this.channels=Math.min(2,settings.channelCount||1)
    track.onended=()=>{if(!this.closed)this.ended()}
    this.src=this.ctx.createMediaStreamSource(this.stream)
    if(this.ctx.state!=='running')await this.ctx.resume()
    if(this.closed)return
    try {
      if(!this.ctx.audioWorklet)throw Error()
      await this.ctx.audioWorklet.addModule('./tap.js?v=28')
      if(this.closed)return
      this.node=new AudioWorkletNode(this.ctx,'input-tap',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCountMode:'max',channelInterpretation:'discrete'})
      this.node.port.onmessage=e=>this.receive(e.data)
      this.node.onprocessorerror=()=>{if(!this.closed)this.ended()}
    } catch {
      const n=this.channels
      const detect=[new AttackDetector(this.ctx.sampleRate),new AttackDetector(this.ctx.sampleRate)]
      this.fx=new LiveAmp(this.ctx.sampleRate)
      // Request the shortest legacy block if AudioWorklet isn't available.
      try{this.node=this.ctx.createScriptProcessor(256,n,2)}
      catch{this.node=this.ctx.createScriptProcessor(512,n,2)}
      this.node.channelInterpretation='discrete'
      this.node.onaudioprocess=e=>{
        const channels=e.inputBuffer.numberOfChannels,peaks=[0,0]
        for(let c=0;c<channels;c++){
          const a=e.inputBuffer.getChannelData(c)
          for(let j=0;j<a.length;j++)peaks[c]=Math.max(peaks[c],Math.abs(a[j]))
        }
        const input=Array.from({length:channels},(_,i)=>e.inputBuffer.getChannelData(i))
        this.fx.process(input,e.outputBuffer.getChannelData(0),e.outputBuffer.getChannelData(1))
        const base=this.ctx.currentTime-e.inputBuffer.duration
        for(let c=0;c<channels;c++){
          const pick=detect[c].scan(input[c],Math.round(base*this.ctx.sampleRate))
          if(pick!==null)this.attack?.(pick,c)
        }
        const skip=this.active?Math.max(0,Math.round((this.when-base)*this.ctx.sampleRate)):0
        this.receive({channels,peaks,samples:this.active?e.inputBuffer.getChannelData(this.channel).slice(skip):null})
      }
    }
    this.src.connect(this.node)
    this.node.connect(this.output)
  }
  listen(options){
    if(this.closed||!this.node)return
    if(this.node.port)this.node.port.postMessage({...options,type:'monitor'})
    else this.fx.change(options)
  }
  receive({done,channels,peaks,samples,attack,channel,pass}){
    if(this.closed)return
    if(attack!==undefined){this.attack?.(attack,channel);return}
    if(pass!==undefined&&pass!==this.pass)return
    if(done){this.flushed?.();return}
    this.channels=Math.min(2,channels)
    if(this.active&&samples){
      const n=Math.min(samples.length,this.ctx.sampleRate*this.limit-this.frames)
      if(n>0){this.parts.push(n===samples.length?samples:samples.slice(0,n));this.frames+=n}
    }
    this.meter(peaks,this.channels,this.frames/this.ctx.sampleRate)
  }
  begin(channel,when=0){
    this.pass++;this.parts=[];this.frames=0
    this.when=when
    this.channel=channel;this.active=true
    this.node.port?.postMessage({type:'begin',pass:this.pass,channel,startFrame:Math.round(when*this.ctx.sampleRate)})
  }
  async finish(){
    if(this.node?.port)await new Promise(done=>{
      this.flushed=done
      this.node.port.postMessage({type:'end'})
      setTimeout(done,220)
    })
    this.close()
    let result=new Float32Array(this.frames),j=0
    for(const a of this.parts){result.set(a,j);j+=a.length}
    this.parts=[]
    return result
  }
  close(){
    this.closed=true;this.active=false
    this.node?.disconnect();this.src?.disconnect()
    if(this.node?.port)this.node.port.close()
    stop(this.stream)
    session('playback')
  }
}
