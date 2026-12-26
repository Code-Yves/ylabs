import {cleanChannel} from './amp.js?v=28'
import {rhythm} from './stage-rhythm.js?v=31'
import {guidePair} from './stage-guitar.js?v=31'
export {loadGuitar} from './stage-guitar.js?v=31'
import {profiles,preview,arrange,render} from './drums.js?v=28'
import {bassTrack} from './bass.js?v=28'
import {finishBass,linkBass} from './finish.js?v=28'
import {clickBar} from './song.js?v=28'

export const rate=44100
// Compact fallback for missing samples and upper-register imports.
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
function unison(segment,beat){
  return segment.events.map((e,i)=>{
    let key=e.pitches[0]-12
    while(key>44)key-=12
    const duration=Math.min(e.len,(segment.events[i+1]?.at??segment.beats)-e.at)*beat
    return {time:e.at*beat,duration,key,velocity:e.muted?.77:e.at%1?.86:.95,muted:e.muted||duration<.15}
  })
}

// Retain only the last take in the render worker. Changing drum sounds or
// the double pedal should never re-run both guitar cabinets.
export function band({segment,bpm,settings},kit,bank,pickups=null,cache=null,parallel=null){
  const beat=60/bpm,length=beat*segment.beats,frames=Math.round(length*rate)
  const c={...settings,bpm,intensity:profiles[settings.style].intensity,practice:true,variation:0,offset:0}
  const part=rhythm(segment,c)
  const hits=part&&c.songBeat!==false?part.hits:arrange({...preview(bpm),len:length},c)
  const drums=render(hits,length,rate,kit,c.kitTone,.62,true,c)
  const notes=part?.notes||unison(segment,beat)
  const bass=linkBass(finishBass(bassTrack(frames,rate,notes,bank),rate,cleanChannel(c.amp)),rate,hits)
  const key=cache&&JSON.stringify([segment,bpm,!!pickups,c.amp,c.drive,c.depth,c.compression,c.reverb])
  const tracks={drums,bass,click:clickBar(rate,bpm),rate}
  if(cache&&cache.key===key)return {...tracks,guide:cache.left.slice(),guideR:cache.right.slice()}
  function finish(pair){
    if(cache){
      cache.key=key
      cache.left=pair.guide.slice()
      cache.right=pair.guideR.slice()
    }
    return {...tracks,...pair}
  }
  const pair=guidePair(segment,beat,frames,rate,c,pickups,plucks,parallel)
  return pair.then?pair.then(finish):finish(pair)
}
