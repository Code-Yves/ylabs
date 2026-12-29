// Original monophonic phrases, measured in beats. The event list drives both
// the pickup renderer and Stage. Only this small score is saved with a song.
import {rootNote} from './bass.js?v=28'
import {tunings} from './tuner.js?v=23'
import {pitchName,mod,clamp} from './stage-chart.js?v=29'

export const styles={
  melodic:'Melodic metal',heavy:'Heavy metal',blues:'Blues rock',
  shred:'Shred',space:'Atmospheric'
}
export const levels=['Beginner','Intermediate','Advanced']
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
function random(seed){
  return ()=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return seed/4294967296
  }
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

const profiles={
  // Onsets describe one bar. Follow-up bars use different cadences and
  // repeated sections refer back to the same rhythmic motif.
  melodic:[[0,1,1.5,2.5,3],[0,.5,1,2.5],[.5,1.5,2,2.5,3.5],[0,1.5,2,3]],
  heavy:[[0,.5,1.5,2,2.5,3.5],[0,.75,1.5,2.5,3],[0,.5,1,1.5,3],[0,1,1.5,2,3.5]],
  blues:[[0,1,5/3,2,3],[2/3,1,2,8/3,3],[0,2/3,1,2.5],[1/3,2/3,1,5/3,2,3]],
  shred:[[0,.5,1,1.5,2,2.5,3,3.5],[0,.5,1,2,2.5,3,3.5],[.5,1,1.5,2,2.5,3],[0,.5,1,1.5,2.5,3,3.5]],
  space:[[0,2.5],[0,1.5,3],[.5,2],[0,2,3.5]]
}
function rhythm(style,level,dice,answer,peak,beat){
  const choose=a=>a[Math.floor(dice()*a.length)]
  let t=choose(profiles[style]).slice()
  if(level===0){
    t=choose(style==='space'?[[0,2],[0],[1,3]]:[[0,1,2],[0,2,3],[0,1.5,3],[0,2],[1,2,3]]).slice()
  }else if(level===2&&style!=='space'){
    const fill=style==='shred'?4:style==='heavy'||peak?2:1
    const q=style==='blues'?1/3:.25
    const first=Math.floor(dice()*(5-fill))
    for(let j=first;j<first+fill;j++)for(let k=0;k<1-.001;k+=q)t.push(j+k)
    t.sort((a,b)=>a-b)
  }
  if(answer)t=t.filter(v=>v<=(style==='space'?1.5:style==='shred'?3:2.5))
  if(!t.length)t=[0]
  // Never ask a beginner to play sixteenths at high tempo.
  const gap=[.335,.148,.073][level]/beat
  const out=[]
  for(const v of t)if(v<4&&(!out.length||v>=out.at(-1)+gap-.001))out.push(v)
  return out
}
function lineFor(events,tuning,level,centre){
  // Optimise a whole fingering path. Penalize unnecessary crossings,
  // string skips and big shifts that leave too little time to change position.
  const states=[]
  for(const [i,e] of events.entries()){
    const positions=[]
    for(let s=2;s<6;s++){
      const f=e.target-tuning[s]
      if(f<1||f>(level===0?15:20))continue
      for(const bend of e.allowBend&&f>=7&&s>=3?[2,0]:[0]){
        const fret=f-bend
        let cost=Math.abs(fret-centre)*.47+(s===2?.6:0)+(e.allowBend&&!bend?3.4:0)
        let prev=null,least=Infinity
        if(i)for(const last of states[i-1]){
          const dt=e.at-events[i-1].at
          const reach=Math.abs(last.f-fret),skip=Math.abs(last.s-s)
          const move=reach*.32+skip*.77+Math.max(0,skip-1)**2*2+Math.max(0,reach-(level===0?2:3))**2*1.3
          const c=last.cost+move*(dt>1.3?.32:dt<.49?1.6:1)
          if(c<least){prev=last;least=c}
        }
        positions.push({s,f:fret,bend,cost:cost+(prev?least:0),prev})
      }
    }
    if(!positions.length)throw Error('This phrase is out of range for the selected tuning.')
    states.push(positions)
  }
  let pos=states.at(-1).reduce((a,b)=>a.cost<b.cost?a:b)
  for(let i=events.length-1;i>=0;i--){
    const e=events[i]
    e.notes=[{s:pos.s,f:pos.f}]
    if(pos.bend)e.bend=pos.bend
    delete e.target;delete e.allowBend
    pos=pos.prev
  }
}

export function writeLead(info,rows,bpm,options){
  const {seed,style,level,scope}=options
  const tonic=options.key<0?info.tonic:options.key
  const bright=options.key<0?info.bright:options.major
  const name=strings.includes(options.tuning)?options.tuning:info.tuning
  const tuning=tunings[name],beat=60/bpm
  const simple=level===0||style==='blues'
  const scale=simple?(bright?[0,2,4,7,9]:[0,3,5,7,10]):bright?major:minor
  const centre=level===0?6:style==='shred'?12:style==='heavy'?7:9
  const low=Math.max(56,tuning[3]+(level===0?3:2)),high=Math.min(level===0?73:79,tuning[5]+(level===0?12:17))
  const steps=Array.from({length:high-low+1},(_,i)=>low+i).filter(p=>scale.includes(tone(p-tonic)))
  const motif=random(seed)
  const turns=[1,2,0,-1,1,-2,2,1,-1,-2,1,0]
  const shape=Array.from({length:12},(_,i)=>i===0?0:turns[Math.floor(motif()*turns.length)])
  const sign=motif()>.5?1:-1,home=.40+motif()*.25
  const events=[]
  let cursor=0
  for(const [i,section] of rows.entries()){
    if(scope!==-1&&scope!==i)continue
    const peak=/chorus|solo|outro/i.test(section.part)
    const sparse=/verse|breakdown/i.test(section.part)
    const dice=random(seed+section.riff*139+section.part.length*13)
    const motifLength=Math.min(4,section.bars)
    const rhythms=Array.from({length:motifLength},(_,b)=>rhythm(style,level,dice,b%2===1,peak,beat))
    let index=Math.floor((home+(peak?.13:sparse?-.14:0))*(steps.length-1))
    let prev=null
    const first=events.length
    for(let b=0;b<section.bars;b++){
      const down=4*(section.start+b),last=b===section.bars-1
      const phrase=b%motifLength
      let ticks=rhythms[phrase].slice()
      if(sparse&&b%2===1&&style!=='shred')ticks=ticks.slice(0,2)
      if(last&&ticks.length>2)ticks=ticks.filter(t=>t<=(level===2?3:2.5))
      if(last&&b===0&&ticks[0]>.9)ticks.unshift(0)
      const reply=(Math.floor(b/motifLength)%2===1)
      if(reply&&ticks.length>3&&dice()>.4)ticks.splice(1,1)
      for(let j=0;j<ticks.length;j++){
        const t=ticks[j],at=down+t,end=j===ticks.length-1,land=last&&end
        while(cursor+1<info.notes.length&&info.notes[cursor+1].at<=at+.05)cursor++
        const anchor=info.notes[cursor],pc=tone(anchor.note)
        const hasRoot=Math.abs(anchor.at-at)<2.1||anchor.at>=down
        const strong=j===0||land||Number.isInteger(t)&&t%2===0
        const dir=(phrase%2?-sign:sign)*(reply&&phrase%2?-1:1)
        let move=shape[(j+phrase*3)%shape.length]*dir
        if(style==='shred'&&j>0)move=dir*(Math.floor(j/4)%2?-1:1)
        if(level===0)move=Math.sign(move)
        let next=index+move
        if(next>=steps.length||next<0)next=index-move
        const pool=steps.slice()
        // A chromatic power chord can fall outside the global key.
        // Resolve onto its root, with a fifth as a second stable option.
        if(hasRoot&&strong)for(let p=low;p<=high;p++)
          if(tone(p)===pc&&!pool.includes(p))pool.push(p)
        let best=-Infinity,target
        for(const p of pool){
          const interval=tone(p-pc)
          const stable=interval===0||interval===7
          const jump=prev===null?0:Math.abs(prev-p)
          let score=-Math.abs(p-steps[clamp(next,0,steps.length-1)])*.72+dice()*.93
          if(hasRoot&&strong)score+=interval===0?4.8:interval===7?3.7:interval===5?.54:-1.7
          if(hasRoot&&!stable&&[1,6,11].includes(interval))score-=strong?3:1
          if(!hasRoot&&strong&&[0,7].includes(tone(p-tonic)))score+=2
          if(land&&tone(p)===tonic&&(!hasRoot||stable||interval===5))score+=4
          if(p===prev)score-=style==='heavy'?1:3.4
          score-=Math.max(0,jump-(level===0?4:strong?7:5))**2*.65
          if(score>best){best=score;target=p}
        }
        index=steps.reduce((a,v,k)=>Math.abs(v-target)<Math.abs(steps[a]-target)?k:a,0)
        prev=target
        const room=(ticks[j+1]??4)-t
        const gap=end&&!land?(style==='heavy'?.52:style==='space'?.12:phrase%2?.48:.22):0
        const len=Math.max(.12,room-Math.min(room*.44,gap))
        const sustain=len*beat>.37
        const allowBend=level>0&&sustain&&target>=63&&style!=='space'&&(dice()<(style==='blues'?.67:.34)||land&&b>0)
        const velocity=clamp((strong?1:.85)+.1*(dice()-.45)-(style==='space'?.12:0),.63,1.07)
        events.push({at,len,target,velocity,allowBend,vibrato:sustain&&style!=='heavy'&&level>0,muted:style==='heavy'&&!strong&&len*beat<.32})
      }
    }
    lineFor(events.slice(first),tuning,level,centre)
  }
  if(!events.length)throw Error('Choose a section with music to generate a lead.')
  const fx=options.fx||{amp:style==='blues'?'clean':style==='heavy'?'chug':style==='shred'?'razor':'studio',reverb:style==='space'?54:style==='heavy'?12:style==='blues'?28:24}
  return {version:1,rows,bpm,events,style,level,scope,seed,tonic,bright:!!bright,name,fx,key:options.key,autoTuning:!options.tuning}
}

// Match by the source take, not the previous timeline. Keep the original
// score for undo. A new, unrelated riff is left clear until regeneration.
export function follow(idea,rows){
  if(idea.version!==1||!strings.includes(idea.name)||!Object.hasOwn(styles,idea.style)||
    !Array.isArray(idea.events)||idea.events.length>4000||!Array.isArray(idea.rows)||idea.rows.length>512||
    !idea.events.every(e=>Number.isFinite(e.at)&&e.at>=0&&e.at<600&&e.len>0&&e.len<=4&&
    e.velocity>0&&e.velocity<=1.2&&(!e.bend||e.bend===2)&&e.notes?.length===1&&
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
