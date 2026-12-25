import {guitarTone,cleanChannel} from './amp.js?v=28'
import {profiles,preview,arrange,render} from './drums.js?v=28'
import {bassTrack} from './bass.js?v=28'
import {finishBass,linkBass} from './finish.js?v=28'
import {clickBar} from './song.js?v=28'

export const rate=44100
// Short plucks for the optional guide track go through the actual amp.
// Generate at the practice tempo instead of varispeeding an entire mix.
function string(out,start,len,key,pm,str,seed){
  const freq=440*2**((key-69)/12),tau=2*Math.PI
  const pos=.139+.024*Math.sin(seed*.47),pickup=.077+str*.005
  const n=Math.min(len,out.length-start)
  for(let h=1;h<=Math.min(24,9600/freq);h++){
    let gain=(.14/h**1.18)*Math.sin(Math.PI*h*pos)*Math.sin(Math.PI*h*pickup)
    const w=tau*freq*h*Math.sqrt(1+.000018*h*h)/rate
    let v0=Math.sin(seed*.8*(h-1)),v1=Math.sin(seed*.8*(h-1)-w)
    const slope=2*Math.cos(w)
    const decay=Math.exp(-(pm?10+h*.98:1.32+h*.65)/rate)
    for(let j=0;j<n;j++){
      const v=v0*slope-v1;v1=v0;v0=v
      out[start+j]+=gain*v*Math.min(1,j/45,(n-j)/520)
      gain*=decay
    }
  }
  let noise=0
  for(let i=0;i<Math.min(n,640);i++){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    noise+=.48*(seed/2147483648-1-noise)
    out[start+i]+=.033*noise*(1-i/640)**4
  }
}
export function plucks(segment,beat,frames){
  const dry=new Float32Array(frames)
  segment.events.forEach((e,i)=>{
    e.pitches.forEach((key,n)=>{
      const first=Math.round(rate*(e.at*beat+.004*n))
      const end=Math.round(rate*(e.at+e.len)*beat)
      string(dry,first,end-first,key,e.muted,n,i*5+n+1)
    })
  })
  return dry
}
export function band({segment,bpm,settings},kit,bank){
  const beat=60/bpm,length=beat*segment.beats,frames=Math.round(length*rate)
  const c={...settings,bpm,intensity:profiles[settings.style].intensity,practice:true,variation:0,offset:0}
  const hits=arrange({...preview(bpm),len:length},c)
  const drums=render(hits,length,rate,kit,c.kitTone,false,true,c)
  const notes=segment.events.map((e,i)=>{
    let key=e.pitches[0]-12
    while(key>44)key-=12
    const duration=Math.min(e.len,(segment.events[i+1]?.at??segment.beats)-e.at)*beat
    return {time:e.at*beat,duration,key,velocity:e.muted?.77:e.at%1?.86:.95,muted:e.muted||duration<.15}
  })
  const bass=linkBass(finishBass(bassTrack(frames,rate,notes,bank),rate,cleanChannel(c.amp)),rate,hits)
  const model=plucks(segment,beat,frames)
  const guide=guitarTone(model,rate,1,c.amp,c)
  return {drums,bass,guide,click:clickBar(rate,bpm),rate}
}
