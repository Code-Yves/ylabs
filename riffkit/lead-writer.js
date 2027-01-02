// Original monophonic phrases, measured in beats. The event list drives both
// the pickup renderer and Stage. Only this small score is saved with a song.
import {rootNote} from './bass.js?v=56'
import {tunings} from './tuner.js?v=23'
import {pitchName,mod} from './stage-chart.js?v=29'

import {phrases} from './lead-phrases.js?v=55'
export const styles={metal:'Metal',blues:'Blues',acoustic:'Acoustic'}
const previous={melodic:'Melodic metal',heavy:'Heavy metal',blues:'Blues rock',shred:'Shred',space:'Atmospheric'}
export const styleTitle=idea=>(idea.version===1?previous:styles)[idea.style]
export const styleFor=idea=>idea?.version===2?idea.style:idea?.style==='blues'?'blues':idea?.style==='space'?'acoustic':'metal'
const presets={metal:['studio',28],blues:['combo',22],acoustic:['acoustic',32]}
export function liveVoice(idea){
  const {amp,reverb}=idea.fx
  if(idea.version===1)return {amp,reverb,drive:idea.style==='heavy'?68:idea.style==='space'?43:56,depth:51,compression:42}
  const soft=amp==='acoustic',blues=amp==='combo'
  return {amp,reverb,drive:blues?24:57,depth:47,compression:soft?17:blues?22:36}
}
export const keys=Array.from({length:12},(_,i)=>pitchName(i))
export const strings=Object.keys(tunings).filter(name=>tunings[name].length===6)
export function layout(song){
  let bar=0
  return song.sections.map(({riff,part,width,loops})=>{
    const group=song.groups[riff],start=bar,bars=width*loops
    bar+=bars
    return {start,bars,part,riff,width,take:group.takes[group.choice].start}
  })
}
export function sectionNames(rows){
  const seen=new Map()
  return rows.map(r=>{
    const n=(seen.get(r.part)||0)+1
    seen.set(r.part,n)
    return rows.some(o=>o!==r&&o.part===r.part)?r.part+' '+n:r.part
  })
}
const minor=[0,2,3,5,7,8,10],major=[0,2,4,5,7,9,11]
const tone=n=>mod(n,12)
function infer(notes){
  const mass=new Float64Array(12)
  for(const n of notes)mass[tone(n.note)]+=n.weight
  let best=-Infinity,tonic=0,bright=false
  // Power chords have no third. Prefer a minor centre when the riff
  // leaves that choice open. Let the downbeats and recurring roots vote.
  for(let t=0;t<12;t++)for(const [isMajor,scale] of [[false,minor],[true,major]]){
    const vote=i=>mass[tone(t+i)]
    const chord=scale.reduce((v,i)=>v+vote(i),0)
    const value=chord+vote(0)*.7+vote(7)*.18+vote(isMajor?4:3)*.14
      -vote(isMajor?3:4)*.48+(tone(notes[0].note)===t?.36:0)+(isMajor?0:.08)
    if(value>best){tonic=t;bright=isMajor;best=value}
  }
  return {tonic,bright}
}
export function analyseRiffs(raw,rate,bpm,rows,parts,tuning){
  const beat=60/bpm,notes=[]
  for(const [i,row] of rows.entries()){
    // Use the actual arranged, dry guitar. Inspect the strongest onset
    // of each eighth and probe ringing notes between attacks.
    const start=row.start*4,slots=row.bars*8
    const attacks=new Map()
    for(const [time,power] of parts[i].peaks){
      const k=Math.round(time/beat*2)
      if(k>=0&&k<slots&&(!attacks.has(k)||power>attacks.get(k).power))attacks.set(k,{time,power})
    }
    for(let k=0;k<slots;k++){
      const a=attacks.get(k)
      if(!a&&k%2)continue
      const at=Math.max(0,start*beat+(a?a.time:k*beat/2+.012))
      const note=rootNote(raw,rate,at,at+Math.min(.15,beat*.46))
      if(note==null)continue
      const accent=k%8===0?1.7:k%2?.62:1
      notes.push({at:start+k/2,note,weight:accent*(a?1.15:.7),pick:!!a})
    }
  }
  if(!notes.length)throw Error('No clear guitar notes found. Try a riff with a stronger signal.')
  const lowD=notes.some(n=>n.note===38)
  const guessed=strings.includes(tuning)?tuning:lowD?'Drop D':'E standard'
  return {...infer(notes),notes,tuning:guessed}
}

// New scores always use the intermediate fret and speed constraints.
// Saved v1 scores remain scores: never rewrite them on load or re-amp.
export function writeLead(info,rows,bpm,options){
  const {scope=-1,seed=0,key=-1,tuning:choice}=options
  const style=Object.hasOwn(styles,options.style)?options.style:styleFor(options)
  const tonic=key<0?info.tonic:key,bright=!!(key<0?info.bright:options.major)
  const name=strings.includes(choice)?choice:info.tuning
  const [amp,reverb]=presets[style]
  const events=phrases({notes:info.notes,rows,scope,bpm,seed,style,tonic,bright,tuning:tunings[name]})
  if(!events.length)throw Error('Choose a section with music to generate a lead.')
  return {version:2,rows,bpm,events,style,level:1,scope,seed,tonic,bright,name,fx:options.fx||{amp,reverb},key,autoTuning:!choice}
}

// Match by the source take, not the previous timeline. Keep the original
// score for undo. A new, unrelated riff is left clear until regeneration.
export function follow(idea,rows){
  if(![1,2].includes(idea.version)||!strings.includes(idea.name)||!Object.hasOwn(idea.version===1?previous:styles,idea.style)||
    !Array.isArray(idea.events)||idea.events.length>4000||!Array.isArray(idea.rows)||idea.rows.length>512||
    !idea.events.every(e=>Number.isFinite(e.at)&&e.at>=0&&e.at<600&&e.len>0&&e.len<=4&&
    e.velocity>0&&e.velocity<=1.2&&(!e.bend||e.bend===2||idea.version===2&&e.bend===1)&&e.notes?.length===1&&
    e.notes.every(n=>Number.isInteger(n.s)&&n.s>=2&&n.s<=5&&Number.isInteger(n.f)&&n.f>=0&&n.f<=21)))
    throw Error('This saved lead could not be read. You can generate another.')
  const events=[]
  let scope=-1
  const same=(a,b)=>a.riff===b.riff&&a.take===b.take&&a.width===b.width&&a.part===b.part
  const matches=(a,b)=>a.riff===b.riff&&a.take===b.take&&a.width===b.width
  const occurrence=(list,i)=>list.slice(0,i).filter(r=>same(r,list[i])).length
  for(const [i,row] of rows.entries()){
    const exact=idea.rows.filter(r=>same(row,r))
    const from=exact[occurrence(rows,i)]||exact.at(-1)||
      (idea.scope===-1&&idea.rows.find(r=>matches(row,r)))
    if(!from)continue
    if(idea.scope!==-1){
      if(from!==idea.rows[idea.scope]||scope!==-1)continue
      scope=i
    }
    if(!(Number.isInteger(from.bars)&&from.bars>=1&&from.bars<=150))throw Error('Invalid lead length.')
    const start=from.start*4,beats=from.bars*4
    const phrase=idea.events.filter(e=>e.at>=start&&e.at<start+beats)
    for(let repeat=0;repeat<row.bars*4;repeat+=beats){
      for(const e of phrase){
        const rel=e.at-start+repeat
        if(rel>=row.bars*4)break
        events.push({...e,at:row.start*4+rel,len:Math.min(e.len,row.bars*4-rel)})
        if(events.length>4000)throw Error('Too many notes in this arrangement.')
      }
    }
  }
  return {events,scope,rows,tuning:tunings[idea.name]}
}
