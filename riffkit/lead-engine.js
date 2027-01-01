import {loadGuitar,pickupTrack} from './stage-guitar.js?v=52'
import {Amp,cleanChannel,tones} from './amp.js?v=54'
import {Filter} from './filters.js'
import {Reverb} from './effects.js?v=25'
import {analyseRiffs,writeLead,follow} from './lead-writer.js?v=55'

import {loadTakes} from './lead-pick.js?v=55'
import {renderPerformance} from './lead-voice.js?v=55'
export function renderLine(line,rate,bpm,frames,idea,bank,progress=()=>{}){
  if(idea.version===2)return renderPerformance(line,rate,bpm,frames,idea,bank,progress).audio
  if(!bank||bank.length<14*3*18004)throw Error('Guitar samples did not load. Check your connection and retry.')
  const {amp,reverb}=idea.fx
  if(!(amp==='clean'||tones.some(t=>t.id===amp))||!(reverb>=0&&reverb<=100))throw Error('Choose a lead tone.')
  const beat=60/bpm,clean=cleanChannel(amp),airy=idea.style==='space',hard=idea.style==='heavy'
  const {events,tuning}=line
  const out=new Float32Array(frames)
  if(!events.length)return out
  // Skip silence ahead of a section solo and always leave its pickup in
  // the correct frame of the full arrangement. Return a mono lead stem.
  const start=Math.floor(events[0].at/4)*4
  const offset=Math.round(start*beat*rate)
  const end=Math.min(frames,Math.round((Math.ceil((events.at(-1).at+events.at(-1).len)/4)*4)*beat*rate))
  const count=end-offset
  const notes=events.map(e=>({...e,at:e.at-start,pitches:[tuning[e.notes[0].s]+e.notes[0].f]}))
  const dry=pickupTrack({events:notes,solo:true,start:start/4},beat,count,rate,bank)
  progress(.21)
  const drive=hard?68:airy?43:56
  const mic=new Amp(rate,amp,{drive,depth:51,reverb:0,compression:42,alternate:true,sustain:false})
  const air=new Reverb(rate,reverb)
  const neck=new Filter(rate,'lp',clean?5100:3970,.72)
  const high=new Filter(rate,'hp',128,.74)
  const sing=new Filter(rate,'peak',740,.83,2.1)
  const smooth=new Filter(rate,'peak',2920,1.35,clean?-1.4:-3.4)
  const top=new Filter(rate,'lp',clean?7700:5820,.74)
  const echoTone=new Filter(rate,'lp',2620,.7)
  const echoCut=new Filter(rate,'hp',360,.8)
  const delay=new Float32Array(Math.round(rate*beat*(airy?.75:idea.style==='blues'?.33:.75)))
  const amount=Math.sqrt(reverb/100)*(airy?.52:.34)
  const window=Math.round(rate*.12),blocks=[]
  let index=0,power=0,peak=0
  for(let i=0;i<count;i++){
    if(i%131072===0)progress(.21+.73*i/count)
    while(index+1<notes.length&&Math.round(notes[index+1].at*beat*rate)<=i)index++
    const note=notes[index],age=i/rate-note.at*beat,span=note.len*beat
    // Let connected notes pass through the amp together for a few
    // milliseconds. Only lift away early before a rest or muted stroke.
    const connected=!note.muted&&Math.abs((notes[index+1]?.at??Infinity)-note.at-note.len)<.01
    const edge=Math.min(span*.2,note.muted?.028:.052)
    const envelope=age<0?0:(connected?1:Math.max(0,Math.min(1,(span-age)/edge)))*(.78+.22*Math.exp(-age/.085))*(.4+.6*note.velocity)
    const x=.75*neck.tick(dry[i])+.25*dry[i]
    const driven=mic.tick(x*(clean?.78:.82))
    const body=top.tick(smooth.tick(sing.tick(high.tick(driven))))
    const y=(body+(clean?.045:.122)*Math.tanh(3.6*x))*envelope
    const tap=i%delay.length,tail=delay[tap]
    delay[tap]=echoTone.tick(echoCut.tick(y+tail*.32))
    const z=air.tick(y+tail*amount)
    out[offset+i]=z
    power+=z*z
    if((i+1)%window===0||i===count-1){
      const rms=Math.sqrt(power/window)
      blocks.push(rms);peak=Math.max(peak,rms);power=0
    }
  }
  if(!Number.isFinite(peak)||peak<.0001)throw Error('The lead came out silent. Try another tone.')
  const active=blocks.filter(x=>x>.14*peak).sort((a,b)=>a-b)
  const gain=Math.min(12,(clean?.137:.154)/active[Math.floor(active.length*.65)])
  for(let i=offset;i<end;i++){
    const x=out[i]*gain
    out[i]=(Math.abs(x)>.62?Math.sign(x)*(.62+.29*Math.tanh((Math.abs(x)-.62)/.29)):x)*Math.min(1,(end-i-1)/(.034*rate))
  }
  return out
}

export async function produce({raw,rate,bpm,frames,rows,parts,tuning,options,idea,info},progress){
  if(!idea){
    info??=analyseRiffs(raw,rate,bpm,rows,parts,tuning)
    idea=writeLead(info,rows,bpm,options)
  }
  const line=follow(idea,rows)
  const bank=idea.version===2?await loadTakes(idea.fx.amp):await loadGuitar()
  const tracks=idea.version===2?renderPerformance(line,rate,bpm,frames,idea,bank,progress):
    {audio:renderLine(line,rate,bpm,frames,idea,bank,progress)}
  return {idea,line,...tracks,info}
}
