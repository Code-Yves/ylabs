import {cleanChannel} from './amp.js?v=26'
import {align,timeMap,timedAnalysis} from './timing.js?v=23'
import {canDouble,compose,partner} from './song.js?v=27'
import {processGuitars,leadInput} from './reamp.js?v=26'
import {rhythmTrack} from './rhythm-track.js?v=27'
import {strength,finishBass,linkBass} from './finish.js?v=25'
import {bassEvents,bassTrack} from './bass.js?v=25'
import {masterTrim,headroom} from './master.js?v=25'
import {ceiling} from './sound.js?v=26'

// Share timing, alternate takes and doubling with the editor. All offsets
// refer to the selected clip, never to the full take behind a saved cut.
export function guitarInput({raw,rate,analysis,song},settings,plan,doubleTrack){
  const soloSpans=[]
  let other=null
  if(doubleTrack&&canDouble(song)){
    const b=compose(song,rate,true)
    other=align(b.raw,rate,timeMap(b.raw,rate,b.analysis,settings))
    song.sections.forEach((section,i)=>{
      if(partner(song.groups[section.riff]))return
      const {start,len}=analysis.layout[i]
      soloSpans.push([start,start+len])
    })
  }
  return {...settings,raw:align(raw,rate,plan),other,rate,gain:analysis.gain,soloSpans,doubleTrack}
}

// Isolated render for the save dialog and the saved list. Never replace
// the active transport's buffers, faders or playhead to audition a take.
export function previewStems(project,settings,kit,bank,plan,guitar){
  const {raw,analysis,rate,song}=project,studio=strength(settings)
  const data=timedAnalysis(analysis,plan)
  const {hits,rows:drums}=rhythmTrack(data,settings,rate,kit,studio,song,!!project.barCut)
  let bass=null
  if(settings.autoBass&&bank){
    const notes=bassEvents(raw,rate,plan)
    if(notes.length){
      bass=bassTrack(raw.length,rate,notes,bank)
      if(settings.studioMix)bass=linkBass(finishBass(bass,rate,cleanChannel(settings.amp)),rate,hits,!settings.muteD&&settings.drums>0)
    }
  }
  const scale=studio?masterTrim(guitar,drums,bass,rate,studio,project.lead)**studio:1
  const gains=[settings.muteG?0:settings.guitar,settings.muteD?0:settings.drums,
    bass?settings.bass*(settings.studioMix?studio**.65:1):0].map(v=>scale*v/100)
  return {guitar,drums,bass,gains,studio,scale}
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
  const {drums,bass,gains:[g,d,b],studio,scale}=previewStems(project,settings,kit,bank,plan,guitar)
  const a=project.lead&&!settings.muteLead?(settings.leadLevel??75)/100*scale:0
  if(!g&&!d&&!b&&!a)throw Error('This mix is muted. Tap its name to adjust the levels.')
  const level=1-(1-headroom)*studio
  drums.forEach((row,c)=>{
    const input=guitar[c]||guitar[0]
    for(let i=0;i<row.length;i++){
      const mix=(input[i]||0)*g+row[i]*d+(bass?.[i]||0)*b+(project.lead?.[i]||0)*a
      row[i]=level*ceiling(mix)
    }
  })
  return drums
}
