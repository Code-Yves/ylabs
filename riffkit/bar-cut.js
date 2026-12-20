// A saved riff has one immutable clean source and an optional bar selection.
// Compute endpoints on the sample clock so rounding never accumulates per bar.
const original=t=>t.fullRiff||{raw:t.raw,analysis:t.analysis}
export const barLabel=n=>n+(n===1?' bar':' bars')
export function planBars(t,settings=t.settings){
  if(t.song)return null
  const {raw,analysis}=original(t),rate=t.rate
  const bpm=settings.bpm||Math.round(analysis.bpm)
  if(!(bpm>=40&&bpm<=180&&rate>0&&raw?.length))return null
  const bar=240/bpm,first=analysis.peaks[0]?.[0]??0
  const guided=Number.isFinite(analysis.gridStart)
  // The recorder retains a short lead-in. Keep rests before an upbeat.
  // Free takes use the initial pick, including a little attack headroom.
  let origin=guided?analysis.gridStart:Math.max(0,first-.008)
  if(guided){
    origin+=Math.round((first-origin)/bar)*bar
    if(origin>first+.065&&origin>.32)origin-=bar
    if(first<origin&&origin-first<=.05)origin=Math.max(0,first-.005)
  }
  const start=Math.round(origin*rate)
  // Use the actual stop time for guided takes even if the silence detector
  // shortened the final rest. Ignore whole bars of trailing silence.
  const end=guided&&analysis.captureFrames?
    Math.min(analysis.captureFrames,raw.length+bar*rate*.75):raw.length
  const duration=(end-start)/rate
  const grace=Math.min(.4,bar/4)
  const bars=Math.max(1,Math.floor((duration+grace)/bar))
  return {start,frames:Math.round(rate*bars*bar),bars,bpm}
}

// Start and end refer to boundaries in the full take, never the last edit.
export function barRange(grid,rate,from,to){
  const first=Math.max(0,Math.min(grid.bars-1,Math.round(from)))
  const last=Math.max(first+1,Math.min(grid.bars,Math.round(to)))
  const samples=rate*240/grid.bpm
  return {...grid,start:grid.start+Math.round(first*samples),frames:Math.round((last-first)*samples),bars:last-first}
}
export function matchCut(a,b){
  return !a&&!b||!!a&&!!b&&a.start===b.start&&a.frames===b.frames&&a.bars===b.bars&&a.bpm===b.bpm
}
export function atTempo(t,settings){
  const grid=planBars(t,settings),prior=t.barCut
  if(!grid||!prior||matchCut(prior,planBars(t,{bpm:prior.bpm})))return grid
  // Retain the chosen passage when a mix tempo is corrected.
  const bar=t.rate*240/grid.bpm
  return barRange(grid,t.rate,(prior.start-grid.start)/bar,(prior.start+prior.frames-grid.start)/bar)
}

export function selectBars(t,cut){
  if(t.song)return t
  const {raw,analysis}=original(t)
  if(!cut){
    const {fullRiff,barCut,timeCut,...rest}=t
    return {...rest,raw,analysis,snapBars:false}
  }
  const {start,frames,bars,bpm}=cut,rate=t.rate
  const stop=Math.min(raw.length,start+frames),from=Math.max(0,start)
  const samples=new Float32Array(frames)
  if(stop>from)samples.set(raw.subarray(from,stop),from-start)
  // Taper only the boundaries. Keep the source, pitch and length intact.
  const tail=stop-start
  const fadeOut=Math.min(tail,Math.round(rate*.005)),fadeIn=Math.min(tail,Math.round(rate*.0008))
  for(let i=0;i<fadeOut;i++)samples[tail-i-1]*=.5-.5*Math.cos(Math.PI*i/fadeOut)
  for(let i=0;i<fadeIn;i++)samples[i]*=.5-.5*Math.cos(Math.PI*i/fadeIn)
  const shift=start/rate,len=frames/rate
  const peaks=[]
  for(const [time,w] of analysis.peaks){
    const at=time-shift
    if(at>=0&&at<len)peaks.push([at,w])
  }
  const {barCut,timeCut,...rest}=t
  if(!bars){
    const beats=(analysis.beats||[]).map(v=>v-shift)
    let first=0
    while(first+4<beats.length&&beats[first+4]<=0)first+=4
    const aligned={...analysis,len,lead:(analysis.lead||0)+shift,peaks,beats:beats.slice(first)}
    if(Number.isFinite(analysis.gridStart))aligned.gridStart=analysis.gridStart-shift
    if(Number.isFinite(analysis.guideStart))aligned.guideStart=analysis.guideStart-shift
    return {...rest,fullRiff:{raw,analysis},timeCut:cut,snapBars:false,raw:samples,analysis:aligned}
  }
  // Preserve the analysis loudness reference and place the drums and
  // timing meter on the same grid, including free-time recordings.
  const aligned={...analysis,len,bpm,gridStart:0,lead:(analysis.lead||0)+shift,
    peaks,beats:Array.from({length:bars*4+2},(_,i)=>i*60/bpm),barCount:bars}
  if(Number.isFinite(analysis.guideStart))aligned.guideStart=analysis.guideStart-shift
  // The cut can leave a few milliseconds before an early pick. A metronome
  // take has gridStart but no drum loop. Retain its count-in reference too.
  const reference=Number.isFinite(analysis.guideStart)?analysis.guideStart:analysis.gridStart
  if(Number.isFinite(reference)){
    const bar=240/bpm,phase=reference-shift
    const residual=phase-Math.round(phase/bar)*bar
    aligned.gridStart=Math.abs(residual)<1/rate?0:residual
  }
  return {...rest,fullRiff:{raw,analysis},barCut:cut,snapBars:true,raw:samples,analysis:aligned}
}

// Only the clean audio and a small edit record go to IndexedDB. Hydrate
// on every read, including the song builder, for identical loop lengths.
export function packRiff(t){
  if(!t.fullRiff)return t
  const {fullRiff,...project}=t
  return {...project,...fullRiff}
}
export function unpackRiff(t){
  const cut=t?.barCut||t?.timeCut
  return cut&&!t.song?selectBars(t,cut):t
}
