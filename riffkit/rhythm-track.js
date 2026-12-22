import {preview,arrange,render} from './drums.js?v=25'
import {guideEvents,scoreDrums} from './song.js?v=25'

// The same deterministic four bars feed practice, the record guide,
// the mixer and previews. Keep the phrase independent of pick detection.
export function beatPhrase(bpm,kit,settings,rate,studio=0){
  if(settings.backing==='guide'){
    const events=guideEvents(bpm)
    const bar=render(events,240/bpm,rate,kit,'guide',studio,false,settings)
    const rows=bar.map(row=>{
      const loop=new Float32Array(row.length*4)
      for(let i=0;i<4;i++)loop.set(row,i*row.length)
      return loop
    })
    const hits=[]
    for(let i=0;i<4;i++)for(const hit of events)hits.push({...hit,time:hit.time+i*bar[0].length/rate})
    return {rows,hits}
  }
  const a=preview(bpm)
  const hits=arrange(a,{...settings,bpm,practice:true,offset:0})
  return {hits,rows:render(hits,a.len,rate,kit,settings.kitTone,studio,true,settings)}
}

const mod=(n,p)=>((n%p)+p)%p
export function repeatPhrase(phrase,data,rate,offset=0){
  const frames=Math.round(rate*data.len),period=phrase.rows[0].length
  // guideStart is the original downbeat, relative to this particular
  // excerpt. Reducing it to a one-bar phase would lose alternating fills.
  const start=Math.round(data.guideStart*rate),move=Math.round(offset*rate/1000)
  const snapped=!!data.barCount
  const first=snapped?0:Math.max(0,start+move)
  const phase=snapped?start:start+move
  const rows=phrase.rows.map(loop=>{
    const dst=new Float32Array(frames)
    for(let dest=first;dest<frames;){
      const src=mod(dest-phase,period),count=Math.min(frames-dest,period-src)
      dst.set(loop.subarray(src,src+count),dest)
      dest+=count
    }
    if(snapped){
      // Join non-four-bar selections over a few milliseconds of room tone.
      // Do this before rotating so a negative offset keeps the first kick.
      if(Math.abs(frames-Math.round(frames/period)*period)>2){
        const fade=Math.min(frames,Math.round(.004*rate))
        for(let i=0;i<fade;i++){
          const at=frames-fade+i
          dst[at]+=(loop[mod(i-fade-phase,period)]-dst[at])*(i/fade)
        }
      }
      if(move){
        const shift=mod(move,frames)
        const end=dst.slice(frames-shift)
        dst.copyWithin(shift,0,frames-shift)
        dst.set(end)
      }
    }else{
      const n=Math.min(frames-first,Math.round(rate*.004))
      for(let j=0;j<n;j++){
        if(first===0&&phase<0)dst[j]*=j/n
        dst[frames-j-1]*=j/n
      }
    }
    return dst
  })
  // Bass ducking must follow the audible kick, even after a time trim.
  const hits=[]
  for(let base=phase+Math.floor((first-phase)/period)*period;base<frames;base+=period){
    for(const hit of phrase.hits){
      const t=base+Math.round(hit.time*rate)
      if(t>=first&&t<frames)hits.push({...hit,time:(snapped?mod(t+move,frames):t)/rate})
    }
  }
  if(snapped&&move)hits.sort((a,b)=>a.time-b.time)
  return {rows,hits}
}

export function rhythmTrack(data,settings,rate,kit,studio=0,song=null,loop=false){
  if(!song&&Number.isFinite(data.guideStart)&&settings.bpm){
    const backing=settings.simpleBeat?'guide':'drums'
    const phrase=beatPhrase(settings.bpm,kit,{...settings,backing},rate,studio)
    return repeatPhrase(phrase,data,rate,settings.offset)
  }
  // Free takes, metronome takes and older projects retain their adaptive
  // drummer. Arranged songs still get fills and section dynamics.
  const hits=song?scoreDrums(data,settings,song.version):arrange(data,settings)
  const rows=render(hits,data.len,rate,kit,settings.kitTone,studio,loop,settings)
  return {hits,rows}
}
