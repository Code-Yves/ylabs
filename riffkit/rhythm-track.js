import {playSections,rideSections} from './production.js?v=56'
import {preview,arrange,render} from './drums.js?v=56'
import {guideEvents,scoreDrums} from './song.js?v=56'

// The same deterministic four bars feed practice, the record guide,
// the mixer and previews. Keep the phrase independent of pick detection.
export function beatPhrase(bpm,kit,settings,rate,studio=0,memo){
  if(settings.backing==='guide'){
    const events=guideEvents(bpm)
    const bar=render(events,240/bpm,rate,kit,'guide',studio,false,settings,memo)
    const rows=bar.map(row=>{
      const loop=new Float32Array(row.length*4)
      for(let i=0;i<4;i++)loop.set(row,i*row.length)
      return loop
    })
    const hits=[]
    for(let i=0;i<4;i++)for(const hit of events)hits.push({...hit,time:hit.time+i*bar[0].length/rate})
    return {rows,hits,barFrames:bar[0].length}
  }
  const a=preview(bpm)
  const hits=arrange(a,{...settings,bpm,practice:true,offset:0})
  return {hits,rows:render(hits,a.len,rate,kit,settings.kitTone,studio,true,settings,memo)}
}

const mod=(n,p)=>((n%p)+p)%p
export function repeatPhrase(phrase,data,rate,offset=0){
  const frames=Math.round(rate*data.len),period=phrase.rows[0].length
  // guideStart is the original downbeat, relative to this particular
  // excerpt. Reducing it to a one-bar phase would lose alternating fills.
  const snapped=!!data.barCount
  // The original capture, its crop and the rendered four-bar buffer
  // round independently. Preserve the exact kick frame when a cut
  // starts on bars 2–4, including a long take at a fractional BPM.
  const bar=240/data.bpm,barIndex=Math.round(-data.guideStart/bar)
  const onBar=snapped&&Math.abs(data.guideStart+barIndex*bar)*rate<2&&Math.abs(bar*4*rate-period)<3
  const sourceBar=phrase.barFrames||bar*rate
  const start=onBar?-Math.round(mod(barIndex,4)*sourceBar):Math.round(data.guideStart*rate)
  const move=Math.round(offset*rate/1000)
  const first=snapped?0:Math.max(0,start+move)
  const phase=snapped?start:start+move
  // Divide a snapped loop on *absolute* sample boundaries. A rounded
  // bar can be a sample shorter than the next. Borrow room tone at the
  // tail, never the following bar's kick. Audio and hit metadata share
  // these spans so bass ducking cannot move across a cut either.
  const spans=[]
  for(let dest=first,i=0;dest<frames;i++){
    const index=mod(barIndex+i,4)
    const src=onBar?Math.round(index*sourceBar):mod(dest-phase,period)
    const limit=onBar?Math.round((i+1)*bar*rate):dest+period-src
    const end=Math.min(frames,Math.max(dest+1,limit))
    const stop=onBar&&index<3?Math.round((index+1)*sourceBar):period
    const count=Math.min(end-dest,stop-src)
    spans.push({dest,src,count,end})
    dest=end
  }
  const rows=phrase.rows.map(loop=>{
    const dst=new Float32Array(frames)
    for(const {dest,src,count,end} of spans){
      dst.set(loop.subarray(src,src+count),dest)
      if(dest+count<end)dst.fill(loop[src+count-1],dest+count,end)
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
  for(const {dest,src,count} of spans){
    for(const hit of phrase.hits){
      const frame=Math.round(hit.time*rate)-src
      if(frame<0||frame>=count)continue
      const t=dest+frame
      hits.push({...hit,time:(snapped?mod(t+move,frames):t)/rate})
    }
  }
  if(snapped&&move)hits.sort((a,b)=>a.time-b.time)
  return {rows,hits}
}

export function rhythmTrack(data,settings,rate,kit,studio=0,song=null,loop=false,memo){
  if(!song&&Number.isFinite(data.guideStart)&&settings.bpm){
    const backing=settings.simpleBeat?'guide':'drums'
    const phrase=beatPhrase(settings.bpm,kit,{...settings,backing},rate,studio,memo)
    return repeatPhrase(phrase,data,rate,settings.offset)
  }
  // Free takes, metronome takes and older projects retain their adaptive
  // drummer. Arranged songs still get fills and section dynamics.
  const hits=song?scoreDrums(data,settings,song.version):arrange(data,settings)
  if(song)playSections(hits,data,studio)
  const rows=render(hits,data.len,rate,kit,settings.kitTone,studio,loop,settings,memo)
  if(song)rideSections(rows,data.layout,rate,studio,'drums')
  return {hits,rows}
}
