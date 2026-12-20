import {validTuning,tunings} from './tuner.js?v=23'
import {boundedTempo} from './combine.js?v=23'
import {timeMap} from './timing.js?v=23'

// The displayed tempo matches what will play when this item opens.
export const riffBpm=item=>Math.round(boundedTempo(item.bpm)*100)/100
export const riffTuning=item=>validTuning(item.tuning)&&tunings[item.tuning].length?item.tuning:'Unknown'
const tuningOrder=[...Object.keys(tunings),'Unknown']
export function groupsFor(entries,by){
  const bpm=(a,b)=>riffBpm(a)-riffBpm(b)
  const strings=(a,b)=>tuningOrder.indexOf(riffTuning(a))-tuningOrder.indexOf(riffTuning(b))
  const first=by==='tuning'?strings:bpm,second=by==='tuning'?bpm:strings
  const groups=new Map()
  for(const item of [...entries].sort((a,b)=>first(a,b)||second(a,b)||b.date-a.date)){
    const key=by==='tuning'?riffTuning(item):riffBpm(item)+' BPM'
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(item)
  }
  return groups
}

// Only score the selected clean passage. The player's Tighten and mastering
// settings must never be able to improve a saved performance grade.
export function riffTiming(project){
  const {raw,rate,analysis,settings,song}=project
  if(song||!analysis?.peaks?.length||!raw?.length)return null
  const {score,count,hits,window,uncertain}=timeMap(raw,rate,analysis,{bpm:settings.bpm,grid:settings.grid||4}).before
  return count?{score,count,hits,ms:Math.round(window*1000),estimated:uncertain||!Number.isFinite((project.fullRiff?.analysis||analysis).gridStart)}:null
}
