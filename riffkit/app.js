import {Journal,snapshot,restore} from './recovery.js?v=56'
import {describeDraft,recoveryPanel} from './recovery-panel.js?v=56'
import {rideSections} from './production.js?v=56'
import {scheduleBand,releaseKit,takeKit,keepKit} from './band-render.js?v=56'
import {InputMeter,fraction,peaksFor} from './metering.js?v=53'
import {soloResult,cacheSolo,perform,resolveSolo,generateDialog,keyName} from './lead-session.js?v=56'
import {styleTitle,liveVoice,sectionNames} from './lead-writer.js?v=56'
import {ArrangementDraft,drawArrangement,editSections} from './arrangement.js?v=56'
import {groupsFor,riffBpm,riffTuning} from './riff-groups.js?v=26'
import {beatFavourites,bindBeatHold} from './beat-favourites.js?v=24'
import {Auditions,previewButton,renderInWorker} from './library-preview.js?v=56'
import {guitarInput} from './preview-mix.js?v=56'
import {barLabel,planBars,selectBars,matchCut,atTempo} from './bar-cut.js?v=22'
import {clipEditor,clipMarkup} from './clip-editor.js?v=23'
import {LoopRail,estimatedDelay,timingLight} from './meters.js?v=23'
import {installPresetKeys,showLamps} from './amp-panel.js?v=15'
import {appendRiff,combineRiffs,inheritRhythms,boundedTempo,normalizeTempo} from './combine.js?v=52'
import {verticalDial,knob} from './knobs.js?v=54'
import {acousticDefaults} from './acoustic.js?v=12'
import {ampDefault,upgradeCompression} from './compression.js'
import {switchMix,strength,finishBass,linkBass} from './finish.js?v=28'
import {studioBalance,mixGains,unity,headroom} from './master.js?v=54'
import {Tuner} from './tuner.js?v=23'
import {renderRiffs,stopRiff,tints} from './review.js?v=56'
import {reamp,leadInput,releaseTones} from './reamp.js?v=56'
import {timeMap,timedAnalysis,stats,beatError,TimingAverage} from './timing.js?v=23'
import {bassEvents,bassTrack,loadBass} from './bass.js?v=56'
import {PracticeLoop,drumLoop} from './practice.js?v=56'
import {defaultAmp,tones,toneById,cleanChannel,hasDrive,driveDefaults,spread} from './amp.js?v=56'
import {outputChoices,route} from './output.js?v=54'
import {followOutput,chosenOutput} from './session-output.js?v=54'
import {rhythmTrack} from './rhythm-track.js?v=56'
import {roomDefault} from './drum-room.js?v=28'
import {styles,profiles,selectBeat,beatCount,preview,loadKit} from './drums.js?v=56'
import {clamp} from './pulse.js?v=22'
import {inspect,Transport,guitarTone,wav,exportWav} from './sound.js?v=56'
import {Capture,chooseChannel,isSolo,captureError} from './capture.js?v=56'
import {installBackup} from './local-backup.js?v=53'
import {packProject} from './backup.js?v=27'
import {availableRiffName,projectSource,versionFor,saveTake,list,remove,retrieve,renameTake,fillScore,setTuning} from './library.js?v=53'

import {MAX_SONG,analyzeInWorker,compose,canDouble,partner,planSong,startGuide,duration,letter} from './song.js?v=56'
const $=id=>document.getElementById(id)
const icon=name=>'<svg class="icon '+(['Play','Pause','Square'].includes(name)?'fill':'')+'" aria-hidden="true"><use href="assets/icons.svg#'+name+'"/></svg>'
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const db=v=>v>.0001?Math.round(20*Math.log10(v))+' dB':'−∞ dB'
function clock(s){return Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')}
const LIMIT=120
const syncPresetKeys=installPresetKeys(['homeAmp','backingType','kitTone'].map($))
const rail=new LoopRail($('segments'),$('loopTitle'),$('barNo'))
// Calibrated against the unnormalised monitor path, which is also
// used for the first playback. Leave custom balances and saved mixes alone.
const startLevels={guitar:54,drums:43}
const storedGuitar=readLocal('guitar-volume',35,0,100),storedDrums=readLocal('rhythm-volume',66,0,100)
const factoryMix=storedGuitar===35&&storedDrums===66
let enhancement=72,compensation=0,liveGrid=4,automaticDelay=0,guideLevel=factoryMix?startLevels.drums:storedDrums
const tempoOptions={min:40,max:180,snap:5,unit:' BPM',reset:120}
function readLocal(key,fallback,lo,hi){
  try{const v=localStorage.getItem('riffkit-'+key);return v!==null&&Number.isFinite(+v)?clamp(+v,lo,hi):fallback}catch{return fallback}
}
function store(key,v){try{localStorage.setItem('riffkit-'+key,v)}catch{}}
enhancement=readLocal('enhancement',72,0,100)
compensation=readLocal('delay-adjustment',0,-150,150)
liveGrid=readLocal('live-grid',4,2,8)
if(![2,3,4,6,8].includes(liveGrid))liveGrid=4
knob('speedPot','jamRange','Tempo',120,{...tempoOptions,number:'jamTempo'})
knob('volumePot','jamVolume','Volume',guideLevel,{reset:startLevels.drums}).setAttribute('aria-label','Rhythm volume')
knob('kickPot','double','Double kick',30,{off:true,snap:10,step:10,reset:()=>profiles[settings.style].double})
knob('guitarSlot','guitar','Guitar volume',84,{compact:true,travel:90})
knob('drumsSlot','drums','Drum level',86,{compact:true})
knob('bassControl','bass','Bass',65)
knob('tightSlot','tighten','Tighten',70,{step:1,off:true})
function defaultRoom(){
  const guide=mode==='home'||mode==='live'?backing==='guide':settings.simpleBeat
  return roomDefault(guide?'guide':settings.kitTone)
}
knob('roomPot','drumReverb','Reverb',roomDefault('metal'),{step:.1,off:true,reset:defaultRoom}).setAttribute('aria-label','Drum reverb')
knob('punchPot','drumPunch','Punch',50,{step:.1}).setAttribute('aria-label','Drum punch')
knob('defaultSlot','studioDefault','Enhancement',enhancement,{reset:72})
knob('enhanceSlot','enhancement','Enhancement',enhancement,{reset:72})
knob('alongSlot','alongLevel','Live level',startLevels.guitar,{travel:90})
knob('delaySlot','delayAmount','Compensation',compensation,{min:-150,max:150,unit:' ms',reset:0})
$('liveGrid').value=liveGrid
const setValue=(id,value)=>{const input=$(id);input.value=value;input.repaint?.()}

let clickOn=false,recordBpm=null
let backing='drums',autoStudio=false,guideBPM=120,guide=null,guideFrame=0
const backingNames={drums:'drums',guide:'beat',click:'click'}
const needsKit=()=>backing==='drums'||backing==='guide'
try{
  autoStudio=localStorage.getItem('riffkit-studio-mix')==='on'
  guideBPM=clamp(Math.round(+localStorage.getItem('riffkit-tempo'))||120,40,180)
  const saved=localStorage.getItem('riffkit-backing')
  if(Object.hasOwn(backingNames,saved))backing=saved
  else if(saved==='free'||localStorage.getItem('riffkit-mode')==='single')backing='click'
}catch{}
if(location.hash==='#song')backing='guide'
if(location.hash==='#riff')backing='click'
let leadPass=null,leadCache=null
let take,kit,drumBuf,guitarBuf,mode='home',capture,modalCleanup,toastTimer,playingPreview=false,previewData,loop=true,raf=0,debounce,dirty=false
const defaults=()=>({style:styles[0],intensity:profiles[styles[0]].intensity,double:profiles[styles[0]].double,bpm:null,offset:0,variation:0,beat:0,kitTone:'metal',drumPunch:50,drumReverb:null,drivenAmp:defaultAmp,guitar:84,drums:86,amp:defaultAmp,...driveDefaults,...acousticDefaults,compression:ampDefault,compressionScale:2,reverb:0,grid:liveGrid,enhancement,tighten:70,autoBass:false,studioMix:false,bass:65,doubleTrack:false,doubleVoice:'auto',muteG:false,muteD:false,leadLevel:75,muteLead:false})
let settings=defaults()
const sound=new Transport(()=>{playingPreview=false;updatePlayback()})
const trackOutput=followOutput(sound,toast)
const jam=new PracticeLoop(sound)
const favourites=beatFavourites(),cancelHolds=[]
function cancelBeatHolds(){for(const cancel of cancelHolds)cancel()}
let storedPos=0,timePlan,mixAnalysis,bassBuf,latency=0,recordGrid=null
const bpm=()=>take?.song?.bpm||settings.bpm||Math.round(take?.analysis.bpm||guideBPM)
const modal=$('modal'),prefs=$('preferences'),tuner=new Tuner()
let quick=false,quickListen=false,monitorMuted=false,tunerOnly=false,tunerRequested=false
let autoMonitor=readLocal('auto-monitor',1,0,1)===1
let trimmer=null,saving=false
function show(which){
  const home=which==='home',player=which==='player',live=which==='live',studio=home||live
  if(!home){
    if(quick)closeQuick()
    stopJam()
  }else if(mode==='player'&&quick)closeQuick()
  if(prefs.open)prefs.close()
  // The pitch analyser belongs to the live studio only.
  if(!studio)stopTuning()
  mode=which
  dismissTip()
  document.body.dataset.mode=which
  const master=$('listenSlot')
  if(studio){
    if(master.parentNode!==$('mainActions'))$('mainActions').append(master)
  }else if(master.parentNode!==$('navigation'))$('output').before(master)
  for(const id of ['busy','live','review','player','finish'])$(id).hidden=id!==which
  for(const id of ['home','ampPanel','backing','indicators'])$(id).hidden=!studio
  for(const id of ['record','jam','studioTitle'])$(id).hidden=!home
  for(const id of ['restartTake','stop','recLevel'])$(id).hidden=!live
  if(!player)cancelDrumUpdate()
  const song=player&&!!take?.song
  $('leadDeck').hidden=!song
  $('player').dataset.editor=song?'song':'riff'
  hideOutput()
  $('studioMix').hidden=$('autoBass').hidden=$('songDrums').hidden=!song
  $('tightSlot').hidden=$('trimActions').hidden=song
  $('preview').hidden=$('mixRhythm').hidden=!player||song
  $('homeBtn').hidden=home||which==='busy'
  $('audioBox').hidden=!home&&!player
  $('studioPrefs').hidden=$('timingSetup').hidden=!home&&!player
  if(!live)$('clickLive').hidden=true
  const kitField=$('kitTone').closest('.soundRow')
  if(song){
    $('songDrums').prepend(kitField)
    $('songDrums').append($('drumGain'),$('roomPot'))
  }else{
    $('bassControl').before($('drumGain'))
    if(studio){
      $('jamSounds').prepend(kitField)
      $('volumePot').before($('kickPot'),$('roomPot'))
    }else{
      $('tempo').closest('.tempoRow').before(kitField)
      $('drumDials').prepend($('kickPot'))
      $('drumDials').append($('roomPot'))
    }
  }
  if(player&&!song)mountTrim()
  else clearTrim()
  $('groove').classList.toggle('practicing',studio)
  $('output').disabled=which==='busy'||live
  $('songMap').hidden=$('songTools').hidden=!player||!take?.song
  $('songs').hidden=$('library').hidden=!home&&!player
  $('groove').hidden=!studio&&(!player||song)
  $('library').disabled=false
  cancelBeatHolds()
  // During a take the playing tile can still be starred, but changing
  // a pattern would invalidate the rhythm stored with the recording.
  for(const button of $('covers').children)button.disabled=live&&(backing!=='drums'||button.dataset.style!==settings.style)
  $('drumReverb').disabled=live||(home&&!needsKit())
  $('double').disabled=$('jamRange').disabled=$('jamTempo').disabled=$('backingType').disabled=$('kitTone').disabled=live
  syncPresetKeys()
  $('notice').hidden=!$('notice').textContent
  if(studio)$('home').after($('notice'))
  else if(player)$('along').closest('.playPanel').after($('notice'))
  else $('groove').before($('notice'))
  $('phoneGuard').hidden=true
  if(home){paintTempo();jamButton();clearTiming()}
  if(studio||player)paintQuick()
}
function message(s=''){$('notice').textContent=s;$('notice').hidden=!s}
function toast(s){
  $('toast').textContent=s;$('toast').hidden=false;clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('toast').hidden=true,2900)
}
function closeDialog(){
  if(modal.getAttribute('aria-busy')==='true')return
  if(modalCleanup){const fn=modalCleanup;modalCleanup=null;fn()}
  if(modal.open)modal.close()
}
function dialog(title,body,cleanup=null){
  if(prefs.open)prefs.close()
  if(quick)closeQuick()
  if(modalCleanup){const fn=modalCleanup;modalCleanup=null;fn()}
  $('dialogTitle').textContent=title;$('content').innerHTML=body;modalCleanup=cleanup
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
}
$('close').onclick=closeDialog
modal.oncancel=e=>{e.preventDefault();closeDialog()}
modal.addEventListener('click',event=>{
  if(event.target===modal){
    const r=modal.getBoundingClientRect()
    if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeDialog()
  }
})
const arrangement=new ArrangementDraft()
let openedVersion=null,finishingTake=false
// Drafts are independent of the saved library. Keep only user recordings,
// never the input meter, tuning, monitoring or the rehearsal count-in.
let journal=null,draftTimer,refreshDrafts,saveWarning=false
let passNumber=0,checkpointFrames=0
function checkpointStatus(value){
  describeDraft(value)
  if(value==='error'&&!saveWarning){
    saveWarning=true
    toast('Local recovery unavailable. Save or export this take.')
  }
}
function currentJournal(){
  return journal??=new Journal(checkpointStatus)
}
function clearDraft(){
  clearTimeout(draftTimer);draftTimer=null
  const old=journal
  journal=null;saveWarning=false
  if(old)old.close().catch(()=>toast('Could not remove the recovery copy.')).finally(()=>refreshDrafts?.())
}
function scheduleDraft(){
  if(!dirty&&!arrangement.pending){clearDraft();describeDraft('saved');return}
  describeDraft('pending')
  if(!draftTimer)draftTimer=setTimeout(flushDraft,280)
}
function flushDraft(){
  clearTimeout(draftTimer);draftTimer=null
  if(mode!=='player'||!take||!dirty&&!arrangement.pending||leadPass)return
  if(arranging||switching){scheduleDraft();return}
  try{
    currentJournal().write(snapshot(take,settings,arrangement.pending,arrangement.history,arrangement.checkpoint,sound.time()))
  }catch{checkpointStatus('error')}
}
function recordingContext(rate,name){
  return {rate,name,recordBpm,recordGrid,backing,guideLevel,listenVolume,settings:{...settings}}
}
function checkpointRecording(force=false){
  if((!armed&&!leadPass)||!capture?.active||leadPass?.finishing)return
  const {parts,frames}=capture
  if(!frames||frames<=checkpointFrames||!force&&frames-checkpointFrames<captureRate)return
  checkpointFrames=frames
  try{
    const state=leadPass?snapshot(take,settings,null,arrangement.history):{state:{},audio:new Map()}
    const info=leadPass?{amp:leadPass.amp,rate:leadPass.rate}:recordingContext(captureRate,'Interrupted riff')
    currentJournal().write(state,{pass:passNumber,info,frames,parts:parts.slice()})
  }catch{checkpointStatus('error')}
}
function checkpointTake(audio,rate,name){
  try{
    currentJournal().write({state:{},audio:new Map()},{pass:++passNumber,info:recordingContext(rate,name),
      frames:audio.length,parts:[audio]})
  }catch{checkpointStatus('error')}
}
function flushOnHide(){
  if(armed||leadPass)checkpointRecording(true)
  else if(draftTimer)flushDraft()
}
async function leadSamples(raw,from,rate,length){
  if(from!==rate){
    const offline=new OfflineAudioContext(1,Math.round(raw.length*rate/from),rate)
    const node=offline.createBufferSource()
    node.buffer=sound.buffer([raw],from);node.connect(offline.destination);node.start()
    raw=(await offline.startRendering()).getChannelData(0)
  }
  return raw.subarray(0,Math.round(length*rate))
}
async function resumeDraft(row){
  if(mode!=='home'||armed||saving)return
  const previous={settings,recordBpm,recordGrid,backing,listenVolume,guideLevel}
  show('busy');message();$('busyTitle').textContent='Restoring your draft…'
  const saved=new Journal(checkpointStatus,row)
  try{
    const ready=sound.wake(false)
    const [ok,,state]=await Promise.all([saved.access,ready,restore(row)])
    if(!ok)throw Error('This draft is still open in another tab.')
    journal=saved
    const {project,recording,pending,checkpoint,history,position}=state
    if(!project){
      ;({recordBpm,recordGrid,backing,guideLevel,listenVolume}=recording)
      settings={...defaults(),...recording.settings}
      const name=recording.name==='Interrupted riff'?await nextRiffName():recording.name
      const rate=recording.rate
      // A failed analysis keeps the original clean WAV available.
      await presentTake(recording.samples,name,'record',rate,true)
      if(mode==='player')toast('Riff recovered · Save to keep it')
      return
    }
    if(recording&&recording.frames>=.12*recording.rate&&recording.samples.some(x=>Math.abs(x)>.00035)){
      project.lead=await leadSamples(recording.samples,recording.rate,project.rate,duration(project.song))
      project.leadFX={amp:recording.amp,reverb:0,printed:false}
      project.leadTone=leadName(recording.amp)
      project.settings.muteLead=false;project.useSolo=false
    }
    await attach(project,false,true)
    arrangement.pending=pending;arrangement.history=history||[];arrangement.checkpoint=checkpoint
    if(pending)$('arrangeStatus').textContent='Restored edits · Apply to update playback'
    sound.pos=clamp(position||0,0,take.analysis.len)
    buildMap();updatePlayback();setDirty(true)
    toast(pending?'Arrangement restored · Apply when ready':'Draft recovered · Save to keep a copy')
  }catch(e){
    if(journal===saved)journal=null
    await saved.close(false)
    reset()
    ;({settings,recordBpm,recordGrid,backing,listenVolume,guideLevel}=previous)
    applySettings();message(e.message||'Could not resume this local draft.')
  }
}

function setDirty(value){
  dirty=value
  scheduleDraft()
  const button=$('save')
  button.toggleAttribute('data-dirty',value)
  button.title=value?'Unsaved changes · Save (⌘/Ctrl S)':'Saved on this device'
  button.setAttribute('aria-description',button.title)
}
function mark(){if(take)setDirty(true)}
window.addEventListener('beforeunload',event=>{
  if(!dirty&&!arrangement.pending&&!arranging&&!armed&&!saving&&!leadPass&&!finishingTake&&!pendingTake&&!pendingSong)return
  event.preventDefault()
  event.returnValue=true
})
window.addEventListener('keydown',e=>{
  if(!e.metaKey&&!e.ctrlKey||e.key.toLowerCase()!=='s'||e.altKey||e.shiftKey||e.isComposing||mode!=='player')return
  e.preventDefault()
  if(e.repeat||document.querySelector('dialog[open]')||leadPass||saving||arranging)return
  if(document.activeElement?.classList.contains('rk-entry'))document.activeElement.blur()
  if($('save').disabled){toast('Finish processing before saving.');return}
  if(dirty||arrangement.pending)saveProject()
  else toast('Already saved on this device')
})
function paintRange(el){
  if(el.repaint){el.repaint();return}
  const pct=100*(+el.value-(+el.min||0))/((+el.max||100)-(+el.min||0))
  el.style.setProperty('--val',pct+'%')
}
let trim=unity,preparedBass=null,linked=false,finalHits=[],switching=false
let guitarKey='',cachedGuitar=null

function paintStudio(){
  const home=$('homeStudio')
  home.setAttribute('aria-checked',autoStudio)
  $('defaultSlot').hidden=!autoStudio
  $('homeStudioInfo').textContent='Add bass, a second guitar and mastering to new songs.'
  const button=$('studioMix'),on=settings.studioMix
  button.setAttribute('aria-checked',on)
  $('enhanceSlot').hidden=!take?.song||!on
  setValue('enhancement',settings.enhancement??enhancement)
  const paired=canDouble(take?.song)
  const doubled=paired&&take.song.sections.some(s=>!partner(take.song.groups[s.riff]))?'Paired takes + stereo double':paired?'Paired takes':'Stereo double'
  const layers=[settings.autoBass&&'Bass',settings.doubleTrack&&doubled,'Drum room','Dynamic mastering']
  $('studioInfo').textContent=switching?'Preparing your mix…':!on?'Add bass, a second guitar and mastering.':
    strength(settings)?layers.filter(Boolean).join(' · '):'Enhancement at zero'
}
$('studioDefault').oninput=e=>{enhancement=+e.target.value;store('enhancement',enhancement);if(!take)settings.enhancement=enhancement}
$('enhancement').oninput=e=>{settings.enhancement=+e.target.value;paintStudio()}
$('enhancement').onchange=()=>changeTone(false,true)
$('homeStudio').onclick=()=>{
  autoStudio=!autoStudio
  try{localStorage.setItem('riffkit-studio-mix',autoStudio?'on':'off')}catch{}
  paintStudio()
}
function paintBeats(){
  for(const button of $('covers').children){
    const name=button.dataset.style,active=!settings.simpleBeat&&name===settings.style
    const slot=active?(settings.beat||0)+1:0
    button.setAttribute('aria-pressed',active)
    const strip=button.querySelector('.beatLamps')
    showLamps(strip,beatCount,slot)
    const stars=[]
    for(let i=0;i<beatCount;i++){
      const marked=favourites.has(name,i)
      strip.children[i].classList.toggle('favourite',marked)
      if(marked)stars.push(i+1)
    }
    const suffix=stars.length?', favourite '+(stars.length===1?'beat ':'beats ')+stars.join(', '):''
    button.setAttribute('aria-label',name+(active?', beat '+slot+' of '+beatCount+(slot===5?', cowbell':''):'')+suffix)
    button.title='Hold to set favorite'
  }
}
function applySettings(){
  paintStudio()
  paintBeats()
  // Let an untouched saved value (e.g. 65%) sound and read exactly as
  // recorded. The next movement always lands on the new ten-point grid.
  $('double').step=settings.double%10?'any':10
  for(const id of ['double','guitar','drums']){
    $(id).value=settings[id];paintRange($(id))
  }
  setValue('drumReverb',settings.drumReverb??defaultRoom())
  setValue('drumPunch',settings.drumPunch??50)
  $('kitTone').value=settings.kitTone||'metal'
  $('tempo').firstElementChild.textContent=bpm()+' BPM'
  paintAmp()
  updateMix()
  if(take){
    if($('trackName').value!==take.name)$('trackName').value=take.name
    $('trackName').setAttribute('aria-label',take.song?'Song name':'Riff name')
    $('recordNew').hidden=!!take.song
    $('deleteRiff').hidden=!!take.song||!take.id
    $('player').setAttribute('aria-label',take.song?'Song editor':'Riff editor')
    paintBass()
    paintLead()
    paintTiming()
    if(take.song){
      const groups=take.song.groups.filter(g=>!g.excluded),n=groups.reduce((sum,g)=>sum+g.takes.length,0)
      $('kept').textContent=groups.length+' of '+take.song.groups.length
      $('trackInfo').textContent=[bpm()+' BPM',groups.length+(groups.length===1?' riff':' riffs'),n+(n===1?' take':' takes')].join(' · ')
      return
    }
    $('trackInfo').textContent=[settings.simpleBeat?'Simple beat':settings.style,bpm()+' BPM',take.barCut?barLabel(take.barCut.bars):settings.bpm&&Number.isFinite(take.analysis.guideStart)?'Recorded beat':settings.bpm?'Manual':take.analysis.weak?'Estimated tempo':'Auto tempo'].join('  ·  ')
    $('trackInfo').append('  ·  '+riffTuning(take))
    appendTimingAverage($('trackInfo'),timePlan?.before,!Number.isFinite((take.fullRiff?.analysis||take.analysis).gridStart))
  }
}
function updateMix(){
  for(const [id,title] of [['muteG','Guitar'],['muteD','Drums']]){
    $(id).innerHTML=icon(settings[id]?'VolumeX':'Volume2')+title
    $(id).setAttribute('aria-pressed',settings[id])
    $(id).setAttribute('aria-label',(settings[id]?'Unmute ':'Mute ')+title.toLowerCase())
  }
  sound.setVolume(...mixGains(settings,trim,strength(settings),!!bassBuf,!!activeLead()))
}
let renderNumber=0
function trackSwitch(){
  const available=!!take?.song&&(settings.studioMix||settings.amp!=='dry')
  $('layerDetails').hidden=$('doubleTrack').hidden=!take?.song||!available
  $('studioInfo').hidden=!settings.studioMix
  $('doubleOptions').hidden=!available||!settings.doubleTrack
  $('doubleVoice').value=settings.doubleVoice||'auto'
  $('doubleTrack').setAttribute('aria-checked',available&&settings.doubleTrack)
  return !!(available&&settings.doubleTrack&&(!settings.studioMix||strength(settings)))
}
let progressTimer
function showProcessing(active){
  clearTimeout(progressTimer)
  const card=$('processing'),bar=$('renderProgress')
  if(!active){
    if(card.hidden)return
    bar.value=100
    progressTimer=setTimeout(()=>{card.hidden=true},120)
    return
  }
  bar.removeAttribute('value')
  // Don't flash an overlay for cached changes. A new operation cancels
  // any pending close and owns the bar for its entire render.
  progressTimer=setTimeout(()=>{card.hidden=false},130)
}
function rendering(active){
  showProcessing(active)
  $('songMap').inert=active
  $('leadSaved').inert=$('leadChoice').inert=$('leadActions').inert=active
  $('trimHost').inert=$('trimActions').inert=active
  $('player').setAttribute('aria-busy',active)
  if(mode==='player'){
    $('groove').inert=active
    $('library').disabled=active
  }
  for(const id of ['muteG','muteD','guitar','drums','bass'])$(id).disabled=active&&switching
  for(const id of ['studioMix','enhancement','amp','mixDistortion','doubleTrack','deleteRiff','export','save','doubleVoice','autoBass','tighten','songs','mixdrive','mixdepth','mixcompression','mixreverb','songRiffs','restartSong','tempo','recordNew'])$(id).disabled=active
  if(!active&&cleanChannel(settings.amp))$('amp').disabled=true
  if(drumUpdate)$('export').disabled=true
}
async function buildBass(raw,rate,plan,request){
  const bank=await loadBass()
  if(request!==renderNumber)return
  const notes=bassEvents(raw,rate,plan)
  if(!notes.length)throw Error('No clear low notes found for bass. Try a clean guitar recording.')
  const row=bassTrack(raw.length,rate,notes,bank)
  return settings.studioMix?finishBass(row,rate,cleanChannel(settings.amp)):sound.buffer([row],rate)
}
function setBass(data){
  preparedBass=settings.studioMix?data:null
  bassBuf=preparedBass?null:data
}
const audibleDrums=()=>!settings.muteD&&settings.drums>0
function refreshBass(){
  if(!preparedBass||!settings.autoBass||!take)return
  linked=audibleDrums()
  const row=linkBass(preparedBass,take.rate,finalHits,linked)
  bassBuf=sound.buffer(rideSections([row],take.analysis.layout,take.rate,strength(settings),'bass'),take.rate)
}
function mixLevels(){
  const change=preparedBass&&settings.autoBass&&linked!==audibleDrums()
  if(change)refreshBass()
  updateMix()
  if(change&&sound.playing&&!playingPreview)remix()
}
function paintBass(){
  const enabled=!!take?.song&&!!settings.autoBass
  $('autoBass').setAttribute('aria-checked',enabled)
  $('bassControl').hidden=!enabled
  $('bass').value=settings.bass;paintRange($('bass'))
}
$('bass').oninput=()=>{
  settings.bass=+$('bass').value;mark();paintBass();updateMix()
}
$('autoBass').onclick=async()=>{
  if(!take||!timePlan)return
  const request=++renderNumber
  try{
    if(!settings.autoBass&&!bassBuf&&!preparedBass){
      rendering(true)
      $('toneStatus').textContent='Finding bass notes…'
      const buf=await buildBass(take.raw,take.rate,timePlan,request)
      if(request!==renderNumber)return
      setBass(buf)
    }
    settings.autoBass=!settings.autoBass
    mark()
    if(settings.studioMix){
      // Adding bass cannot change the drums, tempo or amplifier.
      if(settings.autoBass)refreshBass()
      refreshMaster();paintStudio()
    }
    paintBass();updateMix();drawWaves()
    if(sound.playing&&!playingPreview)remix()
  }catch(e){if(request===renderNumber){paintBass();message(e.message)}}
  finally{if(request===renderNumber)rendering(false)}
}
let pendingBand,renderedKit
function cancelBand(){
  pendingBand?.cancel()
  pendingBand=renderedKit=null
}
async function guitar(ampOnly=false){
  const {raw,rate,analysis,song}=take
  const request=++renderNumber
  $('toneStatus').textContent=settings.studioMix?'Preparing Master Studio…':'Rendering guitar…'
  rendering(true)
  cancelBand()
  if(!ampOnly){cancelDrumUpdate();releaseKit();if(!switching)lastMix=null}
  let job
  try{
    const plan=ampOnly?timePlan:timeMap(raw,rate,analysis,settings)
    const score=ampOnly?mixAnalysis:timedAnalysis(analysis,plan)
    if(song&&!ampOnly&&kit){
      job=pendingBand=scheduleBand({analysis:score,rate,version:song.version,settings,kit,
        raw:settings.autoBass?raw:null,plan:settings.autoBass?{data:plan.data}:null})
    }
    const {drive,depth,body,clarity,compression,reverb,amp,studioMix,grid,tighten,bpm}=settings
    const doubleTrack=trackSwitch(),pair=doubleTrack&&canDouble(song)
    const key=JSON.stringify([settings.monitorMatch,amp,drive,depth,body,clarity,compression,reverb,studioMix,pair,doubleTrack,doubleTrack&&settings.doubleVoice,settings.enhancement,grid,tighten,bpm])
    // Keep one alternate render for instant comparisons on shorter sessions.
    // Match the actual source object as well as every tone and timing control.
    const hit=cachedGuitar?.raw===raw&&cachedGuitar.key===key
    let next=hit?cachedGuitar.buffer:null
    if(!next){
      const rows=await reamp(guitarInput(take,settings,plan,doubleTrack),fraction=>{
        if(request===renderNumber)$('renderProgress').value=4+fraction*(settings.autoBass?77:92)
      },raw)
      if(request!==renderNumber)return false
      next=sound.buffer(rows,rate)
    }
    if(request!==renderNumber)return false
    let backingTracks=null,bass=null
    if(job){
      $('renderProgress').value=94
      $('toneStatus').textContent=settings.autoBass?'Balancing drums and bass…':'Balancing drums…'
      backingTracks=await job.result
      if(request!==renderNumber)return false
    }
    if(backingTracks){
      const {reason,bass:rendered}=backingTracks
      if(reason){settings.autoBass=false;message(reason)}
      if(rendered)bass=studioMix?rendered:sound.buffer([rendered.full],rate)
    }else if(settings.autoBass&&!ampOnly)try{
      $('renderProgress').value=85
      if(!$('processing').hidden)await new Promise(resolve=>setTimeout(resolve,18))
      if(request!==renderNumber)return false
      bass=await buildBass(raw,rate,plan,request)
    }catch(e){if(request===renderNumber){settings.autoBass=false;message(e.message)}}
    if(request!==renderNumber)return false
    if((switching||ampOnly)&&guitarBuf&&key!==guitarKey&&raw.length<=4200000)cachedGuitar={raw,key:guitarKey,buffer:guitarBuf}
    else if(cachedGuitar?.raw!==raw)cachedGuitar=null
    guitarBuf=next;guitarKey=key
    if(!ampOnly){
      timePlan=plan;mixAnalysis=score;setBass(bass)
      if(backingTracks)renderedKit={score,hits:backingTracks.hits,rows:backingTracks.rows}
    }
    return true
  }finally{
    job?.cancel()
    if(pendingBand===job)pendingBand=null
    if(request===renderNumber)rendering(false)
  }
}
// A long arrangement can take seconds to render. Leave the transport
// playing and swap the new kit at the current position only when ready.
let drumUpdate=null
function cancelDrumUpdate(){
  if(!drumUpdate)return
  clearTimeout(drumUpdate.timer)
  drumUpdate.worker?.terminate()
  drumUpdate=null
  $('drumStatus').hidden=true
  if($('player').getAttribute('aria-busy')!=='true')showProcessing(false)
  $('export').disabled=$('player').getAttribute('aria-busy')==='true'
}
function updateSongDrums(){
  cancelDrumUpdate()
  const job=drumUpdate={}
  $('toneStatus').textContent='Updating drums…'
  showProcessing(true)
  $('export').disabled=true
  const fallback=()=>{
    if(job!==drumUpdate)return
    cancelDrumUpdate()
    rebuild()
  }
  job.timer=setTimeout(()=>{
    try{
      const warm=takeKit(finalHits)
      const worker=job.worker=warm||new Worker(new URL('drum-worker.js?v=56',import.meta.url),{type:'module'})
      worker.onerror=fallback
      worker.onmessage=({data})=>{
        if(job!==drumUpdate)return
        if(!data?.rows){fallback();return}
        keepKit(worker,finalHits);job.worker=null
        cancelDrumUpdate()
        // Neither the note positions nor the guitar have changed.
        rideSections(data.rows,take.analysis.layout,take.rate,strength(settings),'drums')
        drumBuf=finishDrums(data.rows,take.rate)
        updateMix();drawWaves()
        if(sound.playing&&!modal.open)remix()
        updatePlayback()
      }
      const {kitTone,drumReverb,drumPunch}=settings
      worker.postMessage({remix:true,hits:warm?null:finalHits,rate:take.rate,len:take.analysis.len,kit:warm?null:kit,
        tone:kitTone,studio:strength(settings),drumReverb,drumPunch})
    }catch{fallback()}
  },65)
}
function drums(data,rate){
  const studio=take?strength(settings):0
  const ready=renderedKit
  renderedKit=null
  const {hits,rows}=ready?.score===data?ready:rhythmTrack(data,settings,rate,kit,studio,take?.song,!!take?.barCut)
  if(take){finalHits=hits;refreshBass()}
  return finishDrums(rows,rate)
}
function finishDrums(rows,rate){
  refreshMaster(rows,rate)
  return sound.buffer(rows,rate)
}
function refreshMaster(rows,rate=take?.rate){
  if(!rows&&(!drumBuf||!guitarBuf))return
  const studio=take?strength(settings):0
  if(studio){
    const g=[guitarBuf.getChannelData(0)]
    if(guitarBuf.numberOfChannels>1)g.push(guitarBuf.getChannelData(1))
    const d=rows||[drumBuf.getChannelData(0),drumBuf.getChannelData(1)]
    // The kick link follows the drum mute. Measure the unlinked bass so
    // muting or fading out drums never turns the other instruments up.
    trim=studioBalance(g,d,settings.autoBass?preparedBass?.full:null,rate,studio,activeLead(),generated()?.right)
  }else trim=unity
}
function updatePlayback(){
  if(mode==='finish')$('takePlay').innerHTML=sound.playing?icon('Square')+'Stop playback':icon('Play')+'Play clean take'
  const on=sound.playing&&!playingPreview
  $('play').innerHTML=icon(on?'Pause':'Play')
  $('play').setAttribute('aria-label',on?'Pause':'Play')
  $('preview').innerHTML=playingPreview?icon('Square')+'Stop preview':icon('Play')+'Preview drums'
  $('preview').classList.toggle('active',playingPreview)
  $('loop').setAttribute('aria-pressed',loop)
  cancelAnimationFrame(raf)
  const tick=()=>{
    if(take&&mode==='player'){
      const time=sound.time(),len=take.analysis.len
      const ratio=clamp(time/len,0,1)
      if(take.song)highlightSection(time)
      $('head').style.transform='translate3d('+ratio*waveWidth+'px,0,0)'
      const step=Math.round(ratio*1000)
      if(+$('scrub').value!==step)$('scrub').value=step
      const label=clock(time)+' / '+clock(len)
      if($('clock').textContent!==label){
        $('clock').textContent=label
        $('scrub').setAttribute('aria-valuetext',label)
      }
    }
    if(on||playingPreview&&take)raf=requestAnimationFrame(tick)
  }
  tick()
}
function stopPreview(){
  if(playingPreview){sound.pause();previewData=null;playingPreview=false;sound.pos=storedPos;updatePlayback()}
}
function pause(){
  cancelBeatHolds()
  if(mode==='home')stopJam()
  stopRiff();stopTest();stopGuide();stopPreview();sound.pause();previewData=null;updatePlayback()
}
function play(at){
  stopPreview()
  if(!take||!drumBuf)return
  const mix=switching?priorMix:settings
  sound.play(guitarBuf,drumBuf,loop,at>=drumBuf.duration-.004?0:at,mix.autoBass?bassBuf:null,strength(mix),leadBuffer())
  updatePlayback()
}
function remix(){
  if(!sound.playing||playingPreview||leadPass||!drumBuf)return
  const mix=switching?priorMix:settings
  sound.remix(guitarBuf,drumBuf,mix.autoBass?bassBuf:null,strength(mix),leadBuffer())
}
function rebuild(){
  cancelDrumUpdate()
  clearTimeout(debounce);debounce=null
  if(mode==='home'){
    if(jam.playing||jam.active)runJam()
    applySettings();return
  }
  if(take){
    drumBuf=drums(mixAnalysis||take.analysis,take.rate)
    updateMix();drawWaves()
  }
  if(playingPreview){
    const a=preview(bpm())
    previewData=take?drumBuf:drums(a,44100)
    sound.remix(null,previewData,null,false,null,take?settings.drums/100:guideLevel/100)
  }else if(take&&sound.playing)remix()
  applySettings();updatePlayback()
}
async function previewToggle(){
  if(playingPreview){stopPreview();return}
  $('preview').disabled=true
  try{
    pause();const before=mode
    await sound.wake(!!capture);kit=await loadKit()
    if(mode!==before||modal.open||sound.playing)return
    storedPos=sound.time()
    previewData=take?drumBuf:drums(preview(bpm()),44100)
    playingPreview=true
    sound.previewDrums(previewData,take?storedPos%drumBuf.duration:0,take?settings.drums/100:guideLevel/100)
    updatePlayback()
  }catch(e){playingPreview=false;message(e.message)}
  finally{$('preview').disabled=false}
}
$('preview').onclick=previewToggle
$('play').onclick=async()=>{
  if(sound.playing&&!playingPreview){pause();return}
  stopPreview();await sound.wake(!!capture);play(sound.time())
}
$('restart').onclick=async()=>{await sound.wake(!!capture);play(0)}
$('loop').onclick=()=>{
  loop=!loop
  if(sound.playing&&!playingPreview)sound.setLoop(loop)
  updatePlayback()
}
let wasPlaying=false
$('scrub').onpointerdown=()=>{wasPlaying=sound.playing&&!playingPreview;pause()}
$('scrub').oninput=()=>{
  if(sound.playing&&!playingPreview){wasPlaying=true;pause()}
  stopPreview();sound.pos=+$('scrub').value/1000*drumBuf.duration;updatePlayback()
}
function finishSeek(){if(wasPlaying){wasPlaying=false;play(sound.pos)}}
$('scrub').onchange=finishSeek
$('scrub').onpointerup=finishSeek
$('scrub').onpointercancel=finishSeek
$('kitTone').onchange=()=>{
  settings.kitTone=$('kitTone').value
  settings.simpleBeat=false
  if(mode==='home'&&backing!=='drums')setBacking('drums')
  mark()
  if(take?.song){setValue('drumReverb',settings.drumReverb??defaultRoom());updateSongDrums()}
  else rebuild()
}
async function changeTone(double,refresh=false,voice=null,other=null,effect=false){
  if(switching)return
  const oldTone=settings.amp,oldDriven=settings.drivenAmp,oldPreferred=preferredAmp,oldDouble=settings.doubleTrack
  const oldVoice=settings.doubleVoice
  if(other)settings.doubleVoice=other
  if(double)settings.doubleTrack=!oldDouble
  else if(!refresh)chooseAmp(voice||$('amp').value)
  mark()
  try{
    // An amp adjustment cannot change the timing map or the drum hits.
    // Reuse those buffers, including the aligned bass unless its voicing
    // changes between clean and driven. Full remixes follow the normal path.
    const ampOnly=!!(timePlan&&drumBuf&&!debounce&&!drumUpdate&&
      (effect||double||other||!refresh)&&cleanChannel(oldTone)===cleanChannel(settings.amp))
    if(!await guitar(ampOnly)||mode!=='player')return
    if(!ampOnly){rebuild();return}
    refreshMaster();applySettings();drawWaves()
    if(sound.playing&&!playingPreview)remix()
  }catch{
    preferredAmp=oldPreferred;settings.amp=oldTone;settings.drivenAmp=oldDriven
    paintAmp();settings.doubleTrack=oldDouble;settings.doubleVoice=oldVoice;trackSwitch()
    message('Could not render that guitar sound. Try a shorter recording.')
  }
}
// Keep one rendered alternative for short projects. Match immutable
// source, lead and all sound settings. Volumes are downstream of this
// render, except the drum mute / zero crossing which changes bass ducking.
let priorMix,lastMix
function printKey(config){
  const {normalPreset,studioPreset,guitar,drums,bass,muteD,muteG,muteLead,leadLevel,...rest}=config
  return JSON.stringify([Object.entries(rest).sort(([a],[b])=>a<b?-1:a>b?1:0),!muteD&&drums>0])
}
$('studioMix').onclick=async()=>{
  if(!take||switching||mode!=='player')return
  stopPreview();message()
  if(debounce)rebuild()
  const current=take,request=renderNumber+1
  priorMix=settings
  const old={guitarBuf,bassBuf,drumBuf,preparedBass,finalHits,timePlan,mixAnalysis,trim,guitarKey,linked}
  const keep=!drumUpdate&&current.raw.length<=(navigator.deviceMemory<=4?1150000:2850000)?
    {raw:current.raw,lead:activeLead(),key:printKey(settings),old}:null
  const reuse=keep&&lastMix&&lastMix.raw===current.raw&&lastMix.lead===keep.lead
  switching=true
  settings=switchMix(settings)
  paintStudio()
  try{
    if(reuse&&printKey(settings)===lastMix.key){
      renderNumber++
      ;({guitarBuf,bassBuf,drumBuf,preparedBass,finalHits,timePlan,mixAnalysis,trim,guitarKey,linked}=lastMix.old)
      switching=false
      updateMix();applySettings();drawWaves();remix();updatePlayback()
    }else{
      if(!await guitar()||mode!=='player'||current!==take)return
      switching=false
      rebuild()
    }
    lastMix=keep
    mark()
  }catch(e){
    if(current!==take||request!==renderNumber)return
    settings=priorMix
    ;({guitarBuf,bassBuf,drumBuf,preparedBass,finalHits,timePlan,mixAnalysis,trim,guitarKey,linked}=old)
    cachedGuitar=null
    trackSwitch();applySettings()
    message('Could not change the mix. Your previous sound is still available.')
  }finally{
    if(current===take&&request===renderNumber){
      switching=false;priorMix=null
      rendering(false);paintStudio()
    }
  }
}
$('amp').onchange=()=>changeTone(false)
$('doubleTrack').onclick=()=>changeTone(true)
$('doubleVoice').onchange=()=>changeTone(false,true,null,$('doubleVoice').value)
for(const id of ['muteG','muteD'])$(id).onclick=()=>{settings[id]=!settings[id];mark();mixLevels()}
for(const id of ['double','guitar','drums','drumReverb','drumPunch']){
  $(id).oninput=()=>{
    if(id==='double'){
      settings.simpleBeat=false
      const v=Math.round(+$(id).value/10)*10
      $(id).step=10;$(id).value=v
    }
    settings[id]=+$(id).value;mark()
    paintRange($(id))
    if(id==='guitar'||id==='drums'){
      settings[id==='guitar'?'muteG':'muteD']=false;mixLevels();return
    }
    if(take?.song&&id==='drumReverb'){updateSongDrums();return}
    clearTimeout(debounce);debounce=setTimeout(()=>{debounce=null;rebuild()},110)
  }
}
function canvas(el){
  const w=el.clientWidth,h=el.clientHeight,dpr=Math.min(3,window.devicePixelRatio||1)
  el.width=Math.round(w*dpr);el.height=Math.round(h*dpr)
  const ctx=el.getContext('2d');ctx.scale(dpr,dpr);return {ctx,w,h}
}
let waveWidth=0
function drawWaves(){
  if(!guitarBuf||!take||mode!=='player')return
  const {ctx,w,h}=canvas($('waves'));if(!w)return
  waveWidth=w
  $('head').style.transform='translate3d('+(+$('scrub').value/1000*w)+'px,0,0)'
  const duration=take.analysis.len
  ctx.fillStyle='#292929'
  for(let i=0;i<w;i+=w*60/bpm()/duration)ctx.fillRect(i,0,1,h)
  const lanes=bassBuf&&settings.autoBass?
    [[guitarBuf,h*.23,h*.2,'#ff7647'],[bassBuf,h*.55,h*.115,'#86d4af'],[drumBuf,h*.835,h*.14,'#d8d4ca']]:
    [[guitarBuf,h*.32,h*.265,'#ff7647'],[drumBuf,h*.796,h*.167,'#d8d4ca']]
  if(activeLead()){
    for(const lane of lanes){lane[1]=.25*h+.75*lane[1];lane[2]*=.75}
    lanes.unshift([leadBuffer(),h*.12,h*.105,settings.muteLead?'#656677':'#beafff'])
  }
  // With the pending edit bar open the timeline continues to show
  // the audible arrangement, using the same colours as the riff cards.
  if(take.song)for(const section of take.analysis.layout){
    const x=Math.round(w*section.start/duration)
    ctx.fillStyle=tints[section.riff%tints.length]+'ba'
    ctx.fillRect(x,0,Math.max(1,w*section.len/duration-2),3)
    if(x>0){ctx.fillStyle='#ffffff30';ctx.fillRect(x,3,1,h-3)}
  }
  for(const [audio,center,tall,color] of lanes){
    if(!audio)continue
    const bins=peaksFor(audio,w)
    ctx.fillStyle=color
    for(let i=0;i<w;i+=3){
      const v=bins[i/3]
      const y=Math.max(.6,tall*Math.min(1,v*1.15))
      ctx.fillRect(i,center-y,2,y*2)
    }
  }
}
const locationTip=$('waveTip')
function dismissTip(){locationTip.hidden=true}
$('scrub').addEventListener('pointermove',e=>{
  if(!take||mode!=='player'||e.pointerType==='touch')return dismissTip()
  const box=e.currentTarget.getBoundingClientRect()
  if(!box.width)return
  const x=clamp(e.clientX-box.left,0,box.width),at=Math.max(0,Math.min(take.analysis.len-.0001,take.analysis.len*x/box.width))
  const part=take.analysis.layout?.find(p=>p.start+p.len>at)
  const bar=Math.floor(at*bpm()/240)+1
  locationTip.textContent=[part?.part,'Bar '+bar,clock(at)].filter(Boolean).join(' · ')
  locationTip.hidden=false
  const half=locationTip.offsetWidth/2+4
  locationTip.style.left=clamp(x,half,box.width-half)+'px'
})
for(const event of ['pointerleave','pointercancel','blur'])$('scrub').addEventListener(event,dismissTip)
let resizeFrame
function resizeWave(){
  cancelAnimationFrame(resizeFrame)
  resizeFrame=requestAnimationFrame(drawWaves)
}
if(window.ResizeObserver)new ResizeObserver(resizeWave).observe($('waves'))
else window.addEventListener('resize',resizeWave)
function riffMix(mix){
  // Old projects can include a mastered copy. Edit their base guitar and drums.
  const base=mix.studioMix?switchMix(mix):mix
  return {...base,studioMix:false,autoBass:false,doubleTrack:false}
}
async function attach(t,autoplay=true,recovered=false){
  kit=await loadKit()
  if(t.song&&!t.raw)Object.assign(t,compose(t.song,t.rate))
  const tasks=[]
  if(t.song&&t.solo){
    $('busyTitle').textContent='Preparing lead guitar…'
    tasks.push(resolveSolo(t).catch(()=>{
      t.useSolo=false
      message('Could not load the generated lead. The song and your recordings are still available.')
    }))
  }
  if(t.song&&t.lead&&t.leadFX&&!t.leadSource){
    t.leadSource=t.lead
    tasks.push(reamp(leadInput(t.leadSource,t.rate,t.leadFX),null,t.leadSource).then(([lead])=>{t.lead=lead}))
  }
  await Promise.all(tasks)
  clearArrangementHistory()
  leadCache=null
  take=t;settings={...defaults(),...t.settings}
  if(!t.song)settings=riffMix({...settings,grid:t.settings.grid||4})
  if(t.song&&!t.id&&!recovered&&autoStudio&&!settings.studioMix)settings=switchMix({...settings,enhancement})
  buildMap()
  loop=true;sound.pos=0
  $('busyTitle').textContent=settings.studioMix?'Preparing Master Studio…':t.song&&settings.doubleTrack?'Rendering both guitar takes…':'Rendering guitar…'
  if(!await guitar())return
  show('player');applySettings();rebuild()
  if(!settings.bpm&&t.analysis.weak)message('Estimated tempo. Open Tempo to adjust it.')
  if(autoplay&&sound.ctx.state==='running')play(0)
}
function downloadAudio(file,name){
  const url=URL.createObjectURL(file),a=document.createElement('a')
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),90000)
}
// A failed analysis always returns the player to the clean take.
async function loadTake(source,name,kind,rate,recovered=false){
  const previous={take,settings}
  pause();clearTimeout(debounce);message()
  show('busy');$('busyTitle').textContent=kind==='saved'?'Opening track…':'Finding the beat…'
  window.scrollTo(0,0)
  try{
    const ctx=kind==='record'?sound.ctx:await sound.wake(!!capture)
    if(kind==='record'&&ctx.state!=='running')ctx.resume().catch(()=>{})
    if(kind==='saved'){
      const t=await savedProject(source)
      await attach(t,false);openedVersion=versionFor(t);setDirty(false);return
    }
    let track=source
    if(rate>48000){
      const resample=new OfflineAudioContext(1,Math.round(track.length*48000/rate),48000)
      const node=resample.createBufferSource()
      node.buffer=sound.buffer([track],rate);node.connect(resample.destination);node.start()
      track=(await resample.startRendering()).getChannelData(0).slice();rate=48000
    }
    const analysis=await inspect(track,rate)
    normalizeTempo(analysis)
    const raw=track.slice(analysis.start,analysis.end)
    analysis.len=raw.length/rate
    if(kind==='record'&&recordBpm&&recordGrid!==null){
      const first=recordGrid-analysis.start/rate,bar=240/recordBpm
      analysis.gridStart=first+Math.round(-first/bar)*bar
      // Preserve the *four-bar* recording phase before silence trimming.
      if(needsKit())analysis.guideStart=first
      analysis.captureFrames=track.length-analysis.start
    }
    $('busyTitle').textContent='Adding drums…'
    const conf={...settings,tighten:analysis.weak&&!recordBpm?0:settings.tighten,
      bpm:recordBpm,offset:0,simpleBeat:backing==='guide',recordRhythm:backing,
      guitar:listenVolume,drums:guideLevel,monitorMatch:true,muteG:false,muteD:false}
    const project={raw,analysis,rate,name,kind,settings:conf,tuning:tuner.forRecording(raw,rate,analysis.peaks)}
    // Apply the same reversible cut to the first playback, save and export.
    // Only new recordings opt in. Never re-trim a reopened or restored clip.
    const cut=kind==='record'?planBars(project):null
    await attach(cut?selectBars(project,cut):project,!recovered,recovered)
    setDirty(true)
  }catch(e){
    const reason=e.message||'Unable to open the riff. Try again.'
    take=previous.take;settings=previous.settings
    if(pendingTake&&pendingTake.source===source){show('finish');updatePlayback();message(reason);return}
    show(take?'player':'home');buildMap();applySettings()
    message(reason)
  }finally{
    if(pendingTake?.source===source&&(mode==='review'||mode==='player'))pendingTake=null
  }
}
// Retain the clean recording for WAV recovery if analysis fails.
let pendingTake=null
async function nextRiffName(){
  try{return availableRiffName(await list())}catch{return 'Riff 1'}
}
async function presentTake(source,name,kind,rate,recovered=false){
  if(!recovered)checkpointTake(source,rate,name)
  pendingTake={source,name,kind,rate}
  $('takeTime').textContent=clock(source.length/rate)
  $('takeNote').textContent='Keep a clean WAV, try processing this riff again or restart.'
  return loadTake(source,name,kind,rate,recovered)
}
$('useRiff').onclick=()=>{
  if(pendingTake&&mode==='finish'){
    const {source,name,kind,rate}=pendingTake
    loadTake(source,name,kind,rate)
  }
}
$('takePlay').onclick=async()=>{
  if(sound.playing){pause();return}
  const project=pendingTake
  try{
    await sound.wake(!!capture)
    if(mode!=='finish'||project!==pendingTake)return
    sound.play(null,sound.buffer([project.source],project.rate),true)
    updatePlayback()
  }catch(e){message(e.message)}
}
$('takeWav').onclick=()=>{
  const {source,rate}=pendingTake
  downloadAudio(wav(source,null,rate,1,0,'original'),'RiffKit-take.wav')
}
function leaveTake(restart=false){
  pause()
  const exit=()=>{pendingTake=null;reset();if(restart)openInput()}
  dialog('Discard this take?', '<p>Download the clean guitar if you want to keep it.</p>'+
    '<button id="copyTake" class="outline">'+icon('Download')+'Download clean WAV</button>'+
    '<button id="dropTake" class="outline danger">'+(restart?'Discard & restart':'Discard & go home')+'</button>'+
    '<button id="stayTake" class="plain backExit">Keep this take</button>')
  $('copyTake').onclick=$('takeWav').onclick
  $('dropTake').onclick=()=>{closeDialog();exit()}
  $('stayTake').onclick=closeDialog
}
$('takeRestart').onclick=()=>leaveTake(true)
function reset(){
  releaseTones();releaseKit();lastMix=null
  cancelBand()
  leadCache=null
  pause();message();clearTimeout(debounce)
  renderNumber++;rendering(false)
  trim=unity;preparedBass=cachedGuitar=null;finalHits=[];switching=false;guitarKey=''
  if(settings.studioMix)settings=switchMix(settings)
  clearArrangementHistory()
  take=null;drumBuf=null;guitarBuf=null;timePlan=mixAnalysis=bassBuf=null;openedVersion=null;setDirty(false)
  settings={...defaults(),amp:cleanChannel(settings.amp)?'clean':preferredAmp,drivenAmp:settings.drivenAmp||preferredAmp,drive:settings.drive,depth:settings.depth,body:settings.body,clarity:settings.clarity,compression:settings.compression,reverb:settings.reverb,style:settings.style,variation:settings.variation,beat:settings.beat,intensity:settings.intensity,double:settings.double,kitTone:settings.kitTone==='doom'?'metal':settings.kitTone,drumReverb:settings.drumReverb}
  show('home');applySettings();window.scrollTo(0,0)
}
function leave(fn){
  if(needsApply())return
  pause()
  if(!dirty||!take){closeDialog();fn();return}
  dialog(take.song?'Keep this song?':'Keep this riff?', '<p>Save your recording and settings on this device before leaving.</p><button class="primary" id="keep">Save</button><button id="leave" class="outline">Continue without saving</button>')
  $('keep').onclick=()=>saveProject(fn)
  $('leave').onclick=()=>{closeDialog();fn()}
}
// A fresh count-in retains the riff's tone and rhythm.
function recordAnother(){
  if(!take||take.song||mode!=='player')return
  const mix=settings
  const {amp,drivenAmp,drive,depth,body,clarity,compression,reverb,bpm,grid,tighten,bass,autoBass}=mix
  const rhythm=mix.simpleBeat?'guide':Number.isFinite(take.analysis.guideStart)?'drums':mix.recordRhythm
  const start=()=>{
    reset()
    if(tones.some(t=>t.id===amp))chooseAmp(amp)
    if(cleanChannel(amp)){settings.amp='clean';settings.drivenAmp=drivenAmp||preferredAmp}
    Object.assign(settings,{drive,depth,body,clarity,compression,reverb,grid,tighten,bass,autoBass})
    {
      if(rhythm==='free')setBacking('click')
      else if(Object.hasOwn(backingNames,rhythm))setBacking(rhythm)
      settings.drumReverb=mix.drumReverb
      settings.drumPunch=mix.drumPunch
      if(mix.monitorMatch&&!mix.muteG)adjustMonitor(mix.guitar)
      if(!mix.muteD&&(mix.monitorMatch||needsKit()&&mix.drums>0)){
        guideLevel=mix.drums
        setValue('jamVolume',guideLevel)
      }
    }
    if(bpm)setGuideBpm(bpm)
    applySettings();openInput()
  }
  if(!dirty||take.id){leave(start);return}
  pause()
  dialog('Keep this riff?',
    '<p>Save “'+esc(take.name)+'” to Riffs before the next count-in?</p>'+
    '<button class="primary" id="saveAndRecord">'+icon('Save')+'Save &amp; record</button>'+
    '<button class="outline" id="skipAndRecord">Record without saving</button>'+
    '<p role="status" id="saveError" hidden></p>')
  $('skipAndRecord').onclick=()=>{closeDialog();start()}
  $('saveAndRecord').onclick=()=>saveProject(start)
}
$('recordNew').onclick=recordAnother

const inputTips='<p>Connect the Scarlett by USB before opening the recorder. Plug the guitar into <b>Input 2</b> and turn on <b>INST</b>. Strum hard and set Gain 2 so the ring lights green without turning red.</p>'+
  '<p>If Safari uses the phone mic, open Control Center while the meter is on. In the app controls, select the Scarlett under Audio Input if offered. Recheck the meter.</p>'+
  '<p>If the input stays silent, disconnect it in Settings, reconnect the interface, then check the input and channel again.</p>'
function setupDialog(){
  pause()
  dialog('Scarlett Solo setup',
  '<ol><li><b>Connect by USB.</b> Use a USB data cable between the Solo and your Mac or USB-C iPhone. If the green USB light goes out or it disconnects, use a USB hub with a power supply.</li>'+
  '<li><b>Plug in your guitar.</b> Use the middle ¼-inch jack, Input 2. Press INST. Set Gain 2 so hard strums stay out of the red.</li>'+
  '<li><b>Hear the amp while playing.</b> Tap Monitor and choose your output in Settings. Start with low volume and leave Direct Monitor off to avoid hearing the guitar twice.</li>'+
  '<li><b>Use Mac speakers.</b> Select the Scarlett as your input and Mac speakers as Audio output. If only System default is available, choose System Settings → Sound → Output → Mac speakers on the Mac.</li>'+
  '<li><b>For direct monitoring</b> with the least delay, plug wired headphones into the Scarlett, enable Direct Monitor on the Scarlett and switch off Auto-monitor guitar in Settings. This plays the clean signal.</li>'+
  '<li><b>Tap Record.</b> Allow audio input in your browser. Choose Scarlett or Focusrite and Input 2 if available. Check that your strings move the meter, then start recording.</li></ol>'+
  '<details><summary>iPhone with a Lightning port</summary><p>Use an Apple Lightning to USB 3 Camera Adapter connected to a charger and a powered USB hub. Plug the Solo into the hub.</p></details>'+
  '<details><summary>No guitar signal?</summary>'+inputTips+'</details>'+
  '<p class="caption"><a href="https://support.focusrite.com/hc/en-gb/articles/37768338125074" target="_blank" rel="noopener noreferrer">Focusrite’s iPhone wiring guide</a></p>'+
  '<button class="primary" id="fromSetup">'+(mode==='home'?'Check input':'Back')+'</button>')
  $('fromSetup').onclick=()=>{closeDialog();if(mode==='home'){openSettings();openQuick(false)}}
}
$('setup').onclick=setupDialog
$('help').onclick=()=>{
  pause()
  dialog('Using RiffKit',
    '<p><b>Guitar tone.</b> Tap Monitor and change the preset while playing to compare sounds. Mega Metal, the default, has a tight attack for palm mutes. Rammstein is an industrial rhythm tone. Razor Edge cuts low frequencies before distortion for fast riffs. Studio metal has a fuller low end. Drag up or down. Hold a knob until Fine appears, then drag for smaller changes. You can also slide sideways while dragging to switch to Fine. Tap the number below an amp, Punch or Reverb knob to type a value. Double-tap the knob to reset it. Guitar volume controls the live amp, including during recording. The guitar level in the mix controls playback and export. Raise Drive for more distortion and Depth for extra low end. Compression starts at the amp setting of 50%. Try 5% Reverb for a little room sound. For a wider guitar sound, record the same riff twice, choose Build a song and enable Double track. Switch Distortion off for a clean electric sound. Body and Clarity replace Drive and Depth. Switch it back on to restore the selected metal tone. The amber light above each selector shows its position in the list.</p>'+
    '<details><summary>Guitar compression</summary><p>At 0%, the compressor and input levelling are off. Sustain helps held notes ring as they fade, even with the compressor off. The amp keeps more of the difference between light and heavy picking. High gain still rounds off peaks. For the widest range, switch Distortion off. At 50% you get the regular amp response. Above 50%, the compressor adds sustain and controls peaks after the amp. Choose Original guitar under Export for the clean recording.</p><p>The percentage is a knob position. Actual gain reduction depends on your playing. Saved projects keep their knob settings.</p></details>'+
    '<details><summary>Master Studio</summary><p>Set a default for new songs in Settings or turn it on in the song editor. Enhancement blends in bass, a second guitar, extra drum room and mastering. Matching takes use a separate performance. A single take gets a stereo double. Bass follows your low notes and makes room for each kick. With Distortion off, the bass uses less grit. The final level takes the lead track and loudest sections into account. You can switch off bass or double tracking independently. Your clean recording stays intact.</p></details>'+
    '<details><summary>Practice and record</summary><p>Space starts or stops drums in the studio and controls playback in an editor. Shift + Space starts a riff in the studio or a lead in the song editor. Space cancels practice or ends the take. Record gives you four clicks and a full practice loop before capture. Change beats during playback without another count. Tempo snaps in steps of 5 BPM. Type below the knob for an exact tempo. Tap the selected drum style to cycle through five beats. The fifth adds a cowbell with five sampled strikes. Double kick adds strokes in 10% steps. At 100% the kick fills every sixteenth in the drum loop. Hold the playing tile for 0.7 seconds to star the beat. Hold again to remove the star. With the tile focused, press F. Favourites stay in this browser. Drum Reverb adds room to the snare and toms. Play drums runs the loop without recording. Record starts with four clicks. The lights show each beat and bar. Use Play along in a mix to try a lead tone over the recording.</p></details>'+
    '<details><summary>Timing</summary><p>Settings lets you choose a subdivision and correct for device delay. The five timing lights show how often your last 16 picks landed close to the beat. Avg shows the percentage of on-time picks across the pass. The editor and Riffs score the selected clip before tightening. Picks within 21% of one subdivision, up to 25 ms either side, count as on time. ≈ means the beat was inferred or the pick attacks were hard to distinguish. Use wired headphones for the most reliable results. In the riff editor, Tighten moves attacks toward the grid and leaves your saved clean audio alone.</p></details>'+
    '<details><summary>Hear yourself playing</summary><p>Tap Monitor to hear the guitar on the main screen. Open Settings to change input, channel or speakers. Choose an output with the speaker menu. Turn the knob beside Settings to adjust listening volume. This leaves the saved mix and export levels unchanged. With monitoring on, Record starts the count-in directly. You can practice without recording. For live amp tone, plug wired headphones into the Scarlett and switch Direct Monitor off. For the shortest delay, switch Auto-monitor guitar off in Settings and turn Direct Monitor on at the Scarlett. You’ll hear clean guitar live and your selected amp on playback. '+outputHelp+'</p><p>Use wired headphones for a microphone to avoid feedback. Software monitoring can have a slight delay. Monitor volume never changes the recording.</p></details>'+
    '<details><summary>Tuner</summary><p>The needle tracks pitch from your clean input, even with a distorted tone. The tuner starts off. Tap the gauge to tune silently or while monitoring. Connecting the input, playing drums and recording leave the tuner off until you tap it. Pluck one open string at a time. In Auto, let the lowest string ring. A steady low D selects Drop D and a low E switches back to standard. Left is flat, right is sharp and green is within three cents. Select a tuning from the menu beside the gauge. Pick a specific tuning to see its string locks in that menu. That menu only sets your tuning target. Riffs estimates tuning from the recorded notes, especially the low string. RiffKit keeps detected tunings fixed. For an unknown tuning, choose E or Drop D in Riffs. Tap the gauge again to stop tuning.</p></details>'+
    '<details><summary>Save a loop</summary><p>Tap the title to rename your riff. Drag the waveform handles or focus a handle and use the arrow keys. Snap to bars keeps whole 4/4 bars at the current tempo. Turn it off to trim by time. Playback loops by default. Tap Loop to play once, then tap Save. Full riff restores the original length. Export → Save a copy keeps another part of the same recording. Songs keep their arrangement.</p></details>'+
    '<details><summary>Combine saved riffs</summary><p>Open Riffs. Tap a play button to preview a saved mix. Tap it again to stop. Group riffs by BPM or tuning. Tap the pencil to rename a saved riff or song. Use Play along to monitor your guitar while a preview loops. If tuning is unknown, choose E or Drop D. Check the parts to include, then tap Build a song. The first selection sets the tempo, guitar tone and drum kit. Each riff keeps its beat. Riffs at similar tempos usually sound best. Tap the title to rename your song, then Save. Open it again in Songs beside the gear. The original riffs stay in Riffs.</p></details>'+
    '<p><b>Build a song.</b> Set your tempo and wear headphones. After the practice loop, play each idea twice or more. Switch riffs on the first beat of a bar. Tap Restart for a fresh count-in and a new recording. Tap Stop, then Save. Open Riffs and check the saved clip. For a longer take, turn on Find riffs in this clip before tapping Build a song. You can record up to two minutes.</p>'+
    '<details><summary>Choosing and arranging takes</summary><p>RiffKit compares notes and picking patterns and scores each pass for timing, consistency, completeness and clipping. The highest score is an estimate. Build a song opens the arrangement at the first selected riff’s tempo. In Review riffs, listen to individual takes or change which ones are included. One riff starts as one section with four repeats, up to three minutes. Add riff brings in another saved part at the song tempo. Smooth lets held notes ring briefly across a change. Smooth + fills can add a short tom pickup before a different riff. Choose Original for the previous joins. Duplicate copies a section beside the original. Drag a section by its name to move it. Tap the name to play. Choose a riff or repeat count on the section. Use the X to remove a section, or Undo to bring it back. Review riffs also lets you re-cut a recording.</p></details>'+
    '<details><summary>Generate and practise a lead</summary><p>Choose Generate lead in a song. Choose Metal, Blues or a melodic Acoustic part and pick a section. All new leads are medium difficulty. The player fits guitar phrases from original AI-generated takes to your song. Switch between Mix, Lead only and Band only to compare. Check the estimated key and tuning, then try Regenerate to hear another idea. Keep lead applies the draft. Save keeps it with your song. Switch between Recorded and Generated if you have both.</p><p>Practise in Stage opens the same part with string and fret cues. Slow it down or turn Guide off and play along. The back arrow returns to your song. Generate again to cover new riffs.</p></details>'+
    '<details><summary>Record a lead</summary><p>Arrange the song first. Use Play along to set the live tone, then tap Record lead. After four clicks the song plays once from the start. Stop early or let it finish. Choose a lead tone and adjust reverb or volume independently. Mute or retake it, then save the song. Cancel keeps the previous lead. The lead stays at its recorded time if you move song sections. Export the mix or just the lead as a WAV.</p></details>'+
    '<details><summary>Double track</summary><p>Play the same riff twice in one recording. Save it, check it in Riffs and turn on Find riffs in this clip before you build the song. When a second take is close enough in timing and level, turn on Double track in the mix. You’ll hear two performances in stereo. A single take gets a stereo double. Enable Double track to choose the second guitar sound without changing your lead tone. The Original guitar export always gives you the selected take on its own.</p></details>'+
    '<details><summary>Drum sounds</summary><p>Modern metal gives you a tight attack for busy riffs. Arena rock uses a bigger, more open kick and snare. Dry thrash has short, fast hits. Industrial metal adds a tight electronic kick and a gated steel snare. All four kits use recorded drums. Choose a Drum sound while the loop plays. In playback, Reverb adjusts the room around the snare and toms. Punch softens or sharpens kick, snare and tom attacks. Its neutral setting is 50%.</p></details>'+
    '<p><b>Single riff.</b> Choose a rhythm and set the tempo. Tap Record for four clicks and a four-bar practice loop. Recording starts on the next downbeat. Metronome keeps a click going. Drums and Simple beat play at the chosen speed. Stop opens your riff trimmed to whole bars. Tap Full riff to restore the uncropped take. Record new riff starts another four-click count-in. Restart while recording clears the current pass and starts a fresh take with the same settings. From the mix, Restart offers to save your unsaved riff first. Use headphones to keep the click out of a microphone.</p>'+
    '<p><b>Shape your beat.</b> All six styles follow the same four beats per bar. At 120 BPM, each light lasts half a second. Half-time snares feel slower and double-time snares feel faster. Select the same style to cycle through five beats. The fifth features cowbell.</p>'+
    '<p><b>Mix.</b> Change Guitar tone any time. Recordings keep the clean input, even with monitoring on. Use the speaker buttons to hear each part alone. In songs, Master Studio balances the instruments. Use Enhancement to adjust how much it changes the mix. Your volume knobs still set the final levels. Open Drum timing if the drums land too early or too late.</p>'+
    '<button class="outline" id="guide">'+icon('Cable')+'Scarlett Solo setup</button>'+
    '<details><summary>On an iPhone</summary><p>Open RiffKit directly in Safari. Keep this screen open while recording. To keep the app handy, use Share and Add to Home Screen.</p></details>'+
    '<details><summary>How the beat is made</summary><p>Drums and Simple beat keep the pattern you recorded with. Select a style to replace a simple beat. For metronome recordings and older free takes, RiffKit follows the guitar’s accents. Choose Auto in drum timing to generate a new beat from the riff. A sampled kit adds snare, cymbals and fills. Rubato, odd meters and abrupt tempo changes can confuse the detector.</p></details>'+
    '<details><summary>Recordings and privacy</summary><p>Save keeps your take in this browser. RiffKit also keeps a local recovery draft as you record or edit. Resume opens a copy after an interruption. The last moments of an interrupted take may be missing. Clearing site data or leaving private browsing can erase it. Open Settings and choose Local backup to download an editable copy. Restore from folder reads all .riffkit backups there, including subfolders. Export creates a WAV for listening.</p></details>'+
    '<details><summary>Sound credits</summary><p class="caption">Drum samples provided by DrumGizmo.org. MuldjordKit and DRSKit by the DrumGizmo team, SFZ ports by kinwie (CC BY 4.0). Big Rusty by Karoryfer Samples, Jester Dyne cabinet responses and FreePats guitar and bass samples (CC0). Amp captures by Lum / VoLum (MIT). <a target="_blank" rel="noopener" href="kit/credits.txt">Sources and licenses</a></p></details>')
  $('guide').onclick=setupDialog
}
let activeInput=0,channel=0,armed=false,lastCount=0,peakView=[0,0],signal=false,captureRate=0,wakeLock,limitTimer
function stopTuning(){
  tunerOnly=tunerRequested=false
  tuner.disconnect()
}
function followTuner(cap){
  if(tunerRequested&&(mode==='home'||armed))tuner.listen(cap,channel)
}
function endInput(reconnecting=false){
  if(reconnecting)tuner.disconnect()
  else stopTuning()
  monitoring=false;headphoneCheck=false
  activeInput++;armed=false
  capture?.close();capture=null
  automaticDelay=0;updateLatency()
}
const liveMeter=new InputMeter()
function meter(id,v){
  const right=100-100*fraction(v)
  $(id).style.clipPath='inset(0 '+right+'% 0 0)'
}
function routes(cap,n){
  const keepListening=quick&&monitoring
  lastCount=n;channel=n>1?(channelChoices.get(cap.id||cap.label)??chooseChannel(cap.label,n)):0
  if(monitoring)toggleMonitor(false)
  headphoneCheck=false
  $('channels').innerHTML=n>1?'<option value="0">Input 1 · Left</option><option value="1">Input 2 · Right</option>':'<option value="0">Mono · System input</option>'
  $('channels').value=channel;$('channelField').hidden=n<2
  $('inputWarning').textContent=/iPhone Microphone|Built.in Mic|MacBook.*Microphone/i.test(cap.label)?'This is the built-in microphone. For direct guitar, choose the Scarlett or USB audio route.':n===1?'One channel available. Check that your guitar moves the meter.':isSolo(cap.label)?'Use Input 2 for the guitar jack on your Scarlett Solo.':'Choose the channel that responds to your guitar.'
  $('altBox').hidden=n<2
  signal=false;liveMeter.reset();peakView=[0,0]
  if(keepListening)toggleMonitor(true)
  followTuner(cap)
  if(quick)paintQuick()
}
function levels(peaks,count,elapsed){
  if(!capture)return
  if(armed||leadPass)checkpointRecording()
  if(!armed&&lastCount&&lastCount!==count)routes(capture,count)
  peakView=peaks.map((v,i)=>Math.max(v,(peakView[i]||0)*.85))
  const input=liveMeter.read(peaks[channel]||0,peaks[1-channel]||0)
  const v=input.value
  if(v>.006)signal=true
  const clipped=input.hot
  if(armed||mode==='home'&&quick){
    const level=$('recLevel')
    level.hidden=false
    level.classList.toggle('hot',clipped)
    level.style.setProperty('--peak',fraction(input.peak)*100+'%')
    meter('recordPeak',v)
    if(!armed){
      const tag=clipped?'High input · Lower gain':input.other&&count>1?'Signal on Input '+(2-channel):count>1?'Input '+(channel+1):'Input'
      if($('levelNote').textContent!==tag)$('levelNote').textContent=tag
      $('recDb').textContent=db(input.peak)
    }
  }
  if(armed){
    if(guide&&sound.ctx.currentTime<guide.zero){
      $('recDb').textContent=db(input.peak)
      $('levelNote').textContent=clipped?'High input · Lower gain':'Checking levels'
      return
    }
    $('elapsed').textContent=clock(elapsed)+' / 2:00'
    $('recDb').textContent=db(input.peak)
    $('levelNote').textContent=clipped?'High input · Lower gain':signal?'Listening to your riff…':'Waiting for a signal…'
    if(elapsed>=LIMIT)stopRecording()
    return
  }
  if(!prefs.open)return
  meter('meterMain',v)
  $('peak').textContent=db(v)
  if(count>1){meter('meterAlt',peakView[1-channel]);$('altLabel').textContent='Input '+(2-channel)+' · Other channel'}
  $('statusText').textContent=clipped?'Near clipping. Lower the input gain a little.':
    signal?'Signal detected. Nothing is recorded.':
    count>1&&peakView[1-channel]>.02?'Signal on Input '+(2-channel)+'. Switch channels if that’s your guitar.':'Strum your guitar and watch the meter.'
}
const channelChoices=new Map()
let preferredDevice,connection
function failedInput(e){
  preferredDevice=undefined
  closeQuick();clearTiming()
  $('statusText').textContent=captureError(e)
  $('connectInput').textContent='Retry input'
  message(captureError(e))
  if($('libraryError')){$('libraryError').hidden=false;$('libraryError').textContent=captureError(e);return}
  if(!prefs.open&&mode==='player')toast('Check your input in Settings.')
}
async function connect(id){
  endInput(true)
  const rev=activeInput
  $('checkBox').hidden=true
  paintQuick()
  lastCount=0;signal=false
  $('statusText').textContent='Connecting your guitar…'
  try{
    const ctx=await sound.wake(true)
    if(rev!==activeInput)return
    // Live guitar must be available even while the drum kit downloads.
    captureRate=ctx.sampleRate
    // Safari can report one channel before the worklet receives stereo
    // samples. Check the actual channel count before arming the recorder.
    let acknowledge
    const firstBlock=new Promise(resolve=>{acknowledge=resolve})
    const meter=(...args)=>{
      acknowledge?.();acknowledge=null
      levels(...args)
    }
    const cap=capture=new Capture(ctx,{meter,attack:liveAttack,output:sound.out,limit:LIMIT,ended:()=>{
      if(rev!==activeInput)return
      if(leadPass){finishLead(true,'Input disconnected. Please try again.');return}
      if(armed)stopRecording(true)
      else failedInput(Error('Audio disconnected. Reconnect the interface and retry.'))
    }})
    await cap.open(id)
    if(rev!==activeInput||cap.closed)return
    await Promise.race([firstBlock,delay(250)])
    if(rev!==activeInput||cap.closed)return
    const devices=$('devices')
    devices.replaceChildren()
    if(!cap.devices.some(d=>d.deviceId===cap.id&&d.label))devices.add(new Option(cap.label,cap.id))
    cap.devices.filter(d=>d.deviceId||d.label).forEach((d,i)=>devices.add(new Option(d.label||'Audio input '+(i+1),d.deviceId)))
    devices.value=cap.id
    devices.onchange=()=>{preferredDevice=devices.value;connection=connect(preferredDevice)}
    routes(cap,cap.channels)
    $('channels').onchange=()=>{
      channel=+$('channels').value;channelChoices.set(cap.id||cap.label,channel);toggleMonitor(false)
      signal=false;liveMeter.reset();peakView=[0,0];clearTiming()
      followTuner(cap)
      if(quick&&quickListen)toggleMonitor(true)
    }
    bindRig();fillOutputs(ctx)
    $('statusText').textContent='Strum your guitar and watch the meter.'
    $('checkBox').hidden=false
    // Monitoring can start as soon as the channel is known. Calibration
    // sets the recorded downbeat and must finish only before the count.
    if(quickListen)toggleMonitor(true)
    paintQuick()
    const estimate=await measureDelay(ctx,cap)
    if(rev!==activeInput||cap.closed)return
    automaticDelay=estimate
    updateLatency()
  }catch(e){if(rev===activeInput)failedInput(e)}
}
async function openInput(){
  if(mode!=='home'||armed||$('record').disabled)return
  pause();message()
  $('record').disabled=true
  try{
    if(!quick)await openQuick(false)
    else await connection
    const cap=capture
    if(!cap?.node||cap.closed||mode!=='home'||prefs.open||modal.open)return
    if(cap.ctx.state!=='running')await cap.ctx.resume()
    if(needsKit()&&!kit){
      toast('Loading drums…')
      try{kit=await loadKit()}catch{
        message('Drums could not load. Retry or select Metronome under Rhythm.')
        return
      }
    }
    if(!quick||cap!==capture||cap.closed||mode!=='home'||modal.open||prefs.open)return
    pause()
    closeQuick(false)
    armed=true
    beginPass(cap)
    if(navigator.wakeLock)navigator.wakeLock.request('screen').then(lock=>{if(capture===cap&&armed)wakeLock=lock;else lock.release()}).catch(()=>{})
  }catch(e){endInput();unlock();show('home');message(captureError(e))}
  finally{$('record').disabled=false}
}
$('record').onclick=openInput
function beginPass(cap){
  clearDraft();passNumber++;checkpointFrames=0
  stopGuide();clearTimeout(limitTimer)
  liveMeter.reset();signal=false
  $('restartTake').hidden=false
  $('elapsed').textContent='0:00 / 2:00';$('levelNote').textContent='Play a few steady bars.';$('recDb').textContent=''
  clickOn=backing==='click'
  recordBpm=guideBPM
  recordGrid=latency
  settings.grid=liveGrid
  cap.limit=LIMIT
  $('clickLive').hidden=needsKit()
  $('clickLive').disabled=true
  $('clickLive').firstElementChild.textContent='Metronome · '+guideBPM+' BPM'
  paintClick()
  $('recTitle').textContent='Count-in'
  $('live').dataset.phase='count'
  $('stop').disabled=false;$('stop').textContent='Cancel'
  show('live')
  meter('recordPeak',0)
  $('description').textContent=cap.label+(cap.channels>1?' · Input '+(channel+1):' · Mono')+' · '+guideBPM+' BPM'
  if(autoMonitor&&!monitorMuted&&!monitoring)toggleMonitor(true)
  paintQuick()
  window.scrollTo(0,0)
  const loopRate=Math.min(48000,captureRate)
  const backingBuffer=needsKit()?sound.buffer(drumLoop(guideBPM,kit,{...settings,backing},loopRate),loopRate):null
  guide=startGuide(sound,kit,guideBPM,guideLevel/100,true,true,{backingBuffer,practice:true})
  cap.begin(channel,guide.zero)
  displayGuide()
  clearTiming()
  limitTimer=setTimeout(()=>{if(capture===cap&&armed)stopRecording()},(LIMIT+1+guide.zero-sound.ctx.currentTime)*1000)
}
$('restartTake').onclick=()=>{
  if(!armed||!capture)return
  beginPass(capture)
  toast('Fresh take · Listen for four clicks')
}
function unlock(){
  stopGuide();clearTimeout(limitTimer);wakeLock?.release().catch(()=>{});wakeLock=null
}
async function stopRecording(interrupted=false){
  if(!armed||!capture)return
  if(modal.open)closeDialog()
  if(guide?.countIn&&sound.ctx.currentTime<guide.zero){
    endInput();unlock();reset()
    if(interrupted)message('Guitar input disconnected. Reconnect it and try again.')
    return
  }
  armed=false;monitoring=false;headphoneCheck=false;activeInput++;unlock()
  const cap=capture;capture=null
  show('busy');$('busyTitle').textContent='Finishing your take…'
  finishingTake=true
  try{
    let audio
    try{audio=await cap.finish()}catch{cap.close();show('home');message('Recording was interrupted. Reconnect your input and try again.');return}
    if(!audio.length){show('home');message('No audio arrived. Check your input in Settings and try again.');return}
    const name=await nextRiffName()
    await presentTake(audio,name,'record',captureRate)
    if(interrupted&&mode==='player')message('Input disconnected. Your take ends where recording stopped.')
  }finally{finishingTake=false}
}
$('stop').onclick=()=>stopRecording()
window.addEventListener('pagehide',()=>{
  flushOnHide()
  if(quick)closeQuick()
  pause()
  if(capture){endInput();unlock();closeDialog();show('home');message('Recording stopped because the page was closed.')}
})

function offsetKnob(){
  return knob('offsetSlot','offset','Drum offset',settings.offset,{min:-250,max:250,unit:' ms',reset:0})
}
$('tempo').onclick=()=>{
  if(take?.song)return
  if(!take)return
  const estimated=Math.round((take.fullRiff?.analysis||take.analysis).bpm)
  let manual=settings.bpm
  dialog('Drum timing','<p>Estimated '+estimated+' BPM. Adjust the offset to shift the drums earlier (−) or later (+).</p>'+
    '<div class="actions"><button class="outline" id="auto">Auto</button><button class="outline" id="manual">Fixed</button></div>'+
    '<div class="timingOptions"><div class="potSlot" id="tempoSlot"></div><div class="potSlot" id="offsetSlot"></div></div>'+
    '<button class="primary" id="setTempo">Apply timing</button>')
  const f=knob('tempoSlot','bpmField','Tempo',bpm(),{...tempoOptions,number:'mixBpm',step:.1})
  const off=offsetKnob()
  function markMode(){
    $('auto').classList.toggle('active',manual===null)
    $('manual').classList.toggle('active',manual!==null)
  }
  markMode()
  $('auto').onclick=()=>{manual=null;setValue('bpmField',estimated);setValue('offset',0);markMode()}
  $('manual').onclick=f.oninput=()=>{manual=+f.value;markMode()}
  $('setTempo').onclick=()=>{
    const prior=settings.bpm
    settings.bpm=manual
    if(!manual)settings.simpleBeat=false
    settings.offset=+off.value;mark();closeDialog();message()
    if(prior!==manual){
      if(take.barCut){
        take=selectBars(take,atTempo(take,settings))
        sound.pos=0
      }
      mountTrim();changeTone(false,true)
    }else rebuild()
  }
}
// The selected audio is the same mix the transport, export and Save use.
// Only the handles move during a drag. Commit one render on release.
function clearTrim(){
  trimmer?.close();trimmer=null
  $('seekHome').append($('seek'))
  $('trimActions').replaceChildren()
  $('trimHost').replaceChildren()
  $('trimHost').hidden=true
}
function mountTrim(){
  clearTrim()
  const grid=planBars(take,settings)
  if(!grid)return
  $('trimHost').innerHTML=clipMarkup
  $('trimHost').hidden=false
  $('trimActions').append($('trimHost').querySelector('.trimBar'))
  trimmer=clipEditor(take,grid,applyTrim)
}
async function applyTrim(cut){
  if(matchCut(cut,take.barCut||take.timeCut)){drawWaves();return}
  pause()
  clearTimeout(debounce);debounce=null
  const previous=take,wasDirty=dirty
  take=selectBars(previous,cut)
  const selection=take
  sound.pos=0;mark()
  try{
    if(await guitar())rebuild()
  }catch(e){
    if(take!==selection)return
    take=previous;setDirty(wasDirty)
    mountTrim();drawWaves()
    message(e.message||'Could not apply this trim.')
  }
}
const titleInput=$('trackName')
titleInput.oninput=()=>{take.name=titleInput.value;mark()}
titleInput.onfocus=()=>titleInput.select()
titleInput.onkeydown=e=>{if(e.key==='Enter')titleInput.blur()}
function offerProjectCopy(){
  const button=$('recoveryCopy')
  button.onclick=async()=>{
    button.disabled=true
    const status=$('downloadIssue')
    status.textContent='Preparing editable project…'
    try{
      const name=take.name.trim()||(take.song?'Song':'Riff')
      const project=projectSource({...take,settings:{...settings},name,
        id:dirty||!take.id?crypto.randomUUID():take.id,date:dirty||!take.date?Date.now():take.date})
      const {blob}=await packProject(project)
      if(!button.isConnected)return
      const filename=(name.replace(/[^a-z0-9_-]+/gi,'-').replace(/^-|-$/g,'')||'RiffKit')+'.riffkit'
      downloadAudio(blob,filename)
      status.textContent='Restore this file from Local backup in Settings.'
    }catch{status.textContent='Could not create an editable copy. Export a WAV to keep the audio.'}
    finally{button.disabled=false}
  }
}
const projectCopyButton='<button class="outline" id="recoveryCopy">'+icon('Download')+'Download editable .riffkit</button><small id="downloadIssue" role="status"></small>'
async function saveProject(next,copy=false){
  if(needsApply())return
  if(saving||!take||$('save').disabled)return
  const name=take.name.trim()
  if(!name){
    closeDialog();titleInput.focus()
    message(take.song?'Enter a song name.':'Enter a riff name.')
    return
  }
  if(debounce)rebuild()
  const data={...take,name,settings:{...settings},id:(!copy&&take.id)||crypto.randomUUID(),date:Date.now()}
  saving=true
  const inDialog=modal.open
  const lock=on=>{
    for(const el of [$('player'),$('navigation'),$('groove'),$('songMap'),$('homeBtn')])el.inert=on
    $('save').setAttribute('aria-label',on?'Saving…':'Save')
    $('save').querySelector('span').textContent=on?'Saving…':'Save'
    if(inDialog){modal.setAttribute('aria-busy',on);$('content').inert=$('close').disabled=on}
  }
  lock(true)
  let failure
  try{data.name=await saveTake(data,!copy&&take.id?openedVersion:null)}
  catch(e){failure=e}
  finally{lock(false);saving=false}
  if(failure){
    const concurrent=failure.name==='VersionError'
    const reason=concurrent?'This recording changed or was removed in another tab. Save your edit as a separate copy.':
      (failure.name==='QuotaExceededError'?'Browser storage is full. ':'Could not save in this browser. ')+
      'Your edit is still open. Download an editable copy, or try saving again.'
    dialog(concurrent?'Keep both versions?':'Keep your recording',
      '<p>'+reason+'</p><button class="primary" id="retrySave">'+(concurrent?'Save a copy':'Try again')+'</button>'+projectCopyButton)
    $('retrySave').onclick=()=>saveProject(next,concurrent||copy)
    offerProjectCopy()
    return
  }
  titleInput.value=data.name
  take=data;openedVersion=versionFor(data);setDirty(false)
  if(inDialog)closeDialog()
  applySettings();message()
  toast(data.song?'Saved to Songs':data.name!==name?'Saved as '+data.name:data.barCut?'Saved to Riffs · '+barLabel(data.barCut.bars):'Saved to Riffs')
  if(next)next()
}
$('save').onclick=()=>saveProject()
async function fromRiffs(entries,tempo,detectParts=false){
  const prior={take,settings,dirty,openedVersion}
  show('busy');$('busyTitle').textContent='Matching riffs to '+tempo+' BPM…'
  try{
    await sound.wake(false)
    if(entries.reduce((s,e)=>s+e.len*boundedTempo(e.bpm)/tempo,0)>MAX_SONG+entries.length*120/tempo)throw Error('These riffs together exceed three minutes. Select fewer riffs or shorten your clips.')
    const items=await Promise.all(entries.map(e=>retrieve(e.id)))
    const rate=44100,song=combineRiffs(items,tempo,rate)
    if(detectParts&&items.length===1){
      // Work on the saved selection at the chosen song tempo. Only the
      // chosen clip goes to analysis, never the rest of the clean take.
      $('busyTitle').textContent='Comparing your takes…'
      const lead=song.groups[0].takes[0].start
      const parts=await analyzeInWorker(song.source,rate,{bpm:tempo,width:0,lead})
      inheritRhythms(song,parts)
      Object.assign(song,parts)
    }
    const first=riffMix(upgradeCompression({...items[0].settings}))
    const conf={...defaults(),...first,monitorMatch:false,bpm:tempo,tighten:0,offset:0,simpleBeat:false,muteG:false,muteD:false}
    reset()
    show('busy');$('busyTitle').textContent='Arranging the song…'
    planSong(song)
    conf.doubleTrack=canDouble(song)
    await attach({song,rate,kind:'collection',name:('Song · '+entries[0].name).slice(0,70),settings:conf})
    setDirty(true)
    if(song.sections.length===1&&song.sections[0].loops<4)toast('Repeats limited to fit the three-minute song.')
  }catch(e){
    ;({take,settings,openedVersion}=prior);setDirty(prior.dirty)
    show(take?'player':'home');applySettings()
    message(e.message||'Could not combine those riffs. Try shorter selections.')
  }
}
async function savedProject(id){
  const t=await retrieve(id)
  if(!t)throw Error('This recording is no longer on this device.')
  t.settings=upgradeCompression({tighten:0,...t.settings})
  if(!t.song){
    t.settings=riffMix(t.settings)
    normalizeTempo(t.analysis)
    if(t.settings.bpm)t.settings.bpm=boundedTempo(t.settings.bpm)
  }else if(t.song.bpm>180)normalizeTempo(t.song,t.settings,t.rate)
  return t
}
const auditions=new Auditions(sound,async(item,signal)=>{
  const t=await savedProject(item.id)
  if(signal.aborted)return
  const options={...defaults(),...t.settings}
  const [drumKit,bank]=await Promise.all([loadKit(),options.autoBass?loadBass():null])
  if(signal.aborted)return
  // Send only the saved passage. Leave its original source in IndexedDB.
  const {raw,rate,analysis,song,barCut}=t
  const solo=song&&t.solo&&t.useSolo?await resolveSolo(t,signal):null
  if(signal.aborted)return
  const rows=await renderInWorker({project:{raw,rate,analysis,song,barCut,lead:solo?.audio||t.lead,leadRight:solo?.right,leadFX:solo?null:t.leadFX},settings:options,kit:drumKit,bank},signal)
  if(!signal.aborted)return sound.buffer(rows,rate)
})
auditions.isLive=()=>quick
document.addEventListener('visibilitychange',()=>{if(document.hidden)auditions.stop()})
window.addEventListener('pagehide',()=>auditions.stop())

let groupBy='bpm'
try{if(localStorage.getItem('riffkit-group-by')==='tuning')groupBy='tuning'}catch{}
function displayScore(label,timing){
  label.textContent=timing?'Timing '+(timing.estimated?'≈ ':'')+timing.score+'%':timing===undefined?'Timing …':'Timing —'
  label.title=timing?(timing.estimated?'Approximate timing · ':'')+timing.hits+' of '+timing.count+' picks within ±'+timing.ms+' ms before tightening':'No reliable pick data'
}
async function fillOldScores(rows,missing){
  // Yield to the list so a large collection opens without decoding every riff.
  for(const [item,label] of missing){
    if(!rows.isConnected||!modal.open)return
    try{item.timing=await fillScore(item,savedProject)}catch{item.timing=null}
    displayScore(label,item.timing)
  }
}
function confirmRemoval(item,fromEditor=false){
  pause()
  const kind=item.song?'song':'riff',folder=item.song?'Songs':'Riffs'
  const unsaved=fromEditor&&dirty?' Unsaved edits will also be lost.':''
  dialog('Delete '+kind+'?','<p>Remove “'+esc(item.name)+'” from '+folder+' on this device?'+unsaved+'</p><div class="actions"><button class="outline" id="back">Keep</button><button class="outline danger" id="delete">Delete</button></div>')
  $('back').onclick=()=>fromEditor?closeDialog():library(item.song)
  $('delete').onclick=async()=>{
    $('back').disabled=$('delete').disabled=true
    try{
      await remove(item.id)
      if(fromEditor){
        closeDialog();reset();library(false)
      }else{
        if(take?.id===item.id){take.id=null;openedVersion=null;setDirty(true);$('deleteRiff').hidden=true}
        library(!!item.song)
      }
    }catch{$('content').textContent='Could not delete this '+kind+'. Please try again.'}
  }
}
$('deleteRiff').onclick=()=>{
  if(!take?.id||take.song||saving)return
  confirmRemoval({id:take.id,name:take.name||'Untitled riff'},true)
}
function editSavedName(item,row,refreshPreview){
  const trigger=row.querySelector('.editSaved')
  const form=document.createElement('form')
  form.className='renameForm'
  form.innerHTML='<input class="textbox" aria-label="'+(item.song?'Song':'Riff')+' name" maxlength="70" autocomplete="off" enterkeyhint="done" required>'+
    '<button class="plain acceptName" type="submit" title="Save name" aria-label="Save name">'+icon('Check')+'</button>'+
    '<button class="plain cancelName" type="button" title="Cancel" aria-label="Cancel rename">'+icon('X')+'</button>'+
    '<small role="alert" hidden></small>'
  const input=form.querySelector('input'),error=form.querySelector('small')
  const save=form.querySelector('.acceptName'),cancel=form.querySelector('.cancelName')
  function finish(){
    form.remove()
    row.classList.remove('renaming')
    if(trigger.isConnected)trigger.focus({preventScroll:true})
  }
  input.value=item.name
  input.oninput=()=>{error.hidden=true;save.disabled=!input.value.trim()}
  cancel.onclick=finish
  form.onkeydown=e=>{
    if(e.key==='Escape'&&!e.isComposing){
      e.preventDefault();e.stopPropagation()
      if(!cancel.disabled)finish()
    }
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    if(save.disabled||!input.value.trim())return
    if(input.value.trim()===item.name){finish();return}
    input.readOnly=save.disabled=cancel.disabled=true
    try{
      const name=await renameTake(item.id,input.value)
      if(name!==input.value.trim())toast('Renamed to '+name)
      item.name=name
      row.querySelector('.openSaved strong').textContent=name
      row.querySelector('.pickSaved input')?.setAttribute('aria-label','Select '+name)
      row.querySelector('.trash').setAttribute('aria-label','Delete '+name)
      trigger.setAttribute('aria-label','Rename '+name)
      refreshPreview()
      if(take?.id===item.id){
        take.name=name
        if(openedVersion?.id===item.id)openedVersion.name=name
        $('trackName').value=name
      }
      finish()
    }catch{
      input.readOnly=save.disabled=cancel.disabled=false
      error.textContent='Could not save the name. Try again.'
      error.hidden=false
      input.focus()
    }
  }
  row.classList.add('renaming')
  row.append(form)
  input.focus()
  input.select()
}

async function library(songs=false){
  pause()
  if(debounce)rebuild()
  dialog(songs?'Songs':'Riffs','<p id="listing">Looking for saved tracks…</p>',()=>{
    auditions.stop()
    if($('libraryAlong')){
      if(quick)closeQuick()
      $('indicators').after($('phoneGuard'))
    }
  })
  const listing=$('listing')
  let entries
  try{entries=await list()}catch{if(listing.isConnected)listing.textContent='Saved tracks are unavailable in this browser. Check your storage settings.';return}
  if(!modal.open||!listing.isConnected)return
  entries=entries.filter(e=>!!e.song===songs).sort((a,b)=>b.date-a.date)
  const canBuild=entries.some(e=>!e.song)
  $('content').innerHTML=entries.length?(songs?'':'<div id="libraryAlongPanel"><button type="button" class="driveSwitch" id="libraryAlong" role="switch" aria-label="Play along" aria-checked="false"><span>Play along</span></button><div class="riffGrouping"  role="group" aria-label="Group riffs by"><span>Group by</span><button type="button" id="groupBpm">BPM</button><button type="button" id="groupTuning">Tuning</button></div></div>'):
    '<p>'+(songs?'Choose saved riffs in Riffs, build a song and save it here.':'Record and save a riff to find it here. Select saved riffs to build a song.')+'</p><button class="primary" id="backHome">'+(take?'Back to mix':'Back to studio')+'</button>'
  if($('backHome')){
    $('backHome').onclick=closeDialog
    const recover=document.createElement('button')
    recover.className='outline';recover.id='recoverFolder'
    recover.innerHTML=icon('FolderOpen')+'Restore from folder'
    recover.onclick=()=>{
      closeDialog()
      $('backupSettings').click()
      $('restoreFolder').click()
    }
    $('backHome').before(recover)
  }
  const rows=document.createElement('div')
  rows.className='savedList'
  const error=document.createElement('p')
  error.className='riffError';error.setAttribute('role','alert');error.hidden=true
  error.id='libraryError'
  if(entries.length)$('content').append(rows,error)
  if($('libraryAlong'))$('libraryAlong').onclick=()=>{
    error.hidden=true
    if(quick){closeQuick();return}
    openQuick(true)
  }
  let regroup
  const chosen=new Map(),rendered=new Map(),missing=[]
  let detectParts=false
  const update=()=>{
    const picks=Array.from(chosen.values())
    $('combineOptions').hidden=!picks.length
    $('generateSong').disabled=!picks.length
    $('generateSong').textContent=picks.length?'Build a song · '+picks.length+(picks.length===1?' riff':' riffs'):'Build a song'
    const tempo=boundedTempo(picks[0]?.bpm||guideBPM)
    const length=picks.reduce((v,item)=>v+item.len*boundedTempo(item.bpm)/tempo,0)
    const canDetect=picks.length===1&&length>=1.9*240/tempo
    if(!canDetect)detectParts=false
    const detect=$('detectParts')
    detect.hidden=!canDetect
    detect.setAttribute('aria-checked',detectParts)
    $('combineNote').textContent=detectParts?'Choose the strongest pass of each riff.':
      canDetect?'Keep the clip together or find separate riffs.':'First riff sets the kit and tempo · '+tempo+' BPM'
    if(length>180)$('combineNote').textContent='About '+clock(length)+' selected. Aim for 3 minutes or less.'
  }
  for(const item of entries){
    const row=document.createElement('div')
    row.className='saved selectable'
    row.innerHTML=(item.song?'<span class="songMark">'+icon('Music2')+'</span>':'<label class="pickSaved"><input type="checkbox" aria-label="Select '+esc(item.name)+'"></label>')+
      '<button type="button" class="savedPreview"></button>'+
      '<button class="plain openSaved"><strong>'+esc(item.name)+'</strong><small>'+(item.song?'Song · ':(item.bars?barLabel(item.bars)+' · ':'')+esc(item.style)+' · ')+(item.song?Math.min(item.bpm,180):boundedTempo(item.bpm))+' BPM · '+clock(item.len)+'</small></button>'+
      '<div class="savedTools"><button type="button" class="plain editSaved" title="Rename" aria-label="Rename '+esc(item.name)+'">'+icon('Pencil')+'</button>'+
      '<button type="button" class="plain trash" aria-label="Delete '+esc(item.name)+'">'+icon('Trash2')+'</button></div>'
    if(!item.song){
      const open=row.querySelector('.openSaved'),details=open.querySelector('small')
      details.textContent=[item.bars?barLabel(item.bars):'',item.style,clock(item.len),item.date?new Date(item.date).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):''].filter(Boolean).join(' · ')
      const tags=document.createElement('span'),badge=document.createElement('span'),score=document.createElement('span')
      tags.className='riffTags'
      tags.append(badge,score);open.append(tags)
      displayScore(score,item.timing)
      if(item.timing===undefined)missing.push([item,score])
      rendered.set(item,{row,badge})
      if(item.manualTuning||riffTuning(item)==='Unknown'){
        const picker=document.createElement('div')
        picker.className='tuningChoice';picker.setAttribute('role','group')
        picker.setAttribute('aria-label','Tuning for '+item.name)
        for(const tuning of ['E standard','Drop D']){
          const b=document.createElement('button')
          b.type='button';b.textContent=tuning==='E standard'?'E':tuning
          b.title=tuning;b.setAttribute('aria-pressed',String(item.tuning===tuning))
          b.onclick=async()=>{
            if(picker.inert||item.tuning===tuning)return
            picker.inert=true
            try{
              await setTuning(item.id,tuning)
              Object.assign(item,{tuning,manualTuning:true})
              if(take?.id===item.id){
                Object.assign(take,{tuning,manualTuning:true})
                if(openedVersion?.id===item.id)Object.assign(openedVersion,{tuning,manualTuning:true})
              }
              for(const other of picker.children)other.setAttribute('aria-pressed',String(other===b))
              if(rows.isConnected)regroup(row)
            }catch{error.hidden=false;error.textContent='Could not save the tuning. Please try again.'}
            finally{picker.inert=false}
          }
          picker.append(b)
        }
        row.querySelector('.savedTools').append(picker)
      }
    }
    const refreshPreview=previewButton(item,row.querySelector('.savedPreview'),auditions,icon,error)
    row.querySelector('.editSaved').onclick=()=>editSavedName(item,row,refreshPreview)
    if(!item.song)row.querySelector('input').onchange=e=>{
      if(e.target.checked){
        chosen.set(item.id,item)
      }else chosen.delete(item.id)
      update()
    }
    row.querySelector('.openSaved').onclick=()=>leave(()=>loadTake(item.id,item.name,'saved'))
    row.querySelector('.trash').onclick=()=>confirmRemoval(item)
    if(item.song)rows.append(row)
  }
  if(canBuild){
    function arrange(by){
      groupBy=by
      $('groupBpm').setAttribute('aria-pressed',by==='bpm')
      $('groupTuning').setAttribute('aria-pressed',by==='tuning')
      const frag=document.createDocumentFragment()
      for(const [key,items] of groupsFor(entries,by)){
        const heading=document.createElement('h3')
        heading.className='riffGroupTitle'
        heading.textContent=key
        frag.append(heading)
        for(const item of items){
          const {row,badge}=rendered.get(item)
          badge.textContent=by==='bpm'?riffTuning(item):riffBpm(item)+' BPM'
          badge.title=by==='bpm'?'Recorded tuning':'Recorded tempo'
          frag.append(row)
        }
      }
      rows.replaceChildren(frag)
      rows.scrollTop=0
    }
    regroup=row=>{
      const y=rows.scrollTop
      arrange(groupBy)
      rows.scrollTop=y
      row.scrollIntoView({block:'nearest'})
    }
    $('groupBpm').onclick=()=>{arrange('bpm');store('group-by','bpm')}
    $('groupTuning').onclick=()=>{arrange('tuning');store('group-by','tuning')}
    arrange(groupBy)
    fillOldScores(rows,missing)
    $('content').insertAdjacentHTML('beforeend','<div id="combineOptions" class="timingOptions" hidden><p class="caption" id="combineNote"></p><button id="detectParts" class="clickSwitch" role="switch" aria-label="Find riffs in this clip" aria-checked="false" hidden><span>Find riffs in this clip</span></button></div><button id="generateSong" disabled class="primary">Build a song</button>')
    $('detectParts').onclick=()=>{detectParts=!detectParts;update()}
    $('generateSong').onclick=()=>{
      const picks=Array.from(chosen.values()),bpm=boundedTempo(picks[0]?.bpm||guideBPM)
      if(picks.length)leave(()=>fromRiffs(picks,bpm,detectParts))
    }
  }
}
$('library').onclick=()=>library(false)
$('songs').onclick=()=>library(true)
$('export').onclick=()=>{
  if(needsApply())return
  pause()
  if(debounce){clearTimeout(debounce);debounce=null;rebuild()}
  const lead=activeLead(),silent=sound.gains.every(v=>!v)
  dialog('Export audio',
    '<label class="field">WAV file<span class="select"><select id="format">'+
    '<option value="mix" '+(silent?'disabled':'')+'>Guitar + drums'+(lead&&!settings.muteLead?' + lead':'')+(settings.autoBass?' + bass</option><option value="bass">Bass only':'')+'</option><option value="drums">Drums only</option><option value="guitar">Guitar with tone</option><option value="original">Original guitar</option>'+(lead?'<option value="lead">Lead guitar only</option>':'')+(take.song?'<option value="session">Full recording · all takes</option>':take.fullRiff?'<option value="full">Full riff · before clipping</option>':'')+'</select>'+icon('ChevronDown')+'</span></label>'+
    '<p class="caption" id="exportNote"></p><div class="actions" id="saveBtns"></div><p class="caption" id="exportMsg">On iPhone choose Share, then Save to Files.</p><p class="caption" id="creditNote">If you release music with these drums and include credits, add “Drum samples provided by DrumGizmo.org”.</p>')
  if(take.id){
    $('content').insertAdjacentHTML('beforeend','<button class="outline" id="saveCopy">Save a copy</button>')
    $('saveCopy').onclick=()=>saveProject(null,true)
  }
  $('content').insertAdjacentHTML('beforeend',projectCopyButton)
  offerProjectCopy()
  const note=$('exportNote')
  let encoding=0
  async function prepare(){
    const type=$('format').value,request=++encoding
    const active=()=>modal.open&&note.isConnected&&request===encoding
    note.textContent='Preparing 24-bit WAV…'
    $('saveBtns').replaceChildren()
    $('exportMsg').textContent=''
    const track=guitarBuf.numberOfChannels===2?[guitarBuf.getChannelData(0),guitarBuf.getChannelData(1)]:guitarBuf.getChannelData(0)
    $('creditNote').hidden=!['mix','drums'].includes(type)||(type==='mix'&&!sound.gains[1])
    const source=type==='full'?take.fullRiff.raw:type==='session'?take.song.source:null
    const args=source?[source,null,take.rate,1,0,'original']:[
      type==='original'?take.raw:track,[drumBuf.getChannelData(0),drumBuf.getChannelData(1)],
      take.rate,sound.gains[0],sound.gains[1],type,bassBuf?.getChannelData(0),
      sound.gains[2],strength(settings),lead,sound.gains[3],generated()?.right]
    let file
    try{
      file=await exportWav(args,active,p=>{note.textContent='Preparing 24-bit WAV · '+Math.round(p*100)+'%'})
    }catch{
      if(active())note.textContent='Could not prepare this WAV. Download an editable copy or choose a single track.'
      return
    }
    if(!active()||!file)return
    const suffix=type==='mix'&&settings.studioMix?'studio-mix':type
    const name=(take.name.replace(/[^a-z0-9_-]+/gi,'-').replace(/^-|-$/g,'')||'RiffKit')+'-'+suffix+'.wav'
    const data={files:[new File([file],name,{type:'audio/wav'})]}
    let share=false
    try{share=navigator.canShare?.(data)}catch{}
    note.textContent='24-bit · '+take.rate/1000+' kHz · '+(file.size/1000000).toFixed(1)+' MB. '+(type==='full'?'The clean guitar before clipping.':type==='session'?'The unedited guitar session before looping, with no guide beat.':type==='mix'?(settings.studioMix?'Master Studio with your current levels and mastering.':'Uses your current volumes and mutes.'):type==='original'&&take.song?'The arranged guitar without effects.':type==='original'?'The unprocessed guitar part with long silences trimmed.':'Individual tracks ignore mixer levels and mutes.')
    $('saveBtns').innerHTML='<button class="primary" id="download">'+icon('Download')+'Download</button>'+(share?'<button class="outline" id="share">'+icon('Share2')+'Share</button>':'')
    $('download').onclick=()=>{
      downloadAudio(file,name)
      $('exportMsg').textContent='Look in Downloads for '+name+'.'
    }
    if(share)$('share').onclick=async()=>{
      try{await navigator.share(data)}catch(e){if(e.name!=='AbortError')$('exportMsg').textContent='Could not share this file. Choose Download instead.'}
    }
    $('exportMsg').textContent=share?'On iPhone choose Share, then Save to Files.':'Choose Download to save the WAV file.'
  }
  $('format').onchange=prepare;prepare()
}
// The count and the backing use the same clock and level as practice.
const delay=t=>new Promise(resolve=>setTimeout(resolve,t))
function paintClick(){
  $('clickLive').setAttribute('aria-checked',clickOn)
}
$('clickLive').onclick=()=>{
  if(needsKit()||!armed)return
  clickOn=!clickOn
  paintClick()
  if(!guide&&clickOn){
    guide=startGuide(sound,null,guideBPM,guideLevel/100,false,true)
    recordBpm=guideBPM
    recordGrid=guide.zero-capture.when+latency
    clearTiming()
    displayGuide()
  }
  guide?.volume(clickOn?guideLevel/100:0)
}
function stopGuide(){
  guide?.stop()
  guide=null
  cancelAnimationFrame(guideFrame)
}
$('jamVolume').oninput=e=>{
  guideLevel=+e.target.value;store('rhythm-volume',guideLevel);store('guitar-volume',listenVolume)
  const value=guideLevel/100
  if(guide&&(needsKit()||clickOn||guide.countOnly))guide.volume(value)
  jam.volume(value)
}
let tempoTimer
function paintTempo(){setValue('jamRange',guideBPM)}
function setGuideBpm(n,source='field'){
  const before=guideBPM
  guideBPM=clamp(Math.round(n)||guideBPM,40,180)
  try{localStorage.setItem('riffkit-tempo',String(guideBPM))}catch{}
  paintTempo()
  if(mode==='home'&&guide)stopJam()
  jamButton()
  if(jam.playing&&before!==guideBPM){
    clearTimeout(tempoTimer)
    if(source==='slide')tempoTimer=setTimeout(runJam,110)
    else runJam()
  }
}
function displayGuide(){
  let prev=null
  const draw=()=>{
    if(!armed||!guide)return
    const t=sound.ctx.currentTime-guide.zero,pos=Math.floor(t/guide.beat)
    const practice=t<0&&guide.practiceBars&&sound.ctx.currentTime>=guide.loopStart
    const phase=t>=0?'record':practice?'practice':'count'
    if($('live').dataset.phase!==phase){
      $('live').dataset.phase=phase
      if(t>=0){
        clearTiming();liveMeter.reset();signal=false
        $('elapsed').textContent='0:00 / 2:00'
        $('stop').textContent='Stop recording'
      }
    }
    const relative=sound.ctx.currentTime-guide.loopStart
    if(practice)rail.show(relative,guide.beat,guide.practiceBars)
    else if(pos<0)rail.show(relative+4*guide.beat,guide.beat,1,'count')
    else rail.show(t,guide.beat,guide.practiceBars||(backing==='drums'?4:1))
    if(pos!==prev){
      $('recTitle').textContent=practice?'Practice loop':pos<0?'Count '+clamp(pos+guide.practiceBars*4+5,1,4):'Recording'
      if(practice)$('elapsed').textContent='Bar '+clamp(Math.floor(relative/(guide.beat*4))+1,1,4)+' / 4'
      else if(t<0)$('elapsed').textContent=guide.practiceBars?'Practice next':''
      $('clickLive').disabled=pos<0
      prev=pos
    }
    guideFrame=requestAnimationFrame(draw)
  }
  draw()
}
// Keep the unedited session until the user has chosen the riffs.
let pendingSong=null
function openReview(project){
  pendingSong=project
  show('review')
  $('reviewTime').textContent=clock(project.song.source.length/project.rate)+' · '+project.song.bpm+' BPM'
  $('restartReview').hidden=project.kind!=='record'
  $('makeSong').disabled=false
  renderRiffs($('reviewList'),project,sound,icon,clock)
  window.scrollTo(0,0)
}
function clearReview(){
  stopRiff();pendingSong=null
  $('reviewList').replaceChildren()
}
function leaveReview(restart){
  stopRiff()
  if(!pendingSong)return
  if(pendingSong.kind!=='record'){clearReview();reset();return}
  dialog(restart?'Restart recording?':'Leave this recording?',
    '<p>You can download the full recording before discarding this take.</p>'+
    '<button class="outline" id="downloadReview">'+icon('Download')+'Download clean WAV</button>'+
    '<button class="outline danger" id="discardReview">'+(restart?'Discard & restart':'Discard & go home')+'</button>'+
    '<button class="plain backExit" id="stayReview">Keep reviewing</button>')
  $('downloadReview').onclick=()=>downloadAudio(wav(pendingSong.song.source,null,pendingSong.rate,1,0,'original'),'RiffKit-session.wav')
  $('stayReview').onclick=closeDialog
  $('discardReview').onclick=()=>{
    closeDialog();clearReview();reset()
    if(restart)openInput()
  }
}
$('restartReview').onclick=()=>leaveReview(true)
$('makeSong').onclick=async()=>{
  if(!pendingSong||mode!=='review')return
  const project=pendingSong,prior=settings
  stopRiff();message()
  $('makeSong').disabled=true
  show('busy');$('busyTitle').textContent='Arranging the song…'
  window.scrollTo(0,0)
  try{
    await sound.wake(!!capture)
    const {source,...metadata}=project.song
    const song=planSong({...structuredClone(metadata),source})
    const conf={...project.settings,doubleTrack:project.settings.studioMix?project.settings.doubleTrack:canDouble(song)}
    await attach({...project,song,settings:conf})
    setDirty(true)
    clearReview()
  }catch(e){
    take=null;settings=prior;guitarBuf=drumBuf=bassBuf=timePlan=mixAnalysis=null
    buildMap();openReview(project)
    message(e.message||'Could not build this song. Your recording is still here.')
  }
}
$('restartSong').onclick=()=>{
  if(!take?.song)return
  const {bpm}=take.song
  const amp=settings.studioMix?settings.normalPreset?.amp??settings.amp:settings.amp
  leave(()=>{
    reset()
    if(tones.some(t=>t.id===amp))chooseAmp(amp)
    else if(cleanChannel(amp))settings.amp='clean'
    setGuideBpm(bpm)
    openInput()
  })
}
function clearArrangementHistory(){
  arrangement.reset()
  $('undoSection').hidden=$('arrangeActions').hidden=true
  $('arrangeStatus').textContent=''
}
function needsApply(){
  if(!arrangement.pending)return false
  if(modal.open)closeDialog()
  $('applyArrangement').scrollIntoView({block:'nearest'})
  $('applyArrangement').focus({preventScroll:true})
  toast('Apply or cancel your arrangement changes first.')
  return true
}
$('cancelArrangement').onclick=()=>{
  if(!arrangement.pending||arranging)return
  arrangement.cancel();scheduleDraft()
  buildMap();updatePlayback()
  $('arrangeStatus').textContent='Arrangement changes cancelled'
  $('transitions').focus({preventScroll:true})
}
$('applyArrangement').onclick=async()=>{
  if(!arrangement.pending||arranging||saving||leadPass||$('songMap').inert)return
  try{
    await replaceSong(arrangement.pending,sound.playing,true)
    arrangement.commit();scheduleDraft()
    buildMap();updatePlayback()
    $('arrangeStatus').textContent='Arrangement applied'
    $('undoSection').focus({preventScroll:true})
    toast('Arrangement applied')
  }catch(e){
    buildMap();updatePlayback()
    toast(e.message||'Could not apply. Your changes are still pending.')
  }
}
$('undoSection').onclick=()=>changeSections({type:'undo'})
$('addRiff').onclick=async()=>{
  if(!take?.song||arranging||saving||leadPass)return
  const project=take
  pause()
  dialog('Add riff','<div id="insertList">Loading riffs…</div><p id="insertError" class="caption" role="status" hidden></p>',()=>auditions.stop())
  const box=$('insertList'),error=$('insertError')
  let rows
  try{rows=(await list()).filter(item=>!item.song).sort((a,b)=>b.date-a.date)}
  catch{box.textContent='Could not open your riff library.';return}
  if(!modal.open||!box.isConnected)return
  box.textContent=rows.length?'':'Save a riff to add it here.'
  for(const item of rows){
    const row=document.createElement('div')
    row.className='saved insertRow'
    row.innerHTML='<button type="button" class="savedPreview"></button><button type="button" class="plain insertPick"><span><strong></strong><small></small></span>'+icon('Plus')+'</button>'
    const pick=row.querySelector('.insertPick')
    pick.querySelector('strong').textContent=item.name
    pick.querySelector('small').textContent=[riffTuning(item),riffBpm(item)+' BPM',clock(item.len)].join(' · ')
    pick.setAttribute('aria-label','Add '+item.name+' to arrangement')
    previewButton(item,row.querySelector('.savedPreview'),auditions,icon,error)
    pick.onclick=async()=>{
      auditions.stop()
      box.inert=true;error.hidden=true
      try{
        const clip=await retrieve(item.id)
        if(!modal.open||!box.isConnected||take!==project)return
        if(!clip)throw Error('This riff is no longer saved.')
        const {song,riff}=appendRiff(arrangement.pending||project.song,clip,project.rate)
        const updated=editSections(song,{type:'append',value:riff})
        closeDialog();changeSections({type:'append',updated})
      }catch(e){error.textContent=e.message||'Could not add this riff.';error.hidden=false}
      finally{box.inert=false}
    }
    box.append(row)
  }
}
let arranging=false
function changeSections(action){
  if(!take?.song||arranging||saving||leadPass||$('songMap').inert)return
  const old=arrangement.pending||take.song
  const nextIndex=action.type==='move'?action.value:action.type==='duplicate'?action.index+1:
    ['add','append'].includes(action.type)?old.sections.length:action.index
  try{
    arrangement.edit(take.song,action);scheduleDraft()
    const song=arrangement.pending||take.song
    const {sections}=song
    buildMap()
    if(!arrangement.pending)updatePlayback()
    $('arrangeStatus').textContent=arrangement.pending?
      'Changes pending · '+clock(duration(song))+' · Apply to update playback':'No pending changes'
    if(Number.isInteger(nextIndex)){
      const card=$('parts').children[Math.min(nextIndex,sections.length-1)]
      const focus=card.querySelector(action.type==='loops'?'.sectionPick:nth-child(2) select':action.type==='riff'?'.sectionPick:first-child select':'.sectionTitle')
      focus.focus({preventScroll:true})
      if(['add','append','duplicate'].includes(action.type))card.scrollIntoView({block:'nearest'})
    }
  }catch(e){buildMap();updatePlayback();toast(e.message)}
}

let highlighted=-1
function highlightSection(t){
  if(arrangement.pending)return
  const list=take.analysis.layout
  let index=0
  while(index+1<list.length&&t>=list[index+1].start)index++
  if(index===highlighted)return
  $('parts').children[highlighted]?.removeAttribute('aria-current')
  $('parts').children[index]?.setAttribute('aria-current',true)
  highlighted=index
}
$('transitions').onchange=e=>changeSections({type:'transitions',value:e.target.value})
function buildMap(){
  highlighted=-1
  $('parts').replaceChildren()
  if(!take?.song)return
  const song=arrangement.pending||take.song
  $('undoSection').hidden=!arrangement.history.length
  $('arrangeActions').hidden=!arrangement.pending
  $('pendingLength').textContent=arrangement.pending?'Pending · '+clock(duration(song)):''
  $('transitions').value=song.transitions||'smooth'
  drawArrangement($('parts'),song,{
    edit:changeSections,icon,tints,pending:!!arrangement.pending,
    play:async index=>{
      if(needsApply())return
      await sound.wake(!!capture)
      if(take?.song===song&&!arranging&&!arrangement.pending)play(take.analysis.layout[index].start)
    }
  })
}
function selectField(id,opts,current,title){
  return '<span class="select"><select id="'+id+'" aria-label="'+esc(title)+'">'+opts.map(([id,text])=>'<option '+(id===current?'selected ':'')+'value="'+id+'">'+esc(text)+'</option>').join('')+'</select>'+icon('ChevronDown')+'</span>'
}
const lengthChoices=()=>[[0,'Auto'],[1,'1 bar'],[2,'2 bars'],[4,'4 bars'],[8,'8 bars']]
function draftSong(){
  const {source,...data}=take.song
  return {...structuredClone(data),source}
}
async function replaceSong(song,autoplay=true,inline=false){
  if(arranging)return
  if(duration(song)>MAX_SONG+.00001)throw Error('The song would exceed three minutes. Reduce a few repeats.')
  const previous=take,priorBpm=settings.bpm,position=sound.time()
  const previousDirty=dirty
  const old={guitarBuf,bassBuf,drumBuf,preparedBass,finalHits,timePlan,mixAnalysis,trim,guitarKey,linked}
  arranging=true
  pause();message();closeDialog();cancelDrumUpdate()
  $('homeBtn').disabled=$('player').inert=$('songMap').inert=true
  try{
    const audio=compose(song,take.rate)
    take={...previous,...audio,song}
    if(take.solo&&soloResult(previous))await resolveSolo(take)
    settings.bpm=song.bpm
    buildMap()
    if(!await guitar())throw Error('Could not complete this arrangement.')
    sound.pos=Math.min(position*priorBpm/song.bpm||0,Math.max(0,duration(song)-.001))
    rebuild();paintLead()
    if(!inline)clearArrangementHistory()
    mark()
  }catch(e){
    take=previous;settings.bpm=priorBpm
    ;({guitarBuf,bassBuf,drumBuf,preparedBass,finalHits,timePlan,mixAnalysis,trim,guitarKey,linked}=old)
    cachedGuitar=null;setDirty(previousDirty);sound.pos=position
    buildMap();applySettings();updatePlayback()
    throw e
  }finally{
    arranging=false
    $('homeBtn').disabled=$('player').inert=$('songMap').inert=false
    rendering(false)
  }
  if(autoplay&&sound.ctx.state==='running')play(sound.pos)
}
$('songRiffs').onclick=()=>{
  if(needsApply())return
  pause()
  const song=draftSong()
  let rev=0
  function quiet(){rev++;stopRiff()}
  const was=take
  function error(text=''){$('editError').textContent=text;$('editError').hidden=!text}
  function changeDuration(){
    const seconds=duration(song)
    $('applyEdits').textContent='Apply changes · '+clock(seconds)
    $('applyEdits').disabled=seconds>MAX_SONG+.00001
    error($('applyEdits').disabled?'The song is over three minutes. Reduce a few repeats.':'')
  }
  dialog('Review riffs','<div class="editTabs"><button id="chooseTab">Riffs</button><button id="cutsTab">Re-cut</button></div><div id="editBody"></div><p id="editError" role="alert" hidden></p><div class="editBottom"><button class="primary" id="applyEdits">Apply changes</button></div>',quiet)
  function tab(id){
    quiet();error()
    for(const name of ['chooseTab','cutsTab'])$(name).setAttribute('aria-pressed',id===name)
    $('editBody').replaceChildren()
    modal.scrollTop=0
    changeDuration()
  }
  function takesTab(){
    tab('chooseTab')
    renderRiffs($('editBody'),{song,rate:take.rate,settings},sound,icon,clock,changeDuration)
  }
  function cutsTab(){
    tab('cutsTab')
    $('editBody').innerHTML='<p class="caption">Split the original recording again if two ideas were grouped together. This scans the full recording again, including removed riffs, and resets the arrangement. Your recording stays intact.</p>'+
      '<label class="field">Riff length'+selectField('editWidth',lengthChoices(),song.width,'New riff length')+'</label>'+
      '<button class="outline" id="recut">Find riffs again</button>'
    $('recut').onclick=async()=>{
      const width=+$('editWidth').value
      const pending=rev
      $('recut').disabled=true;$('applyEdits').disabled=true;$('recut').textContent='Comparing takes…'
      try{
        const result=await analyzeInWorker(song.source,take.rate,{bpm:song.bpm,width,lead:song.lead})
        if(pending!==rev)return
        inheritRhythms(song,result)
        Object.assign(song,result);planSong(song,0);takesTab()
      }catch(e){
        if(pending!==rev)return
        changeDuration();error(e.message);$('recut').disabled=false;$('recut').textContent='Find riffs again'
      }
    }
  }
  $('chooseTab').onclick=takesTab;$('cutsTab').onclick=cutsTab
  $('applyEdits').onclick=async()=>{
    quiet()
    try{
      $('applyEdits').disabled=true
      await sound.wake(!!capture)
      if(!modal.open||take!==was)return
      await replaceSong(song)
    }catch(e){
      if(modal.open){error(e.message);$('applyEdits').disabled=false}
      else message(e.message||'Could not render the edits. Your previous arrangement is intact.')
    }
  }
  takesTab()
}

// One guitar source for quick comparisons. Starts on a user gesture only.
let preferredAmp=defaultAmp,alongDriven=true,testSource=null,ampRequest=0,demoDry
let monitoring=false,listenVolume=factoryMix?startLevels.guitar:storedGuitar,headphoneCheck=false
const onPhone=/iPhone|iPad|iPod/.test(navigator.userAgent)
const outputHelp=onPhone?'On iPhone, choose your speaker in Control Centre while audio plays.':
  'Choose a speaker in your device’s sound settings. On Mac, use Control Centre → Sound.'
const setupTip='Start with low volume. Turn off Direct Monitor on the Scarlett to avoid hearing the guitar twice.'
const isMic=cap=>/system audio input|microphone|\bmic\b|built.in|webcam|airpods|headset/i.test(cap?.label||'')&&!isSolo(cap?.label)||
  /scarlett.*solo/i.test(cap?.label||'')&&cap.channels>1&&channel===0
function ampChoices(element){
  element.replaceChildren(...tones.map(v=>new Option(v.title,v.id)))
}
function paintSwitch(button,on){
  button.setAttribute('aria-checked',on)
}
function drivePreset(){
  const preset=cleanChannel(settings.amp)?settings.drivenAmp:settings.amp
  return tones.some(t=>t.id===preset)?preset:preferredAmp
}
function paintAmp(){
  const tone=toneById(settings.amp),on=!cleanChannel(tone.id)
  paintKnobs()
  for(const id of ['homeAmp','amp']){
    const el=$(id)
    if(el.options.length!==tones.length)ampChoices(el)
    if(!tones.includes(tone)){
      // Show the actual signal path without adding a selectable preset.
      const current=new Option(on?'Saved tone':tone.id==='clean'?'Clean electric':'Saved clean',tone.id)
      current.hidden=current.disabled=true
      el.add(current)
    }
    el.value=tone.id
    el.disabled=!on||(id==='amp'&&$('player').getAttribute('aria-busy')==='true')
    paintSwitch($(id==='amp'?'mixDistortion':'homeDistortion'),on)
  }
  syncPresetKeys()
  $('homeAmp').title=on?[tone.ref,tone.hint].filter(Boolean).join(' · '):'Turn on distortion to change amps'
  $('mixVoice').textContent=on?tone.ref:tone.id==='clean'?'Clean electric':'Saved clean tone'
}
function chooseAmp(id){
  if(id==='clean')settings.drivenAmp=settings.amp
  if(tones.some(t=>t.id===id))preferredAmp=settings.drivenAmp=id
  settings.amp=id
  paintAmp()
  if(capture&&mode!=='player')sendMonitor()
}
function toggleDrive(){
  const next=cleanChannel(settings.amp)?drivePreset():'clean'
  if(mode==='player')return changeTone(false,false,next)
  chooseAmp(next)
}
$('homeDistortion').onclick=$('mixDistortion').onclick=toggleDrive
$('alongDistortion').onclick=()=>{
  alongDriven=!alongDriven
  paintSwitch($('alongDistortion'),alongDriven)
  const picker=$('alongAmp')
  if(!alongDriven){
    picker.dataset.driven=picker.value
    picker.replaceChildren(new Option('Clean electric','clean'))
  }else{
    ampChoices(picker)
    picker.value=picker.dataset.driven||defaultAmp
  }
  picker.disabled=!alongDriven
  sendMonitor()
}
function stopTest(){
  ampRequest++
  if(testSource){
    const {node,level}=testSource
    node.onended=null
    const now=sound.ctx.currentTime
    level.gain.cancelScheduledValues(now)
    level.gain.setTargetAtTime(0,now,.003)
    try{node.stop(now+.022)}catch{}
    testSource=null
  }
  if($('testOutput'))$('testOutput').innerHTML=icon('Play')+'Test output'
}
async function testOutput(){
  stopTest()
  const token=ampRequest
  try{
    const ctx=await sound.wake(!!capture)
    if(!demoDry)demoDry=fetch('./assets/amp-loop.wav').then(r=>{
      if(!r.ok)throw Error('Could not load the guitar preview.')
      return r.arrayBuffer()
    }).then(buffer=>ctx.decodeAudioData(buffer)).then(b=>({data:b.getChannelData(0).slice(),rate:b.sampleRate})).catch(e=>{demoDry=null;throw e})
    const {data,rate}=await demoDry
    if(token!==ampRequest||!prefs.open)return
    const row=guitarTone(data,rate,1.35,settings.amp,settings)
    const node=ctx.createBufferSource(),level=ctx.createGain()
    node.buffer=sound.buffer(spread(row,rate,settings.amp),rate)
    node.connect(level);level.connect(sound.out)
    const when=ctx.currentTime+.014
    level.gain.value=0
    level.gain.setTargetAtTime(.38,when,.005)
    const offset=0
    testSource={node,level,start:when-offset}
    node.onended=()=>{if(testSource?.node===node)stopTest()}
    node.start(when,offset)
    level.gain.setTargetAtTime(0,when+1.93,.012)
    node.stop(when+2.01)
    $('testOutput').innerHTML=icon('Square')+'Stop test'
  }catch(e){
    if(token!==ampRequest)return
    if($('routeNote'))$('routeNote').textContent=e.message
    else message(e.message)
  }
}
$('homeAmp').onchange=()=>chooseAmp($('homeAmp').value)
let alongRequested=false,startedAlong=false,priorLoop=false
function endAlong(){
  alongRequested=false
  if(!startedAlong)return
  startedAlong=false
  if(mode==='player'&&!playingPreview&&sound.playing)pause()
  loop=priorLoop
  updatePlayback()
}
ampChoices($('alongAmp'))
$('alongAmp').onchange=()=>sendMonitor()
$('alongLevel').oninput=e=>adjustMonitor(+e.target.value)
$('along').onclick=()=>{
  if(quick&&(monitoring||!capture?.node)){closeQuick();return}
  stopPreview()
  alongRequested=true
  if(!quick)openQuick(true)
  else{quickListen=true;toggleMonitor(true)}
}
// Play along only opens the monitor tap. Recording requires cap.begin().
function paintQuick(){
  const btn=$('liveInput'),ready=(armed||quick)&&lastCount>0&&capture?.node&&!capture.closed
  const waiting=quick&&!ready
  if(mode==='home'&&!ready)$('recLevel').hidden=true
  if(mode==='home'||armed)tuner.waiting(tunerRequested&&waiting)
  btn.setAttribute('aria-pressed',monitoring)
  btn.setAttribute('aria-label',waiting?'Cancel connection':'Live monitor')
  btn.querySelector('span').textContent=waiting?'Cancel':'Monitor'
  const along=mode==='player'&&monitoring
  paintSwitch($('along'),along)
  $('along').querySelector('span').textContent=waiting?'Cancel':'Play along'
  $('alongOptions').hidden=!along
  if(modal.open&&$('libraryAlong')){
    paintSwitch($('libraryAlong'),!!monitoring)
    $('libraryAlong').querySelector('span').textContent=waiting?'Cancel':'Play along'
  }
  if(!quick&&!armed)$('phoneGuard').hidden=true
  $('checkBox').hidden=!ready
  $('connectInput').textContent=ready?'Disconnect':quick?'Cancel':'Connect input'
  $('output').classList.toggle('inputActive',!!ready)
  if(!quick)$('statusText').textContent='Connect your interface or microphone.'
}
function closeQuick(release=true){
  if(!quick)return
  endAlong()
  quick=quickListen=tunerOnly=false
  if(release)endInput()
  paintQuick();clearTiming()
}
function openQuick(listen){
  if(quick)return connection
  stopTest();message()
  quick=true;quickListen=listen
  return connection=connect(preferredDevice)
}
$('connectInput').onclick=()=>{
  if(quick){monitorMuted=true;closeQuick()}
  else openQuick(false)
}
$('liveInput').onclick=()=>{
  if(armed){monitorMuted=monitoring;toggleMonitor(!monitoring);return}
  if(!quick){monitorMuted=false;openQuick(true);return}
  if(!capture?.node||monitoring){
    monitorMuted=true
    if(!tunerRequested){closeQuick();return}
    tunerOnly=true;quickListen=false;toggleMonitor(false)
  }else{
    quickListen=true;monitorMuted=false
    toggleMonitor(true)
  }
  paintQuick()
}
// A tap on the gauge can acquire a clean, silent input. Stopping the
// tuner never ends recording, changes the amp or stops an active mix.
$('guitarTuner').onclick=()=>{
  if(tunerRequested){
    if(quick&&tunerOnly&&!monitoring&&!quickListen)closeQuick()
    else stopTuning()
    return
  }
  tunerRequested=true
  if(!quick&&!armed){
    tunerOnly=true
    openQuick(false)
  }else if(capture?.node&&lastCount)followTuner(capture)
  else tuner.waiting(true)
}

// A lead is an independent, mono performance anchored to the start of
// the song. Never bounce it into the source riffs or their rhythm amp.
knob('leadSlot','leadLevel','Lead',75,{travel:90})
knob('leadRoomSlot','leadReverb','Reverb',0,{step:.1,off:true,reset:0}).setAttribute('aria-label','Lead reverb')
function generated(){return take?.song&&take.useSolo&&take.solo?soloResult(take):null}
function activeLead(){return generated()?.audio||take?.lead}
function updateLead(){
  leadCache=null;mark();refreshMaster();updateMix();drawWaves();paintLead()
  if(sound.playing&&!playingPreview)remix()
}
$('leadSource').onchange=()=>{
  take.useSolo=$('leadSource').value==='generated'
  updateLead()
}
function leadReady(){
  if(needsApply())return false
  if(mode!=='player'||!take?.song||!drumBuf||leadPass||saving||arranging||switching||drumUpdate||$('player').getAttribute('aria-busy')==='true'){
    toast('Wait for the song mix to finish.');return false
  }
  if(debounce)rebuild()
  pause();message();return true
}
function auditionGains(mute=false){
  return mixGains({...settings,muteLead:mute,leadLevel:settings.leadLevel||75},trim,strength(settings),!!bassBuf,true)
}
$('leadGenerate').onclick=()=>{
  if(!leadReady())return
  const previous=sound.pos
  let draftAudio,draftBuffer
  generateDialog({t:take,sound,dialog,icon,close:closeDialog,
    playBand(result,start,mode,region){
      if(draftAudio!==result.audio){
        draftAudio=result.audio;draftBuffer=sound.buffer(result.right?[draftAudio,result.right]:[draftAudio],take.rate)
      }
      const levels=auditionGains(mode==='band')
      if(mode==='lead')levels.fill(0,0,3)
      sound.setVolume(...levels)
      if(region){
        sound.remix(guitarBuf,drumBuf,settings.autoBass?bassBuf:null,strength(settings),draftBuffer,null,region)
        for(const {source} of sound.nodes){source.loopStart=region.begin;source.loopEnd=region.end}
      }else sound.play(guitarBuf,drumBuf,true,start,settings.autoBass?bassBuf:null,strength(settings),draftBuffer)
    },
    restore(){sound.pos=previous;updateMix();updatePlayback()},
    keep(result,start){
      cacheSolo(take,result)
      take.solo=result.idea;take.useSolo=true;settings.muteLead=false
      if(!settings.leadLevel)settings.leadLevel=75
      sound.pos=start;updateLead();updatePlayback()
      toast('Lead added. Save to keep it with your song.')
    }
  })
}
// Open a temporary same-origin rehearsal of this exact in-memory mix.
// Leaving Stage drops all track references and returns to the unsaved edit.
$('leadLesson').onclick=()=>{
  const result=generated()
  if(!result?.line.events.length||!leadReady())return
  if(quick)closeQuick()
  const pane=document.createElement('dialog'),frame=document.createElement('iframe')
  pane.id='leadStage'
  pane.setAttribute('aria-label','Practise lead in Stage')
  frame.title='RiffKit Stage · Lead guitar'
  frame.allow='microphone; fullscreen'
  const close=()=>{
    if(!pane.isConnected)return
    frame.riffkitLesson?.stop?.()
    frame.riffkitLesson=null
    pane.close();pane.remove()
    document.body.classList.remove('inLesson')
    $('leadLesson').focus({preventScroll:true})
    const output=chosenOutput()
    if(sound.ctx?.setSinkId&&sound.ctx.sinkId!==output){
      route(sound.ctx,output).then(()=>trackOutput(output)).catch(()=>toast('Check your listening output.'))
    }
    sound.setOutputLevel(readLocal('output-level',100,0,100))
    setValue('listeningLevel',readLocal('output-level',100,0,100))
  }
  const {idea,line}=result
  frame.riffkitLesson={
    close,line,tuningName:idea.name,fx:liveVoice(idea),bpm:take.song.bpm,title:take.name||'My song',
    names:sectionNames(line.rows),input:{device:preferredDevice,sink:sound.ctx?.sinkId},
    tracks:{drums:drumBuf,guide:guitarBuf,bass:settings.autoBass?bassBuf:null,lead:leadBuffer()},
    gains:auditionGains(),master:strength(settings)?(1-(1-headroom)*strength(settings))/headroom:0
  }
  pane.oncancel=e=>{e.preventDefault();close()}
  const exit=document.createElement('button')
  exit.className='outline';exit.textContent='Back to song';exit.onclick=close
  frame.riffkitLesson.ready=()=>{exit.hidden=true;frame.focus()}
  frame.src='./stage.html?v=56'
  pane.append(frame,exit);document.body.append(pane)
  document.body.classList.add('inLesson')
  pane.showModal()
}
function leadName(amp){
  return amp==='printed'?'As recorded':amp==='combo'?'Blues combo':amp==='acoustic'?'Steel acoustic':cleanChannel(amp)?'Clean':toneById(amp).title
}
async function changeLeadTone(){
  if(!take?.song||!activeLead()||leadPass||saving||arranging||$('leadSaved').inert)return
  if(generated()){
    const project=take,fx={amp:$('leadAmp').value,reverb:+$('leadReverb').value}
    if(fx.amp===take.solo.fx.amp&&fx.reverb===take.solo.fx.reverb)return
    $('toneStatus').textContent='Rendering lead guitar…'
    rendering(true)
    try{
      const result=await perform(take,{idea:{...take.solo,fx},progress:p=>{$('renderProgress').value=5+90*p}})
      if(take===project){cacheSolo(take,result);take.solo=result.idea;updateLead()}
    }catch{message('Could not apply the tone. Your previous lead is intact.')}
    finally{rendering(false);if(take===project)paintLead()}
    return
  }
  const project=take,source=take.leadSource||take.lead
  const fx={amp:$('leadAmp').value,reverb:+$('leadReverb').value,printed:take.leadFX?.printed??!take.leadFX}
  if(fx.amp===take.leadFX?.amp&&fx.reverb===take.leadFX?.reverb)return
  $('toneStatus').textContent='Rendering lead guitar…'
  rendering(true)
  try{
    const [lead]=await reamp(leadInput(source,take.rate,fx),f=>{$('renderProgress').value=5+f*90},source)
    if(take!==project)return
    take.leadSource=source;take.leadFX=fx;take.lead=lead;take.leadTone=leadName(fx.amp)
    leadCache=null
    mark();refreshMaster();updateMix();drawWaves()
    if(sound.playing&&!playingPreview)remix()
  }catch(e){message('Could not apply the lead tone. Your previous lead is intact.')}
  finally{rendering(false);if(take===project)paintLead()}
}
$('leadAmp').onchange=$('leadReverb').onchange=changeLeadTone
function leadBuffer(){
  const audio=activeLead()
  if(!audio||!drumBuf)return null
  const {length,sampleRate}=drumBuf
  if(leadCache?.audio!==audio||leadCache.buffer.length!==length||leadCache.buffer.sampleRate!==sampleRate){
    const right=generated()?.right
    const buffer=sound.ctx.createBuffer(right?2:1,length,sampleRate)
    buffer.copyToChannel(audio.subarray(0,length),0)
    if(right)buffer.copyToChannel(right.subarray(0,length),1)
    leadCache={audio,buffer}
  }
  return leadCache.buffer
}
function paintLead(){
  if(!take?.song||leadPass)return
  const current=generated(),idea=current?.idea,fx=idea?.fx||take.leadFX
  const has=!!activeLead()
  $('leadChoice').hidden=!take.lead||!soloResult(take)
  $('leadSource').value=idea?'generated':'recorded'
  $('leadLesson').hidden=!current?.line.events.length
  $('leadSaved').hidden=!has
  if(has){
    const printed=fx?.printed??!fx
    const voices=[printed?'printed':'clean',...(idea?.version===2?['combo','acoustic']:[]),...tones.map(t=>t.id)]
    $('leadAmp').replaceChildren(...voices.map(id=>new Option(leadName(id),id)))
    $('leadAmp').value=fx?.amp||'printed'
    setValue('leadReverb',fx?.reverb||0)
    $('leadAmp').title=printed?'This older take includes its recorded tone. Retake for a clean source.':'Re-amp the original lead'
  }
  $('leadRecord').lastElementChild.textContent=take.lead?'Retake lead':'Record lead'
  $('leadTitle').textContent=idea?styleTitle(idea):has?'Lead · '+(take.leadTone||'Guitar'):'Lead guitar'
  $('leadState').textContent=idea?(!current.line.events.length?'Section removed · Generate again':(settings.muteLead?'Muted · ':'')+keyName(idea)+' · '+idea.name):has?(settings.muteLead?'Muted · ':'')+clock(take.lead.length/take.rate)+' · From the start':'4 clicks · From the start'
  setValue('leadLevel',settings.leadLevel??75)
  $('leadMute').innerHTML=icon(settings.muteLead?'VolumeX':'Volume2')
  $('leadMute').setAttribute('aria-pressed',!!settings.muteLead)
  $('leadMute').setAttribute('aria-label',settings.muteLead?'Unmute lead':'Mute lead')
}
$('leadLevel').oninput=e=>{settings.leadLevel=+e.target.value;updateMix();mark()}
$('leadMute').onclick=()=>{
  settings.muteLead=!settings.muteLead
  mark();paintLead();updateMix();drawWaves()
}
$('leadRemove').onclick=()=>{
  pause()
  const draft=generated()
  dialog(draft?'Delete generated lead?':'Delete recorded lead?','<p>Your rhythm guitar, riffs and arrangement will stay intact.</p><button class="outline danger" id="removeLead">Delete lead</button><button class="plain" id="keepLead">Cancel</button>')
  $('keepLead').onclick=closeDialog
  $('removeLead').onclick=()=>{
    closeDialog()
    if(draft){delete take.solo;take.useSolo=false}
    else{
      delete take.lead;delete take.leadSource;delete take.leadFX;delete take.leadTone
      take.useSolo=!!soloResult(take)
    }
    updateLead()
  }
}
function lockLead(on){
  const els=document.querySelectorAll('#player > :not(.playPanel),#player .playPanel > :not(#leadPanel),#alongOptions,#leadSaved,#songMap,#homeBtn,#navigation > :not(#listenSlot)')
  for(const el of els){
    if(on){if(!el.inert){el.dataset.lockedForLead='';el.inert=true}}
    else if('lockedForLead' in el.dataset){delete el.dataset.lockedForLead;el.inert=false}
  }
  $('leadDeck').classList.toggle('recording',on)
  $('leadCancel').hidden=!on
  $('leadRecord').disabled=on
}
async function startLeadPass(){
  if(needsApply())return
  if(mode!=='player'||!take?.song||!drumBuf||leadPass||saving||switching||drumUpdate||$('player').getAttribute('aria-busy')==='true'){
    toast('Wait for the song mix to finish.');return
  }
  if(take.lead&&generated()&&!confirm('Replace your recorded lead with a new take? Your generated lead will stay available.'))return
  if(debounce)rebuild()
  pause();message()
  const pass=leadPass={song:take,amp:alongDriven?$('alongAmp').value:'clean',len:drumBuf.duration}
  lockLead(true)
  $('leadTitle').textContent='Lead guitar'
  $('leadState').textContent='Connecting input…'
  try{
    await (quick?connection:openQuick(false))
    if(leadPass!==pass)return
    if(!capture?.node||capture.closed||!lastCount)throw Error('Check the input in Settings, then try again.')
    const ctx=await sound.wake(true)
    if(leadPass!==pass)return
    if(!monitoring&&autoMonitor&&!monitorMuted&&!isMic(capture))toggleMonitor(true)
    pass.cap=capture;pass.rate=captureRate
    pass.count=startGuide(sound,null,bpm(),.64,true,true,{countOnly:true})
    pass.zero=pass.count.zero
    pass.offset=latency
    pass.cap.limit=Math.ceil(pass.len+1)
    passNumber++;checkpointFrames=0
    pass.cap.begin(channel,pass.zero+pass.offset)
    // Arm the input and start every backing stem on one Web Audio clock.
    sound.play(guitarBuf,drumBuf,false,0,settings.autoBass?bassBuf:null,strength(settings),null,pass.zero)
    updatePlayback()
    $('leadRecord').disabled=false
    $('leadRecord').lastElementChild.textContent='Stop lead'
    if(navigator.wakeLock)navigator.wakeLock.request('screen').then(lock=>{
      if(leadPass===pass&&!pass.finishing)pass.lock=lock
      else lock.release()
    }).catch(()=>{})
    const tick=()=>{
      const t=ctx.currentTime-pass.zero
      if(t>=pass.len+Math.max(0,pass.offset)+.06){finishLead();return}
      const status=t<0?'Count in · '+Math.min(4,Math.ceil(-t/pass.count.beat)):'Recording · '+clock(Math.min(t,pass.len))+' / '+clock(pass.len)
      if($('leadState').textContent!==status)$('leadState').textContent=status
    }
    pass.timer=setInterval(tick,55);tick()
  }catch(e){if(leadPass===pass)finishLead(true,e.message)}
}
async function finishLead(cancel=false,reason=''){
  const pass=leadPass
  if(!pass||pass.finishing)return
  pass.finishing=true
  clearInterval(pass.timer);pass.count?.stop();pass.lock?.release().catch(()=>{})
  sound.pause();sound.pos=0;updatePlayback()
  $('leadRecord').disabled=true;$('leadCancel').hidden=true
  const cap=pass.cap
  const elapsed=cap?sound.ctx.currentTime-pass.zero:0
  let added=false
  try{
    if(cancel||!cap||elapsed<=0){closeQuick();return}
    $('leadState').textContent='Processing lead…'
    activeInput++;capture=null
    closeQuick(false);monitoring=headphoneCheck=false;automaticDelay=0;updateLatency();paintQuick()
    let raw=await cap.finish()
    if(raw.length<pass.rate*.12)throw Error('Play a longer take after the count.')
    const rate=pass.song.rate
    raw=await leadSamples(raw,pass.rate,rate,pass.len)
    if(!raw.some(n=>Math.abs(n)>.00035))throw Error('No lead signal. Check the input channel in Settings.')
    const leadFX={amp:pass.amp,reverb:0,printed:false}
    const [lead]=await reamp(leadInput(raw,rate,leadFX),v=>{
      $('leadState').textContent='Processing lead · '+Math.round(v*100)+'%'
    })
    if(take!==pass.song)return
    // A cancelled, silent or failed retake must keep the old track.
    take.leadSource=raw;take.leadFX=leadFX
    take.useSolo=false
    take.lead=lead;take.leadTone=leadName(pass.amp)
    settings.muteLead=false
    leadCache=null;mark();added=true;refreshMaster()
  }catch(e){reason=e.message||'Could not finish the lead. Please try again.'}
  finally{
    if(cap&&!cap.closed)cap.close()
    leadPass=null;lockLead(false);paintLead();updateMix();drawWaves()
    if(!added&&reason&&checkpointFrames&&journal){
      // An involuntary interruption leaves a separate, recoverable
      // partial performance. An explicit Cancel never keeps that pass.
      journal.close(false).finally(()=>refreshDrafts?.());journal=null
    }
    scheduleDraft()
    if(reason)message(reason)
    if(added){
      toast('Lead recorded. Save to keep it with the song.')
      if(!document.hidden&&sound.ctx.state==='running')play(0)
    }
  }
}
$('leadRecord').onclick=()=>leadPass?finishLead():startLeadPass()
$('leadCancel').onclick=()=>finishLead(true)

// Output stays independent of the selected recording device. The same
// context carries guitar, guide and transport so all follow one output.
const outputMenu=$('outputMenu')
function outputControls(){
  return '<div class="routing"><div class="routeSource"><label class="field"><span class="routeLabel">Audio output</span><span class="select"><select id="speakers" aria-label="Audio output" disabled><option>System default</option></select>'+icon('ChevronDown')+'</span></label><p id="routeNote" role="status"></p></div></div>'
}
let outputRequest=0
async function fillOutputs(ctx){
  const select=$('speakers'),note=$('routeNote'),request=++outputRequest
  const {options,canRoute}=await outputChoices(ctx)
  if(request!==outputRequest||(!prefs.open&&outputMenu.hidden))return
  const current=()=>typeof ctx.sinkId==='string'&&ctx.sinkId!=='default'?ctx.sinkId:''
  const chooser=canRoute&&typeof navigator.mediaDevices?.selectAudioOutput==='function'
  select.replaceChildren(...options.map(o=>new Option(o.label,o.id)))
  if(chooser)select.add(new Option('Choose another output…','__choose'))
  select.value=current()
  if(select.selectedIndex<0)select.selectedIndex=0
  select.disabled=!canRoute||select.options.length<2
  note.textContent=select.disabled?outputHelp:'Volume affects listening only.'
  if(!outputMenu.hidden)paintOutputs(select,note)
  note.className=''
  select.onchange=async()=>{
    let id=select.value
    select.disabled=true
    const live=monitoring
    try{
      if(id==='__choose'){
        const device=await navigator.mediaDevices.selectAudioOutput()
        id=device.deviceId==='default'?'':device.deviceId
        if(!Array.from(select.options).some(o=>o.value===id))select.add(new Option(device.label||'Selected output',id))
      }
      headphoneCheck=false
      if(live){monitorMuted=true;quickListen=false;toggleMonitor(false)}
      await route(ctx,id)
      trackOutput(id)
      select.value=id
      if(capture?.node){
        const cap=capture,estimate=await measureDelay(ctx,cap)
        if(capture===cap){automaticDelay=estimate;updateLatency()}
      }
      note.textContent=live?'Output changed. Turn monitoring back on when ready.':'Volume affects listening only.'
      note.className=''
    }catch(e){
      select.value=current()
      note.textContent=e.name==='AbortError'?'Output unchanged.':e.message+' '+outputHelp
      note.className='warn'
    }finally{select.disabled=false}
  }
}
function hideOutput(){
  $('outputMenu').hidden=true
  $('songOutput').setAttribute('aria-expanded','false')
}
function paintOutputs(select,note){
  const choices=Array.from(select.options,o=>{
    const b=document.createElement('button')
    b.type='button';b.textContent=o.textContent
    b.setAttribute('aria-pressed',String(o.selected))
    b.onclick=async()=>{
      hideOutput()
      if(o.selected||select.disabled)return
      select.value=o.value
      await select.onchange()
      if(note.className==='warn'||note.textContent.includes('monitoring'))toast(note.textContent)
    }
    return b
  })
  outputMenu.replaceChildren(...choices)
  if(select.disabled){
    const info=document.createElement('small')
    info.textContent=note.textContent
    outputMenu.append(info)
  }
}
$('songOutput').onclick=async()=>{
  if(!outputMenu.hidden)return hideOutput()
  outputMenu.hidden=false
  $('songOutput').setAttribute('aria-expanded','true')
  outputMenu.textContent='Finding outputs…'
  try{await fillOutputs(await sound.wake(!!capture))}
  catch(e){outputMenu.textContent=e.message}
}
for(const type of ['pointerdown','focusin'])document.addEventListener(type,e=>{
  if(!outputMenu.hidden&&!outputMenu.parentElement.contains(e.target))hideOutput()
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!outputMenu.hidden){hideOutput();$('songOutput').focus()}
})
async function openSettings(){
  if(!prefs.open){
    $('studioPrefs').open=$('timingSetup').open=false
    $('testOutput').before($('outputOptions'))
    if(!capture){automaticDelay=0;updateLatency()}
    stopTest();stopRiff()
    if(mode!=='home'&&mode!=='player')pause()
    prefs.showModal()
    prefs.scrollTop=0
  }
  try{await fillOutputs(await sound.wake(!!capture))}
  catch(e){$('routeNote').textContent=e.message}
}
function paintAutoMonitor(){
  paintSwitch($('autoMonitor'),autoMonitor)
  $('autoMonitorNote').textContent=autoMonitor?
    'Hear your amp during practice and recording.':
    'Use Direct Monitor on your Scarlett to hear the clean guitar.'
}
$('autoMonitor').onclick=()=>{
  autoMonitor=!autoMonitor
  store('auto-monitor',Number(autoMonitor))
  monitorMuted=!autoMonitor
  if(!autoMonitor){
    quickListen=false
    if(quick)toggleMonitor(false)
  }else if(quick&&capture?.node)paintListener()
  paintAutoMonitor()
}
paintAutoMonitor()
$('outputOptions').innerHTML=outputControls()
const outputKnob=knob('listenSlot','listeningLevel','Master',readLocal('output-level',100,0,100),{reset:100})
outputKnob.setAttribute('aria-label','Output volume')
outputKnob.oninput=()=>{sound.setOutputLevel(outputKnob.value);store('output-level',outputKnob.value)}
sound.setOutputLevel(outputKnob.value)
$('monitorControls').innerHTML=rigControls()
$('output').onclick=openSettings
$('closePreferences').onclick=()=>prefs.close()
prefs.onclick=e=>{
  if(e.target!==prefs)return
  const rect=prefs.getBoundingClientRect()
  if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)prefs.close()
}
prefs.onclose=()=>{
  stopTest()
  if(quick&&!monitoring){quickListen=false;paintListener()}
}
$('testOutput').onclick=()=>testSource?stopTest():testOutput()
function rigControls(){
  return '<div class="monitorBox"><button class="plain hear" id="preHear" aria-label="Hear guitar" aria-pressed="false"><span class="listenLine">'+icon('Headphones')+'Hear guitar</span><span class="monitorState"><span id="preState">Off</span><span class="monitorSwitch"></span></span></button>'+
    '<div id="preGain" class="potSlot"></div><p class="listenText" id="listenNote"></p>'+
    '<button class="plain confirmPhones" id="prePhones" hidden>Headphones connected</button></div>'
}
function bindRig(){
  paintAmp()
  $('preHear').onclick=()=>{
    monitorMuted=monitoring
    quickListen=!monitoring
    toggleMonitor(!monitoring)
  }
  $('prePhones').onclick=confirmPhones
  const level=knob('preGain','preLevel','Monitor volume',listenVolume,{reset:startLevels.guitar,travel:90})
  level.oninput=()=>adjustMonitor(+level.value)
  paintListener()
}
function adjustMonitor(value){
  listenVolume=value
  store('guitar-volume',value);store('rhythm-volume',guideLevel)
  for(const id of ['homeLevel','preLevel','alongLevel'])if($(id))setValue(id,value)
  sendMonitor()
}
function confirmPhones(){
  headphoneCheck=true;monitorMuted=false;quickListen=quick
  toggleMonitor(true)
}
$('confirmLive').onclick=confirmPhones
$('muteLive').onclick=()=>{
  monitorMuted=true;quickListen=false;toggleMonitor(false)
  if(quick&&!tunerRequested)closeQuick()
}
function sendMonitor(){
  const playing=mode==='player'
  const mix=playing?defaults():settings
  capture?.listen({on:monitoring,volume:listenVolume/100,channel,amp:playing?(alongDriven?$('alongAmp').value:'clean'):mix.amp,drive:mix.drive,depth:mix.depth,body:mix.body,clarity:mix.clarity,compression:mix.compression,reverb:mix.reverb})
}
function paintListener(warn=false){
  paintQuick()
  $('preHear').setAttribute('aria-pressed',monitoring)
  $('preState').textContent=monitoring?'On':'Off'
  $('preGain').hidden=!monitoring
  $('prePhones').hidden=!warn
  const note=$('listenNote')
  note.textContent=warn?'A microphone can pick up the speakers and cause feedback. Connect headphones first.':
    monitoring?'Turn Direct Monitor off on the Scarlett.':isMic(capture)?'Use headphones with a microphone.':autoMonitor?setupTip:'For direct monitoring, leave Hear guitar off.'
  note.className='listenText'+(warn?' warn':'')
  const guard=$('phoneGuard')
  if(warn&&$('libraryAlong')&&modal.open)$('libraryAlongPanel').after(guard)
  else if(warn&&!prefs.open)(mode==='player'?$('along').closest('.playPanel'):$('indicators')).after(guard)
  guard.hidden=!warn||prefs.open
}
function toggleMonitor(on){
  if(on&&(!capture?.node||capture.closed))return
  if(on&&isMic(capture)&&!headphoneCheck){paintListener(true);return}
  if(!on)endAlong()
  monitoring=on
  sendMonitor();paintListener()
  if(on&&alongRequested&&mode==='player'){
    alongRequested=false
    if(!sound.playing&&take&&drumBuf){
      startedAlong=true;priorLoop=loop;loop=true
      play(sound.time())
    }
  }
}
navigator.mediaDevices?.addEventListener?.('devicechange',()=>{
  headphoneCheck=false
  if(monitoring){
    quickListen=false;monitorMuted=true;toggleMonitor(false)
    toast('Audio devices changed. Check the output before listening again.')
  }
  if((prefs.open||!outputMenu.hidden)&&sound.ctx)fillOutputs(sound.ctx)
})
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    flushOnHide()
    stopRiff()
    if(leadPass)finishLead(true,'Recording interrupted. Keep RiffKit open during the take.')
    if(quick)closeQuick()
    if(mode==='home')stopJam()
    if(monitoring)toggleMonitor(false)
    if(testSource)stopTest()
    headphoneCheck=false
  }
})
function requestHome(){
  if(mode==='review'){leaveReview(false);return}
  if(mode==='finish'){leaveTake();return}
  if(armed){
    if(guide?.countIn&&sound.ctx.currentTime<guide.zero){endInput();unlock();reset();return}
    dialog('Leave recording?','<p>Finish the take to review and save it, or discard it and return home. Recording continues until you choose.</p><button class="primary" id="reviewTake">Finish & review</button><button id="discardTake" class="outline danger">Discard & go home</button><button id="stayLive" class="plain backExit">Keep recording</button>')
    $('reviewTake').onclick=()=>{closeDialog();stopRecording()}
    $('discardTake').onclick=()=>{closeDialog();endInput();unlock();reset()}
    $('stayLive').onclick=closeDialog
  }else if(mode==='player'){
    if(switching){
      settings=priorMix;priorMix=null;switching=false;renderNumber++
      rendering(false);paintStudio();trackSwitch()
    }
    leave(reset)
  }
}
$('homeBtn').onclick=requestHome

// Live and rendered controls share settings. The original input stays dry.
const knobs=['drive','depth','compression','reverb']
function controlName(id){
  if(!cleanChannel(settings.amp))return id
  return id==='drive'?'body':id==='depth'?'clarity':id
}
function addKnob(section,place,id){
  const key=place+id,label=document.createElement('div')
  const title=id[0].toUpperCase()+id.slice(1)
  label.className='rk-cell'
  label.innerHTML='<span class="rk-key">'+title+'</span>'+
    '<span class="rk-dial" title="Drag up or down. Double-tap to reset.">'+
      '<span class="rk-ticks"></span><span class="rk-sweep"></span><span class="rk-pot"></span><span class="rk-pointer"></span>'+
      '<input type="range" min="0" max="100" aria-orientation="vertical" id="'+key+'" aria-label="'+title+'"></span>'+
    '<output class="rk-reading" for="'+key+'" id="'+key+'Value"></output>'
  section.append(label)
  const slider=$(key)
  slider.step='0.1'
  verticalDial(slider,()=>{
    const preset=defaults()
    const control=controlName(id)
    return preset[control]??acousticDefaults[control]
  })
  slider.oninput=()=>{
    settings[controlName(id)]=+slider.value
    paintKnobs(id)
    if(mode!=='player'&&monitoring)sendMonitor()
  }
  slider.onchange=()=>{
    if(mode==='player')changeTone(false,true,null,null,true)
  }
}
for(const place of ['home','mix']){
  for(const id of knobs)addKnob($(place+'Knobs'),place,id)
}
// This is the output gain of the monitor only. Recording always takes
// its samples directly from the input, before the amp and level control.
$('homeKnobs').append($('homeLevelSlot'))
const liveVolume=knob('homeLevelSlot','homeLevel','Volume',listenVolume,{reset:startLevels.guitar,travel:90,off:true})
liveVolume.setAttribute('aria-label','Guitar volume')
liveVolume.oninput=()=>adjustMonitor(+liveVolume.value)
setValue('alongLevel',listenVolume)
function paintKnobs(changed){
  const dry=settings.amp==='dry'
  for(const place of ['home','mix']){
    const section=$(place+'Knobs')
    if(!section)continue
    section.hidden=dry&&place==='mix'
    section.classList.toggle('volumeOnly',dry&&place==='home')
    section.classList.toggle('pair',!hasDrive(settings.amp)&&!cleanChannel(settings.amp))
    for(const id of knobs){
      if(changed&&changed!==id)continue
      const key=place+id,slider=$(key)
      if(!slider)continue
      const control=controlName(id)
      const label=slider.closest('.rk-cell')
      label.hidden=dry||((id==='drive'||id==='depth')&&id===control&&!hasDrive(settings.amp))
      const title=control[0].toUpperCase()+control.slice(1)
      if(!changed&&id==='compression')label.firstElementChild.innerHTML='Comp<span>ression</span>'
      else if(!changed)label.firstElementChild.textContent=title
      slider.setAttribute('aria-label',title)
      slider.value=settings[control]??acousticDefaults[control]
      label.style.setProperty('--rk-angle',(+slider.value*2.76).toFixed(2)+'deg')
      const value=(id==='compression'||id==='reverb')&&!+slider.value?'Off':slider.value+'%'
      $(key+'Value').textContent=value
      $(key+'Value').setAttribute('aria-label','Edit '+title.toLowerCase()+' · '+value)
      const description=id!=='compression'||!settings[id]?value:
        value+(settings[id]===ampDefault?', amp default':settings[id]<ampDefault?', reduced amp levelling':', added compression')
      slider.setAttribute('aria-valuetext',description)
    }
  }
}

const millis=s=>Math.round(Math.abs(s)*1000)
function appendTimingAverage(el,result,estimated=false){
  if(result?.score==null)return
  const avg=document.createElement('span')
  avg.className='timingAverage'
  avg.textContent='Avg '+(estimated||result.uncertain?'≈ ':'')+result.score+'%'
  avg.title=result.hits+' of '+result.count+' picks on time before tightening'+(result.window?' · ±'+millis(result.window)+' ms':'')
  avg.setAttribute('aria-label','Timing average '+result.score+'%')
  el.append(avg)
}
function timingMeter(stat){
  const meter=$('jamMeter'),hit=!!stat?.count
  if(!meter.firstElementChild)meter.innerHTML=
    '<div class="meterInfo"><strong>Timing <b class="timingLamps" role="img"><i></i><i></i><i></i><i></i><i></i></b></strong><small></small></div>'
  const lamps=meter.querySelector('.timingLamps'),light=timingLight(stat)
  lamps.dataset.level=light.level
  lamps.setAttribute('aria-label',light.label)
  const status=meter.querySelector('small')
  status.replaceChildren()
  if(hit)appendTimingAverage(status,passTiming)
  status.hidden=!hit
  meter.title=hit?stat.hits+' of '+stat.count+' picks within ±'+millis(stat.window)+' ms':light.label
}
function paintTight(){
  $('tighten').value=settings.tighten;paintRange($('tighten'))
}
function paintTiming(){if(take&&!take.song)paintTight()}
$('tighten').oninput=()=>{settings.tighten=+$('tighten').value;paintTight()}
$('tighten').onchange=()=>changeTone(false,true)
const passTiming=new TimingAverage()
let recent=[],previousPick=-1
async function measureDelay(ctx,cap){
  const track=cap.stream.getAudioTracks()[0]
  const samples=[estimatedDelay(ctx,track)]
  // One browser timestamp can be stale at device start. Use a short
  // median, and then keep the recording reference fixed for the take.
  if(ctx.getOutputTimestamp)for(let i=1;i<5&&!cap.closed;i++){
    await delay(14)
    samples.push(estimatedDelay(ctx,track))
  }
  return samples.sort((a,b)=>a-b)[samples.length>>1]
}
function updateLatency(){
  latency=clamp(automaticDelay+compensation/1000,-.15,.55)
  $('latencyReadout').textContent=(capture?.node?'Device estimate '+Math.round(automaticDelay*1000)+' ms. Total '+Math.round(latency*1000)+' ms. ':'')+'Compensation adjusts recorded timing and the meter. It won’t shorten the delay in your headphones. Add milliseconds for consistently late picks or subtract for early picks.'
  clearTiming()
}
$('delayAmount').oninput=e=>{compensation=+e.target.value;store('delay-adjustment',compensation);updateLatency()}
$('liveGrid').onchange=e=>{liveGrid=+e.target.value;if(!take)settings.grid=liveGrid;store('live-grid',liveGrid);clearTiming()}
function clearTiming(){
  recent=[];previousPick=-1;passTiming.reset()
  timingMeter(null)
}
function liveAttack(time,c){
  if(c!==channel)return
  const ref=armed?guide:mode==='home'&&jam.playing?jam:null
  if(!ref||ref.countOnly||time-latency<(ref.loopStart??ref.zero)-.06)return
  const step=ref.beat/(armed?settings.grid:liveGrid)
  if(time-previousPick>ref.beat*4)recent=[]
  previousPick=time
  const error=beatError(time-latency,step,ref.zero)
  passTiming.add(error,step)
  recent.push(error)
  if(recent.length>16)recent.shift()
  timingMeter(stats(recent,step))
}
let jamFrame=0,jamRequest=0
function jamButton(){
  const running=jam.playing||!!(mode==='home'&&guide)
  const type=backingNames[backing]
  $('jam').textContent=(running?'Stop ':'Play ')+type
  $('jam').setAttribute('aria-pressed',running)
  if(mode==='home'&&!running)rail.show(null,60/guideBPM,backing==='drums'?4:1,'loop')
  if(mode==='home')$('description').textContent=''
}
function stopJam(){
  cancelBeatHolds()
  clearTimeout(tempoTimer)
  jamRequest++;jam.stop();$('jam').disabled=false
  if(mode==='home'&&guide)stopGuide()
  cancelAnimationFrame(jamFrame);jamButton()
  if(mode==='home')clearTiming()
}
function runJam(countIn=false){
  clearTimeout(tempoTimer)
  if(mode!=='home')return
  jam.start(guideBPM,kit,{...settings,backing},guideLevel/100,displayJam,countIn)
}
function displayJam(changed){
  jamButton()
  if(changed)clearTiming()
  cancelAnimationFrame(jamFrame)
  const pulse=()=>{
    if(!jam.playing)return
    const elapsed=sound.ctx.currentTime-jam.zero
    if(jam.counting)rail.show(elapsed+4*jam.count.beat,jam.count.beat,1,'count')
    else rail.show(elapsed,jam.beat,backing==='drums'?4:1)
    jamFrame=requestAnimationFrame(pulse)
  }
  pulse()
}
async function startJam(autoListen){
  const req=++jamRequest
  message();stopTest();$('jam').disabled=true
  if(autoListen&&autoMonitor&&!monitorMuted&&!monitoring){
    if(!quick)openQuick(true)
    else if(capture?.node){quickListen=true;toggleMonitor(true)}
  }
  try{
    await sound.wake(quick)
    if(needsKit()&&!kit)kit=await loadKit()
    if(req!==jamRequest||mode!=='home')return
    runJam(needsKit())
  }catch(e){if(req===jamRequest)message(e.message)}
  finally{if(req===jamRequest)$('jam').disabled=false}
}
$('jam').onclick=()=>{
  if(jam.playing||guide){stopJam();return}
  startJam(true)
}
function setBacking(value){
  if(!Object.hasOwn(backingNames,value))value='drums'
  const running=jam.playing||!!guide
  stopJam()
  $('backingType').value=backing=value
  $('drumReverb').disabled=!needsKit()
  setValue('drumReverb',settings.drumReverb??defaultRoom())
  syncPresetKeys()
  try{localStorage.setItem('riffkit-backing',value)}catch{}
  jamButton()
  if(running)startJam(false)
}
$('backingType').onchange=e=>setBacking(e.target.value)
$('jamRange').oninput=e=>setGuideBpm(+e.target.value,'slide')
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon))
styles.forEach((name,i)=>{
  const b=document.createElement('button')
  b.className='cover';b.dataset.style=name
  b.innerHTML='<span class="coverArt" style="--x:'+(i%3)*50+'%;--y:'+Math.floor(i/3)*100+'%"></span><span class="ampLamps beatLamps" aria-hidden="true"></span><strong>'+name+'</strong>'
  b.setAttribute('aria-keyshortcuts','F')
  const playingBeat=()=>{
    if(settings.simpleBeat||settings.style!==name||document.hidden||modal.open||prefs.open||$('backupPanel').open)return null
    if(mode==='home'&&backing==='drums'&&jam.playing&&!jam.counting||
       mode==='live'&&backing==='drums'&&armed&&guide&&sound.ctx.currentTime>=guide.zero||
       mode==='player'&&take&&!take.song&&sound.playing&&(playingPreview||audibleDrums()))return settings.beat||0
    return null
  }
  cancelHolds.push(bindBeatHold(b,playingBeat,beat=>{
    const {on,persistent}=favourites.toggle(name,beat)
    paintBeats()
    toast(name+' · Beat '+(beat+1)+(on?' added to favourites':' removed from favourites')+(persistent?'':' · This session only'))
  },()=>{
    if(mode==='live')return
    if(settings.simpleBeat&&name===settings.style)settings.beat=0
    else{
      const changed=settings.style!==name
      selectBeat(settings,name)
      if(changed)settings.double=Math.round(settings.double/10)*10
    }
    settings.simpleBeat=false
    if(mode==='home'&&backing!=='drums')setBacking('drums')
    mark();rebuild()
    if(mode==='home'&&!jam.playing&&!jam.active&&!$('jam').disabled)startJam(false)
    if(mode==='player'&&!sound.playing){
      const current=take
      sound.wake(!!capture).then(()=>{
        if(mode==='player'&&current===take&&!modal.open&&!sound.playing)play(sound.pos)
      }).catch(e=>message(e.message))
    }
  }))
  $('covers').append(b)
})
window.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.code!=='Space'||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||modal.open||
    prefs.open||!outputMenu.hidden||$('backupPanel').open||e.target.isContentEditable||
    e.target.closest('select,textarea,input:not([type=range]),[role=textbox],a'))return
  if(e.repeat){e.preventDefault();return}
  const button=e.target.closest('button')
  // Keep space activation for keyboard navigation. Transport shortcuts
  // also work after clicking a beat, an amp control or a knob with a mouse.
  if(!e.shiftKey&&!leadPass&&mode!=='live'&&button&&button.matches(':focus-visible')&&
    !['jam','record','play','preview','leadRecord'].includes(button.id)&&lastKeyFocus)return
  if(leadPass){e.preventDefault();finishLead();return}
  if(saving||arranging)return
  if(testSource){e.preventDefault();stopTest();return}
  let action
  if(mode==='live')action='stop'
  else if(mode==='home')action=e.shiftKey||(button?.id==='record'&&!jam.playing)?'record':'jam'
  else if(mode==='review'){e.preventDefault();stopRiff();return}
  else if(mode==='player')action=(e.shiftKey||lastKeyFocus&&button?.id==='leadRecord')&&take?.song?'leadRecord':playingPreview?'preview':'play'
  if(action){e.preventDefault();$(action).click()}
})
let lastKeyFocus=false
document.addEventListener('pointerdown',()=>{lastKeyFocus=false},true)
document.addEventListener('keydown',e=>{if(e.key==='Tab')lastKeyFocus=true},true)
$('backingType').value=backing
installBackup(()=>!armed&&!saving&&!capture&&!modal.open&&(mode==='home'||mode==='player'))
show('home');applySettings();updateLatency()
refreshDrafts=recoveryPanel({dialog,closeDialog,pause,esc,icon,
  available:()=>mode==='home'&&!armed&&!saving,resume:resumeDraft})
// Browser history can restore native input values after the studio is
// initialised. Reconcile them with the audio state on a back navigation.
window.addEventListener('pageshow',()=>requestAnimationFrame(()=>{
  if(mode!=='home')return
  paintTempo()
  $('backingType').value=backing
  $('liveGrid').value=liveGrid
  setValue('jamVolume',guideLevel)
  setValue('homeLevel',listenVolume)
  setValue('studioDefault',enhancement)
  setValue('delayAmount',compensation)
  applySettings()
}))
loadKit().then(data=>kit=data).catch(()=>{})

// Hand off only the rig for this tab. No song, audio or library keys travel.
$('openStage').addEventListener('click',()=>{
  if(mode!=='home')return
  const {amp,drive,depth,compression,reverb,style,beat,kitTone,drumReverb,drumPunch,double}=settings
  try{sessionStorage.setItem('riffkit-to-stage',JSON.stringify({amp,drive,depth,compression,reverb,style,beat,kitTone,drumReverb,drumPunch,double,device:preferredDevice,input:quick?channel:null,sink:sound.ctx?.sinkId}))}catch{}
  stopJam();closeQuick()
})
