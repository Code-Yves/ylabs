import {rideSections} from './production.js?v=56'
import {cleanChannel} from './amp.js?v=56'
import {align,timeMap,timedAnalysis} from './timing.js?v=23'
import {canDouble,compose,partner} from './song.js?v=56'
import {processGuitars,leadInput} from './reamp.js?v=56'
import {rhythmTrack} from './rhythm-track.js?v=56'
import {strength,finishBass,linkBass} from './finish.js?v=28'
import {bassEvents,bassTrack} from './bass.js?v=56'
import {studioBalance,mixGains,headroom} from './master.js?v=54'
import {ceiling} from './sound.js?v=56'

// Share timing, alternate takes and doubling with the editor. All offsets
// refer to the selected clip, never to the full take behind a saved cut.
// A plan is tied to a specific trim and timing grid. Tone and room
// changes can reuse the aligned take and the assembled second performance.
const sources=new WeakMap()
export function guitarInput({raw,rate,analysis,song},settings,plan,doubleTrack){
  const key=[raw,rate,song,settings.bpm,settings.grid,settings.tighten]
  let pair=sources.get(plan)
  if(!pair||key.some((v,i)=>v!==pair.key[i])){
    pair={key,left:align(raw,rate,plan)}
    if(raw.length<=4200000)sources.set(plan,pair)
  }
  const soloSpans=[]
  let other=null
  if(doubleTrack&&canDouble(song)){
    if(!pair.right){
      const b=compose(song,rate,true)
      pair.right=align(b.raw,rate,timeMap(b.raw,rate,b.analysis,settings))
    }
    other=pair.right
    song.sections.forEach((section,i)=>{
      if(partner(song.groups[section.riff]))return
      const {start,len}=analysis.layout[i]
      soloSpans.push([start,start+len])
    })
  }
  const layout=song&&strength(settings)?analysis.layout.map(({start,len,part})=>({start,len,part})):null
  return {...settings,raw:pair.left,other,rate,gain:analysis.gain,soloSpans,doubleTrack,layout}
}

// Isolated render for the save dialog and the saved list. Never replace
// the active transport's buffers, faders or playhead to audition a take.
export function previewStems(project,settings,kit,bank,plan,guitar){
  const {raw,analysis,rate,song}=project,studio=strength(settings)
  const data=timedAnalysis(analysis,plan)
  const {hits,rows:drums}=rhythmTrack(data,settings,rate,kit,studio,song,!!project.barCut)
  let bass=null,reference=null
  if(settings.autoBass&&bank){
    const notes=bassEvents(raw,rate,plan)
    if(notes.length){
      bass=bassTrack(raw.length,rate,notes,bank)
      if(settings.studioMix){
        const ready=finishBass(bass,rate,cleanChannel(settings.amp))
        reference=ready.full
        bass=linkBass(ready,rate,hits,!settings.muteD&&settings.drums>0)
        if(song)rideSections([bass],data.layout,rate,studio,'bass')
      }
    }
  }
  const trim=studioBalance(guitar,drums,reference,rate,studio,project.lead,project.leadRight)
  const gains=mixGains(settings,trim,studio,!!bass,!!project.lead)
  return {guitar,drums,bass,gains,studio,scale:trim.scale}
}

// Fold the mix into two channels at the same levels as the WAV export.
// Reuse the drum buffers to limit the memory cost on phones.
export function renderSaved({project,settings,kit,bank}){
  if(project.lead&&project.leadFX&&!project.leadSource){
    const [lead]=processGuitars(leadInput(project.lead,project.rate,project.leadFX))
    project={...project,lead,leadSource:project.lead}
  }
  if(project.song&&!project.raw)Object.assign(project,compose(project.song,project.rate))
  const {raw,analysis,rate,song}=project
  const plan=timeMap(raw,rate,analysis,settings)
  const doubleTrack=!!(settings.doubleTrack&&(settings.studioMix?strength(settings):song&&settings.amp!=='dry'))
  const guitar=processGuitars(guitarInput(project,settings,plan,doubleTrack))
  const {drums,bass,gains:[g,d,b,a],studio}=previewStems(project,settings,kit,bank,plan,guitar)
  if(!g&&!d&&!b&&!a)throw Error('This mix is muted. Tap its name to adjust the levels.')
  const level=1-(1-headroom)*studio
  drums.forEach((row,c)=>{
    const input=guitar[c]||guitar[0],lead=c&&project.leadRight||project.lead
    for(let i=0;i<row.length;i++){
      const mix=(input[i]||0)*g+row[i]*d+(bass?.[i]||0)*b+(lead?.[i]||0)*a
      row[i]=level*ceiling(mix)
    }
  })
  return drums
}
