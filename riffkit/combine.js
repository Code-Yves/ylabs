import {align,timeMap,timedAnalysis} from './timing.js?v=23'

// Count fast analyses in half time. Keep the same beat phase and the
// original recording. User-entered tempo is constrained on the controls.
export function boundedTempo(value){
  let n=Number.isFinite(+value)&&+value>0?+value:120
  while(n>180)n/=2
  return Math.max(40,n)
}
export function normalizeTempo(a,settings,rate=44100){
  if(!a.groups){
    const tempo=boundedTempo(a.bpm)
    if(tempo<a.bpm&&a.beats){
      const factor=Math.round(a.bpm/tempo)
      a.beats=a.beats.filter((_,i)=>i%factor===0)
    }
    a.bpm=tempo
    return
  }
  if(a.bpm<=180)return
  // Older, manually timed songs retain their bar structure at the new cap.
  const ratio=a.bpm/180
  a.source=stretch(a.source,ratio,rate)
  for(const group of a.groups)for(const take of group.takes){
    take.start*=ratio
    for(const bar of take.attacks)for(const edge of bar)edge[0]*=ratio
  }
  a.start*=ratio
  if(a.lead!=null)a.lead*=ratio
  settings.bpm=a.bpm=180
}

// Waveform similarity overlap-add. Snap each grain to the best matching
// waveform locally, but derive every nominal position from the song clock.
export function stretch(input,ratio,rate){
  if(Math.abs(1-ratio)<.00001)return input
  const n=Math.round(input.length*ratio),output=new Float32Array(n)
  const hop=Math.round(rate*.018),radius=Math.round(rate*.007)
  const window=Float32Array.from({length:hop},(_,i)=>.5-.5*Math.cos(i*Math.PI/hop))
  output.set(input.subarray(0,Math.min(n,2*hop)))
  for(let i=hop;i<n;i+=hop){
    const ref=Math.round(i/ratio),size=Math.min(hop,n-i,input.length-ref)
    if(size<=0)break
    let best=ref,score=-Infinity
    const test=(pos,step)=>{
      if(pos<0||pos+size>input.length)return
      let a=0,b=0,c=0
      for(let j=0;j<size;j+=step){
        const x=output[i+j],y=input[pos+j]
        a+=x*x;b+=y*y;c+=x*y
      }
      const match=2*c/(a+b+1e-9)-.06*Math.abs(pos-ref)/radius
      if(match>score){best=pos;score=match}
    }
    for(let shift=-radius;shift<=radius;shift+=5)test(ref+shift,10)
    const coarse=best
    score=-Infinity
    for(let shift=-5;shift<=5;shift++)test(coarse+shift,3)
    const len=Math.min(2*hop,n-i,input.length-best)
    for(let j=0;j<len;j++)output[i+j]+=((input[best+j]||0)-output[i+j])*(j<hop?window[j]:1)
  }
  return output
}

// Render edits on a working copy. Re-timing a song never modifies a saved riff.
function approvedClip(clip){
  if(!clip?.settings?.tighten||!clip?.analysis||!clip?.raw?.length)return clip
  const plan=timeMap(clip.raw,clip.rate,clip.analysis,clip.settings)
  return {...clip,raw:align(clip.raw,clip.rate,plan),analysis:timedAnalysis(clip.analysis,plan)}
}
function clipInfo(clip,bpm,rate){
  if(!clip?.raw?.length||!clip.analysis)throw Error('A selected riff is missing. Select your riffs again.')
  const {settings,analysis,raw}=clip
  const tempo=boundedTempo(settings.bpm||analysis.bpm),duration=240/tempo
  if(clip.barCut){
    const {bars}=clip.barCut
    return {clip,origin:0,bars,ratio:tempo/bpm,frames:Math.round(bars*240/bpm*rate)}
  }
  // A recorded grid can fall slightly before the trimmed source begins.
  // Keep the pick transient when the downbeat falls just inside the trim.
  const first=analysis.peaks[0]?.[0]||0
  let origin=analysis.gridStart??first
  origin+=Math.round((first-origin)/duration)*duration
  // Ignore activity in the recording's short count-in handle when
  // selecting the first bar. Otherwise a pluck just ahead of beat one
  // would insert an entire empty bar.
  if(origin>first+.065&&origin>.32)origin-=duration
  if(origin>first&&origin-first<=.065)origin=first
  const end=raw.length/clip.rate-origin
  const finalAttack=(analysis.peaks.at(-1)?.[0]??0)-origin
  const bars=Math.max(1,Math.round(end/duration),Math.ceil((finalAttack-.045)/duration))
  const frames=Math.round(bars*240/bpm*rate)
  return {clip,origin,bars,ratio:tempo/bpm,frames}
}
function groupFor(meta,source,offset,rate,bpm,barIndex){
  const {clip,origin,bars,ratio,frames}=meta
  const input=new Float32Array(Math.round(frames/ratio))
  const scale=clip.rate/rate,start=origin*clip.rate
  for(let j=0;j<input.length;j++){
    const p=start+j*scale,i=Math.floor(p)
    if(i<0||i>=clip.raw.length)continue
    input[j]=clip.raw[i]+(p-i)*((clip.raw[i+1]??clip.raw[i])-clip.raw[i])
  }
  const samples=stretch(input,ratio,rate)
  source.set(samples.subarray(0,frames),offset)
  const attacks=Array.from({length:bars},()=>[])
  const levels=Array.from({length:bars},()=>Array(16).fill(0))
  const bar=240/bpm
  for(const [t,w] of clip.analysis.peaks){
    const time=(t-origin)*ratio,b=Math.floor(time/bar)
    if(b>=0&&b<bars)attacks[b].push([time-b*bar,w])
  }
  let energy=0,peak=0,clipped=0
  for(let j=0;j<frames;j++){
    const value=source[offset+j],bin=Math.floor(j*bars*16/frames)
    if(Math.abs(value)>.985)clipped++
    energy+=value*value
    levels[bin>>4][bin%16]+=value*value
    peak=Math.max(peak,Math.abs(value))
  }
  let active=0
  const max=Math.max(1e-10,...levels.flat())
  for(const row of levels)for(let k=0;k<16;k++){
    row[k]=Math.sqrt(row[k]/max)
    if(row[k]>.08)active++
  }
  const take={bar:barIndex,start:offset/rate,score:1,density:clip.analysis.peaks.length/bars,
    rms:Math.sqrt(energy/frames),peak,fill:active/(16*bars),clipping:clipped/frames,attacks,levels}
  const {style,beat,variation,intensity,double,simpleBeat,offset:shift}=clip.settings
  const phase=Number.isFinite(clip.analysis.guideStart)&&clip.settings.bpm?
    (origin-clip.analysis.guideStart)*ratio/bar:undefined
  const rhythm=Object.fromEntries(Object.entries({style,beat,variation,intensity,double,simpleBeat,phase,offset:shift||0}).filter(([,v])=>v!=null))
  return {bars,best:0,choice:0,name:clip.name,tuning:clip.tuning,libraryId:clip.id,libraryDate:clip.date,rhythm,originalBpm:ratio*bpm,takes:[take]}
}

export function combineRiffs(items,bpm,rate=44100){
  if(!items.length)throw Error('Select one or more saved riffs.')
  if(!(bpm>=40&&bpm<=180))throw Error('Choose a tempo from 40 to 180 BPM.')
  const parts=items.map(item=>clipInfo(approvedClip(item),bpm,rate))
  const barCount=parts.reduce((total,p)=>total+p.bars,0)
  if(barCount*240/bpm>180)throw Error('These riffs exceed three minutes together. Select fewer riffs or raise the song tempo.')
  // A short silent handle prevents crossfades from borrowing another riff.
  const handle=Math.ceil(rate*.012)
  const length=parts.reduce((total,p)=>total+p.frames+handle,0)
  const source=new Float32Array(length)
  let offset=0,index=0
  const groups=parts.map(p=>{
    offset+=handle
    const group=groupFor(p,source,offset,rate,bpm,index)
    offset+=p.frames;index+=p.bars
    return group
  })
  return {source,bpm,groups,version:0,width:0,barCount,start:0,lead:0}
}

// Keep the current performances and their timing intact. Add only the new
// riff, tightened and stretched once from its saved, clean source.
export function appendRiff(song,clip,rate){
  if(!clip||clip.song)throw Error('Choose a saved riff.')
  const existing=song.groups.findIndex(g=>clip.id&&g.libraryId===clip.id&&g.libraryDate===clip.date&&!g.excluded)
  if(existing>=0)return {song,riff:existing}
  const addition=combineRiffs([clip],song.bpm,rate)
  const frames=song.source.length+addition.source.length
  if(frames>rate*190||song.groups.length>=256)throw Error('The song source is full. Choose a shorter riff.')
  const source=new Float32Array(frames)
  source.set(song.source);source.set(addition.source,song.source.length)
  const group=addition.groups[0],offset=song.barCount||0
  for(const take of group.takes){
    take.start+=song.source.length/rate
    take.bar+=offset
  }
  return {song:{...song,source,barCount:offset+group.bars,groups:[...song.groups,group]},riff:song.groups.length}
}

// Always stretch from the session source while editing, even after a
// series of tempo changes. Avoid storing a second long source on disk.
const originals=new WeakMap()
export function retimeSong(song,bpm,rate){
  if(!(bpm>=40&&bpm<=180))throw Error('Choose a tempo from 40 to 180 BPM.')
  if(bpm===song.bpm)return song
  const {source,...meta}=song,copy=structuredClone(meta)
  const base=originals.get(source)||{source,bpm:song.bpm}
  const ratio=song.bpm/bpm
  copy.source=stretch(base.source,base.bpm/bpm,rate)
  originals.set(copy.source,base)
  for(const group of copy.groups)for(const t of group.takes){
    t.start*=ratio
    for(const bar of t.attacks)for(const edge of bar)edge[0]*=ratio
  }
  for(const key of ['start','lead'])if(copy[key]!=null)copy[key]*=ratio
  copy.bpm=bpm
  return copy
}

// Preserve the source beat on automatically identified phrases.
export function inheritRhythms(song,parts){
  const sources=song.groups.flatMap(g=>g.takes.map(t=>({time:t.start,rhythm:t.rhythm||g.rhythm}))).sort((a,b)=>a.time-b.time)
  for(const group of parts.groups)for(const t of group.takes){
    const source=sources.findLast(r=>r.time<=t.start+.03)||sources[0]
    if(!source?.rhythm)continue
    t.rhythm={...source.rhythm}
    if(Number.isFinite(t.rhythm.phase))t.rhythm.phase+=(t.start-source.time)*song.bpm/240
  }
}
