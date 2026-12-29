import {linkedGuide,installGuide,undoGuide,songTag,readPortableSong,readSongTag,restoreSettings} from './stage-portable.js?v=50'
import {checkTab,isTimed,followRecording,mappedGuide,invalidate} from './stage-sync.js?v=49'
import {Capture,chooseChannel,isSolo,captureError} from './capture.js?v=28'
import {tones,defaultAmp} from './amp.js?v=28'
import {styles,profiles,beatCount} from './drums.js?v=28'
import {roomDefault} from './drum-room.js?v=28'
import {knob} from './knobs.js?v=25'
import {estimatedDelay} from './meters.js?v=23'
import {outputChoices,route} from './output.js'
import {clickBar} from './song.js?v=28'
import {Audition} from './stage-audition.js?v=32'
import {defaultMix} from './stage-production.js?v=32'
import {songs as drills,phrase} from './stage-songs.js?v=32'
import {faultline} from './stage-faultline.js?v=33'
import {region,standard,dropD,clamp,mod,mapTrack,parseMidi,parseXML} from './stage-chart.js?v=29'
import {Score,calibration,PickReader} from './stage-score.js?v=49'
import {Board,MotionClock} from './stage-draw.js?v=49'
import {Player} from './stage-player.js?v=33'

const songs=[faultline,...drills]
const $=s=>document.getElementById(s)
const icon=n=>'<svg class="icon '+(['Play','Pause','Square'].includes(n)?'fill':'')+'" aria-hidden="true"><use href="assets/icons.svg#'+n+'"/></svg>'
document.querySelectorAll('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon))
const set=(id,t)=>{if($(id).textContent!==String(t))$(id).textContent=t}
function load(key,v,lo=0,hi=100){
  try{const s=localStorage.getItem('riffkit-'+key);if(s!==null&&Number.isFinite(+s))return clamp(+s,lo,hi)}catch{}
  return v
}
const save=(key,val)=>{try{localStorage.setItem('riffkit-'+key,String(val))}catch{}}
const initialUrl=new URL(location.href)
let guideLink=initialUrl.hash.startsWith('#guide1.')?initialUrl.hash:''
if(guideLink){
  // Keep the sealed payload out of bookmarks and subsequent navigation.
  initialUrl.hash='#songs'
  try{history.replaceState(history.state,'',initialUrl)}catch{}
}
const linkedSong=songs.find(song=>song.id===initialUrl.searchParams.get('song'))
let incoming={}
try{incoming=JSON.parse(sessionStorage.getItem('riffkit-to-stage')||'{}')||{};sessionStorage.removeItem('riffkit-to-stage')}catch{}
const values={
  amp:defaultAmp,style:styles[0],beat:0,kitTone:'metal',drive:82,depth:78,compression:50,reverb:0,drumPunch:50,double:30,
  drums:load('rhythm-volume',defaultMix.drums),bass:load('stage-bass',defaultMix.bass),
  example:load('stage-example',defaultMix.rhythm),partner:load('stage-partner',defaultMix.lead),guitar:load('guitar-volume',35),
  ...drills[0].rig,
  ...incoming,...linkedSong?.rig
}
let songBeat=!!linkedSong||!incoming.style||(values.style===styles[0]&&values.beat===0)
if(!styles.includes(values.style))values.style=styles[0]
values.drumReverb??=roomDefault(values.kitTone)
function voice({amp,drive,depth,compression,reverb}){return {amp,drive,depth,compression,reverb}}
const initialSong=linkedSong||faultline
if(!linkedSong&&!incoming.amp)Object.assign(values,initialSong.rig)
const voices={rhythm:voice(values),lead:initialSong.lead.voice}
let part=phrase(initialSong,initialUrl.searchParams.get('part')),segment=region(part),percent=part.sections?100:75,tab=false,noticeTimer,resizeFrame
if(part.role==='lead')Object.assign(values,voices.lead)
let cap=null,channel=0,inputDelay=0,reader,measure,connected=false,previewed=false
let offset=load('stage-offset',load('delay-adjustment',0,-150,150),-150,150)
let score,flash,speedWins=0,roundNo=0,painted=-1,lastControl=performance.now(),lastPos=0
const board=new Board($('board'))
const motion=new MotionClock()
function message(t,ms=0){
  clearTimeout(noticeTimer)
  $('notice').hidden=!t;set('notice',t)
  if(ms)noticeTimer=setTimeout(()=>message(''),ms)
}
function warn(t,where='audioError'){
  $(where).hidden=!t;set(where,t)
}
const band=new Player(text=>{message(text);transport()},error=>message(error,6000))
const sound=band.sound
const vol=knob('volSlot','volume','Volume',load('output-level',100),{reset:100})
vol.oninput=()=>{sound.setOutputLevel(vol.value);save('output-level',vol.value)}
sound.setOutputLevel(vol.value)
function transport(){
  const on=band.playing||band.starting
  const label=on?'Pause':'Play'
  if($('play').getAttribute('aria-label')!==label){
    $('play').innerHTML=icon(label);$('play').setAttribute('aria-label',label)
  }
  if(!on)document.body.classList.remove('idle')
}
function resize(){
  board.resize(tab,segment.tuning)
  paint()
}
new ResizeObserver(()=>{cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(resize)}).observe($('board'))
document.fonts.ready.then(resize)
function switchView(useTab){
  tab=useTab
  document.body.classList.toggle('inTab',tab)
  $('stage').setAttribute('aria-pressed',!tab);$('tab').setAttribute('aria-pressed',tab)
  resize()
}
$('tab').onclick=()=>switchView(true)
$('stage').onclick=()=>switchView(false)
function systemFull(){return document.fullscreenElement||document.webkitFullscreenElement}
function focusMode(on){
  document.body.classList.toggle('focusMode',on)
  displayFull()
  message(on?'Focus view · Use Control + Command + F for Mac full screen.':'',3500)
}
async function fullscreen(){
  if(document.body.classList.contains('focusMode'))return focusMode(false)
  try{
    if(systemFull())await (document.exitFullscreen||document.webkitExitFullscreen).call(document)
    else{
      const root=document.documentElement
      await (root.requestFullscreen||root.webkitRequestFullscreen).call(root)
    }
  }catch{focusMode(true)}
}
$('full').onclick=fullscreen
for(const event of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(event,displayFull)
function displayFull(){
  const on=systemFull()||document.body.classList.contains('focusMode')
  $('full').title=on?'Exit full screen (F)':'Full screen (F)'
  $('full').setAttribute('aria-label',on?'Exit full screen':'Full screen')
  $('full').querySelector('path').setAttribute('d',on?'M9 3V9H3M15 3V9H21M3 15H9V21M15 21V15H21':'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15')
  resize()
}

function openDialog(el,pause=true){
  if(pause&&(band.starting||band.playing))pauseBand()
  awake();el.showModal()
}
function awake(){lastControl=performance.now();document.body.classList.remove('idle')}
document.addEventListener('pointermove',awake,{passive:true})
document.addEventListener('pointerdown',awake,{passive:true})
for(const dialog of document.querySelectorAll('dialog')){
  dialog.querySelector('.close').onclick=()=>dialog.close()
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return
    const r=dialog.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()
  })
  dialog.addEventListener('close',()=>{awake();if(dialog.id==='settings')stopCalibration()})
}

function formatLabel(){
  const pct=percent+'%',bpm=+((part.bpm*percent/100).toFixed(1))
  $('speed').title=pct+' · '+bpm+' BPM'
  set('title',labelFor(part))
  if(part.tape){
    const source=isTimed(part.chart)?'Timed tab':part.chart?.excerpt===true?'Clip tab':part.chart?'Tab':'Auto'
    const tempo=part.chart?.bpm||part.tape.tempo
    const label=part.events.length?source+' · '+(part.tuning[0]===38?'Drop D':'E standard'):'Free Play'
    set('subtitle',label+(tempo?' · '+Math.round(tempo*percent/100)+' BPM':''))
    if(tempo)$('speed').title=pct+' · '+Math.round(tempo*percent/100)+' BPM'
    document.title=part.title+' · RiffKit Stage'
    $('part').title=part.title;$('part').setAttribute('aria-label','Choose song · '+part.title)
    return
  }
  const tune=part.tuning[0]===38?'Drop D':'E standard'
  set('subtitle',(part.id?'':part.part+' · ')+tune+' · '+bpm+' BPM')
  document.title=labelFor(part)+' · '+(part.role==='lead'?'Lead':'Rhythm')+' guitar · RiffKit Stage'
  $('part').title=part.title+' · Choose song'
  $('part').setAttribute('aria-label','Choose song · '+part.title)
}
function speeds(){
  $('speed').replaceChildren()
  for(let n=50;n<=125;n+=5)if(part.tape||n*part.bpm<=18000&&n*part.bpm>=4000)$('speed').add(new Option(n+'%',n))
  percent=clamp(percent,+$('speed').options[0].value,+$('speed').options[$('speed').options.length-1].value)
  $('speed').value=percent;formatLabel()
}
let renderTimer
function prepare(){
  clearTimeout(renderTimer);renderTimer=null
  const {style,beat,kitTone,drumPunch,drumReverb,double}=values
  voices[part.role||'rhythm']=voice(values)
  if(part.tape){
    band.job++;band.data={segment,record:{}};band.ready=true;band.broken=false;band.render=null;band.buffers=null;band.status('')
    return
  }
  if(part.sections){
    band.prepare({segment,bpm:part.bpm*percent/100,record:{id:part.id,bars:part.bars,tempo:part.bpm}})
    return
  }
  const base=songs.find(song=>song.id===part.id)
  const cut=role=>({...region(phrase(base,role),segment.start,segment.bars),songId:base.id})
  band.prepare({segment:base?cut('rhythm'):segment,lead:base?cut('lead'):null,leadVoice:voices.lead,
    bpm:part.bpm*percent/100,settings:{songBeat,style,beat,kitTone,drumPunch,drumReverb,double,...voices.rhythm}})
}
function adjustSpeed(goal){
  const v=clamp(goal,+$('speed').options[0].value,+$('speed').options[$('speed').options.length-1].value)
  if(v===percent)return
  percent=v;$('speed').value=v;formatLabel();speedWins=0
  if(part.tape){if(band.playing)band.swap(false);return}
  prepare()
}
$('speed').onchange=()=>adjustSpeed(+$('speed').value)
function levels(){
  // The stem files are already at their master levels. Knobs at the
  // normal defaults play the same balance as the full-band preview.
  if(part.sections){
    const solo=part.role==='lead'
    band.volume('drums',values.drums/defaultMix.drums)
    band.volume('bass',values.bass/defaultMix.bass)
    band.volume(solo?'lead':'guide',$('guide').checked?values.example/defaultMix.rhythm:0)
    band.volume(solo?'guide':'lead',values.partner/defaultMix.lead)
    return
  }
  band.volume('drums',values.drums/100);band.volume('bass',values.bass/100)
  const solo=part.role==='lead'
  band.volume(solo?'lead':'guide',$('guide').checked?values.example/100:0)
  band.volume(solo?'guide':'lead',part.lead?values.partner/100:0)
}
$('guide').onchange=levels
function monitor(){
  if(!connected)return
  const {amp,drive,depth,compression,reverb}=values
  cap.listen({on:$('monitor').checked,channel,amp,volume:values.guitar/100,drive,depth,compression,reverb})
}
function control(group,id,label,opts={}){
  const slot=document.createElement('div')
  slot.id=id+'Pot';$(group).append(slot)
  const input=knob(slot.id,id,label,values[id],opts)
  input.oninput=()=>{
    values[id]=+input.value
    if(group==='levels'){
      levels()
      if(id==='bass'||id==='example'||id==='partner')save('stage-'+id,values[id])
    }
    if(group==='tone'||id==='guitar')monitor()
  }
  if(group!=='levels')input.onchange=()=>{
    if(!part.sections){clearTimeout(renderTimer);renderTimer=setTimeout(prepare,110)}
  }
}
for(const [name,label] of Object.entries({guitar:'Live guitar',example:'Guide',partner:'Lead',drums:'Drums',bass:'Bass'}))control('levels',name,label)
for(const [name,label] of Object.entries({drive:'Drive',depth:'Depth',compression:'Comp',reverb:'Reverb'}))control('tone',name,label,{off:true})
control('shell','double','Double kick',{step:5,snap:5,off:true})
control('shell','drumPunch','Punch')
control('shell','drumReverb','Reverb',{off:true})
function clean(){
  for(const id of ['drive','depth'])$(id).disabled=values.amp==='clean'
}
for(const t of tones)$('amp').add(new Option(t.title,t.id))
$('amp').add(new Option('Clean electric','clean'))
$('amp').value=values.amp
if(!$('amp').value)$('amp').value=values.amp=defaultAmp
$('amp').onchange=()=>{values.amp=$('amp').value;clean();monitor();if(!part.sections)prepare()}
clean()
$('kit').value=values.kitTone
$('kit').onchange=()=>{values.kitTone=$('kit').value;prepare()}
$('mix').onclick=()=>openDialog($('mixer'),false)
const originalGroove=new Option('Song groove','song')
$('groove').add(originalGroove)
for(const s of styles)$('groove').add(new Option(s,s))
function drumChoices(){
  originalGroove.disabled=originalGroove.hidden=!part.id
  if(!part.id)songBeat=false
  $('groove').value=songBeat?'song':values.style
  $('beat').hidden=songBeat
  $('beat').value=values.beat
}
$('groove').onchange=()=>{
  songBeat=$('groove').value==='song'&&!!part.id
  if(songBeat){
    values.double=part.rig.double
  }else{
    values.style=$('groove').value
    values.double=profiles[values.style].double
    values.beat=0
  }
  $('double').value=values.double;$('double').repaint()
  drumChoices();prepare()
}
for(let b=0;b<beatCount;b++)$('beat').add(new Option('Beat '+(b+1)+(b===4?' · Cowbell':''),b))
drumChoices()
$('beat').onchange=()=>{values.beat=+$('beat').value;prepare()}

function stats(){
  const evaluated=connected&&score?.tries
  $('accuracy').innerHTML=evaluated?score.accuracy+'<small>%</small>':'–'
  set('streak',connected?score?.run||0:'–')
  Array.from($('lamps').children).forEach((node,i)=>node.classList.toggle('on',!!evaluated&&score.accuracy>i*20))
  Array.from($('chain').children).forEach((node,i)=>node.classList.toggle('on',!!evaluated&&score.run>i))
}
function clearScore(beat=0){
  score=new Score(segment,Math.max(0,beat));roundNo=Math.floor(Math.max(0,beat)/segment.beats)
  flash=null;speedWins=0;reader?.clear();stats();$('summary').hidden=true
}
function ranges(song){
  if(!song.sections)return []
  const begin=i=>{
    if(i>=song.sections.length)return song.bars
    const [,bar,time]=song.sections[i]
    return song.tape&&time!=null?Math.max(0,time-.1)*song.bpm/240:bar
  }
  const list=song.sections.map(([name],i)=>({
    name,start:begin(i),bars:begin(i+1)-begin(i),key:song.tape?'take-'+i:name.toLowerCase().replaceAll(' ','-')
  }))
  return [{name:'Full song',start:0,bars:song.bars,key:'full'},...list]
}
function activeRange(){
  return ranges(part).find(r=>segment.start===r.start&&segment.bars===r.bars)
}
$('partRange').onchange=()=>{
  const range=ranges(part).find(r=>r.key===$('partRange').value)
  if(!range)return
  const resume=band.playing||band.starting
  choose(part,range.start,range.bars)
  setSongUrl(part)
  if(resume)band.play(false)
}
function showRanges(){
  const studio=!!part.sections
  const all=studio&&segment.bars===part.bars
  document.body.classList.toggle('albumView',all)
  $('chapters').hidden=!all
  $('partRack').hidden=!studio
  $('kitRack').hidden=$('drumControls').hidden=studio
  $('recordTip').hidden=!studio
  $('amp').title=studio?'Live guitar tone':'Guitar tone'
  $('barRail').classList.toggle('long',segment.bars>8)
  $('chapters').replaceChildren()
  $('partRange').replaceChildren()
  const picked=activeRange()
  if(!studio)return
  for(const range of ranges(part)){
    const option=new Option(range.name,range.key)
    $('partRange').add(option)
    if(!all||range.key==='full')continue
    const b=document.createElement('button')
    b.textContent=part.tape?range.name.split(' · ')[0]:range.name
    b.style.flex=range.bars+' 0 0'
    b.title='Jump to '+range.name+(part.tape?'':' · Bar '+(range.start+1))
    b.setAttribute('aria-label',b.title)
    b.onclick=()=>jump(range.start)
    b.dataset.from=range.start
    b.dataset.to=range.start+range.bars
    $('chapters').append(b)
  }
  if(!picked){
    const custom=new Option('Custom loop','custom')
    custom.disabled=true
    $('partRange').add(custom)
  }
  $('partRange').value=picked?.key||'custom'
}
let lamps=[]
function resetRail(){
  showRanges()
  $('barRail').replaceChildren()
  for(let i=0;i<segment.bars;i++){
    const b=document.createElement('button')
    b.setAttribute('aria-label','Jump to bar '+(segment.start+i+1))
    b.title='Bar '+(segment.start+i+1)
    b.innerHTML='<i></i>'.repeat(4)
    b.onclick=()=>jump(i)
    $('barRail').append(b)
  }
  lamps=$('barRail').querySelectorAll('i')
  painted=-1
  if(part.tape){Array.from($('barRail').children).forEach((b,i)=>{b.title='Jump to '+tapeClock((segment.start+i)*240/part.bpm);b.setAttribute('aria-label',b.title)});set('length',tapeClock(segment.beats*60/part.bpm));return}
  set('length',segment.bars+(segment.bars===1?' bar':' bars'))
}
function jump(i){
  const next=mod(i,segment.bars)*4
  clearScore(next);band.seek(next);paint()
}
function choose(next,start=0,bars=next.sections?next.bars:4,defer=false){
  closeSync();band.pause()
  $('syncToggle').hidden=!next.tape
  document.body.classList.toggle('tape',!!next.tape)
  document.body.classList.toggle('noNotes',!!next.tape&&!next.events.length)
  $('mode43').hidden=!next.tape
  if($('tapeMix'))$('tapeMix').hidden=!next.tape
  part=next;segment=part.tape?tapeSegment(part,start,bars):region(part,start,bars);band.frozen=0
  partControls();drumChoices();clearScore();speeds();resetRail();resize()
  if(!defer)prepare()
}
function paint(stamp){
  const beat=motion.position(band,stamp),pos=mod(Math.max(0,beat),segment.beats)
  lastPos=pos
  const isCount=beat<0&&band.playing
  if($('count').hidden===isCount)$('count').hidden=!isCount
  if(isCount)set('count',Math.min(4,Math.ceil(-beat)))
  const cell=isCount?-1:Math.floor(pos)
  if(painted!==cell){
    // Two lamps change on a normal beat, even in a multi-minute recording.
    for(let i=Math.max(0,Math.min(painted,cell));i<=Math.max(painted,cell)&&i<lamps.length;i++){
      lamps[i].classList.toggle('on',i<cell)
      lamps[i].classList.toggle('current',i===cell)
    }
    const barChanged=painted<0||Math.floor(painted/4)!==Math.floor(cell/4)
    painted=cell
    for(const b of $('chapters').children){
      const active=pos/4>=+b.dataset.from&&pos/4<+b.dataset.to
      if(active!==b.hasAttribute('aria-current')){
        if(active)b.setAttribute('aria-current','true')
        else b.removeAttribute('aria-current')
      }
    }
    if(!part.tape&&barChanged)$('bar').innerHTML='Bar '+(segment.start+Math.floor(pos/4)+1)+' <span>/ '+part.bars+'</span>'
  }
  if(part.tape)set('bar',tapeClock((segment.start*4+pos)*60/part.bpm)+' / '+tapeClock(part.tape.duration))
  if(part.sections&&part.role==='lead'&&!isCount){
    const next=segment.events.find(e=>e.at>pos+.02)
    const held=segment.events.some(e=>e.at<=pos+.02&&pos<e.at+e.len+.3)
    const left=Math.ceil((next?.at??(segment.beats+(segment.events[0]?.at??0)))-pos-.19)
    $('cueRest').hidden=!!segment.events.length&&(held||left<=3)
    if(!$('cueRest').hidden)set('cueRest',segment.events.length?'Lead in '+left+' beats':'Rhythm only · Choose the solo to practise lead')
  }else if(!$('cueRest').hidden)$('cueRest').hidden=true
  board.draw(segment,beat,flash)
}
function pauseBand(){
  band.pause();reader?.clear();flash=null;paint()
  if(connected&&score.tries){
    set('summary',score.hits+' / '+score.tries+' hits   ·   Best streak '+score.best)
    $('summary').hidden=false
  }
}
function toggle(){
  if(band.playing||band.starting)return pauseBand()
  $('summary').hidden=true
  band.play(!band.frozen&&$('countIn').checked)
  if(!part.tape&&!previewed&&!connected){
    previewed=true
    set('summary','Listen along · Connect guitar for scoring')
    $('summary').hidden=false
    setTimeout(()=>{if(!connected)$('summary').hidden=true},3600)
  }
}
function restart(){
  band.pause();band.frozen=cueBeat();clearScore(band.frozen);paint();band.play($('countIn').checked)
}
$('play').onclick=toggle
$('restart').onclick=restart
let feedbackTimer,keyboardFocus=false
document.addEventListener('pointerdown',()=>keyboardFocus=false,true)
function tick(stamp){
  if(band.playing){
    if(connected&&(!part.tape||part.events.length)){
      const pos=band.position(band.ctx.currentTime-inputDelay-offset/1000)
      reader.read((beat,samples,rate)=>score.pick(beat,band.period,samples,rate))
      score.transition(pos,band.period,band.ctx.sampleRate,()=>reader.recent(channel))
      const result=score.advance(pos,band.period)
      if(result){flash={...result,time:performance.now()};stats()}
      const lap=score.history.at(-1)
      if(lap&&lap.lap>roundNo&&pos>=lap.lap*segment.beats){
        roundNo=lap.lap
        speedWins=lap.percent>=90?speedWins+1:0
        const boost=$('auto').checked&&percent<100&&speedWins>=2
        if(boost)adjustSpeed(percent+5)
        set('summary','Loop '+lap.lap+' · '+lap.percent+'%'+(boost?' · Speed up to '+percent+'%':''))
        $('summary').hidden=false
        clearTimeout(feedbackTimer)
        feedbackTimer=setTimeout(()=>{if(band.playing)$('summary').hidden=true},1500)
      }
    }
    paint(stamp)
    if(stamp-lastControl>2800&&!document.body.classList.contains('idle')&&!document.querySelector('dialog[open]'))document.body.classList.add('idle')
  }
  requestAnimationFrame(tick)
}
function newLoop(){
  const first=+$('start').value
  const n=+$('bars').value||Math.max(1,Math.round(segment.bars))
  $('bars').replaceChildren()
  for(let i=1;i<=Math.min(part.sections?part.bars:4,part.bars-first);i++)$('bars').add(new Option(part.tape?tapeClock(i*240/part.bpm):i+(i===1?' bar':' bars'),i))
  $('bars').value=Math.min(n,part.bars-first)
  loopInfo()
}
function loopInfo(){
  const loop=region(part,+$('start').value,+$('bars').value)
  const n=loop.events.length
  const range=loop.bars===1?'Bar '+(loop.start+1):'Bars '+(loop.start+1)+'–'+(loop.start+loop.bars)
  const unit=part.role==='lead'?'note':'strum'
  set('loopInfo',n?range+' · '+n+' '+unit+(n===1?'':'s'):'No guitar notes in these bars. Pick another range.')
  if(part.tape)set('loopInfo',tapeClock(loop.start*240/part.bpm)+' – '+tapeClock((loop.start+loop.bars)*240/part.bpm))
  $('applyLoop').disabled=!part.tape&&!n
}
$('cycle').onclick=()=>{
  $('start').replaceChildren();$('bars').replaceChildren()
  for(let i=0;i<part.bars;i++)$('start').add(new Option(part.tape?tapeClock(i*240/part.bpm):'Bar '+(i+1),i))
  $('start').value=Math.min(part.bars-1,Math.round(segment.start));newLoop();openDialog($('loops'))
}
$('start').onchange=newLoop
$('bars').onchange=loopInfo
$('applyLoop').onclick=()=>{choose(part,+$('start').value,+$('bars').value);setSongUrl(part);$('loops').close()}
$('auto').onchange=()=>speedWins=0


let pending,partName,converted
function setSongUrl(song){
  // Put only built-in IDs in the URL. Uploaded files stay in this tab.
  const url=new URL(location.href)
  if(song?.id)url.searchParams.set('song',song.id)
  else url.searchParams.delete('song')
  if(song?.role==='lead')url.searchParams.set('part','lead')
  else url.searchParams.delete('part')
  const section=song?.sections&&activeRange()
  if(section&&section.key!=='full')url.searchParams.set('section',section.key)
  else url.searchParams.delete('section')
  if(url.hash==='#songs')url.hash=''
  try{history.replaceState(history.state,'',url)}catch{}
}
function applyVoice(name){
  Object.assign(values,voices[name])
  $('amp').value=values.amp
  for(const id of ['drive','depth','compression','reverb']){
    $(id).value=values[id]
    $(id).repaint()
  }
  clean();monitor()
}
function partControls(){
  const solo=part.role==='lead'
  $('roleSwitch').hidden=$('partnerPot').hidden=!part.lead
  $('rhythm').setAttribute('aria-pressed',!solo);$('lead').setAttribute('aria-pressed',solo)
  $('partnerPot').querySelector('.rk-key').textContent=solo?'Rhythm':'Lead'
  $('partner').setAttribute('aria-label',solo?'Rhythm guitar':'Lead guitar')
  set('ampHeading',part.sections?(solo?'Live lead amp':'Live rhythm amp'):part.lead?(solo?'Lead amp':'Rhythm amp'):'Guitar amp')
  set('guideLabel',part.lead?'Guide guitar · '+(solo?'Lead':'Rhythm'):'Guide guitar')
  levels()
}
function switchPart(name){
  if(!part.lead||(part.role||'rhythm')===name)return
  const song=songs.find(song=>song.id===part.id)
  // Both guitar tracks are already playing on the same clock. A change
  // of part only remaps the guide and starts scoring the new chart.
  if(renderTimer){clearTimeout(renderTimer);prepare()}
  voices[part.role||'rhythm']=voice(values)
  part=phrase(song,name)
  segment=region(part,segment.start,segment.bars)
  applyVoice(name);partControls();formatLabel();setSongUrl(part)
  clearScore(band.position());resize()
}
$('rhythm').onclick=()=>switchPart('rhythm')
$('lead').onclick=()=>switchPart('lead')
function selectSong(song,name){
  audition.stop()
  voices[part.role||'rhythm']=voice(values)
  {
    const rig=song.rig
    voices.rhythm=voice(rig);voices.lead=song.lead.voice
    Object.assign(values,rig)
    $('kit').value=rig.kitTone
    songBeat=true
    for(const id of ['double','drumPunch','drumReverb']){
      $(id).value=rig[id]
      $(id).repaint()
    }
  }
  percent=song.sections?100:75
  applyVoice(name)
  choose(phrase(song,name))
  setSongUrl(part)
  $('parts').close()
}
const rows=new Map()
const audition=new Audition(band,(id,state,duration)=>{
  const {row,button,title}=rows.get(id)
  const active=state!=='stopped'
  const label=active?'Stop preview':'Preview'
  button.dataset.state=state
  button.title=label+' · '+title
  button.setAttribute('aria-label',label+' '+title)
  button.setAttribute('aria-pressed',active)
  row.classList.toggle('audible',active)
  button.style.setProperty('--duration',(duration||0)+'s')
  button.innerHTML=icon(state==='loading'?'LoaderCircle':active?'Square':'Play')+
    '<svg class="ring" aria-hidden="true" viewBox="0 0 44 44"><circle cx="22" cy="22" r="20" pathLength="100"/></svg>'
},error=>warn(error,'fileError'))
function markSongs(){
  for(const [id,{row}] of rows){
    const current=id===part.id
    row.classList.toggle('current',current)
    for(const btn of row.querySelectorAll('[data-role]'))
      btn.setAttribute('aria-pressed',current&&btn.dataset.role===(part.role||'rhythm'))
  }
}
for(const song of songs){
  const row=document.createElement('div')
  row.className='songChoice'
  row.dataset.song=song.id
  row.style.setProperty('--vinyl',song.colour)
  row.innerHTML='<button class="preview" aria-pressed="false">'+icon('Play')+'</button>'+
    '<button class="songTitle"><b></b><small></small></button>'+
    '<div class="roleKeys"><button data-role="rhythm">Rhythm</button><button data-role="lead">Lead</button></div>'
  const button=row.querySelector('.preview')
  const title=song.shortTitle||song.title
  rows.set(song.id,{button,row,title})
  button.title='Preview · '+title
  button.setAttribute('aria-label','Preview '+title)
  button.onclick=()=>{warn('','fileError');audition.toggle(song.id)}
  row.querySelector('b').textContent=title
  row.querySelector('small').textContent=tapeClock(song.bars*240/song.bpm)+' · '+(song.tuning===dropD?'Drop D':'E standard')+' · '+song.bpm+' BPM'
  row.querySelector('.roleKeys').replaceWith(Object.assign(document.createElement('button'),{textContent:'Play',className:'runTape',onclick:()=>selectSong(song,'rhythm')}))
  const open=row.querySelector('.songTitle')
  open.title='Open '+song.title
  open.onclick=()=>selectSong(song,'rhythm')
  for(const btn of row.querySelectorAll('[data-role]')){
    btn.setAttribute('aria-label',btn.textContent+' · '+title)
    btn.onclick=()=>selectSong(song,btn.dataset.role)
  }
  $('songList').append(row)
}
$('parts').addEventListener('close',()=>audition.stop())
function showSongs(){
  $('songPicker').hidden=false
  $('adding').hidden=true
  warn('','fileError')
  markSongs()
  if(!$('parts').open)openDialog($('parts'))
  $('parts').scrollTop=0
}
$('part').onclick=showSongs
function lagLabel(){
  set('lag','Device estimate '+Math.round(inputDelay*1000)+' ms · Total '+Math.round(inputDelay*1000+offset)+' ms. A positive offset compensates for late input. This affects scoring only.')
}
function changeDelay(val){
  offset=clamp(Math.round(val)||0,-150,150)
  $('delay').value=offset;save('stage-offset',offset);lagLabel()
}
$('delay').value=offset
$('delay').onchange=()=>changeDelay(+$('delay').value)
async function updateRoute(){
  const {options,canRoute}=await outputChoices(band.ctx)
  $('output').replaceChildren(...options.map(d=>new Option(d.label,d.id)))
  $('output').disabled=!canRoute
  $('output').value=band.ctx?.sinkId||''
  $('routeTip').hidden=canRoute
}
async function latency(){
  const id=cap,ctx=band.ctx
  if(!ctx)return
  const delays=[]
  for(let i=0;i<5;i++){
    if(i)await new Promise(r=>setTimeout(r,18))
    if(id!==cap)return
    delays.push(estimatedDelay(ctx,cap?.stream?.getAudioTracks()[0]))
  }
  inputDelay=delays.sort((a,b)=>a-b)[2]
  band.delay=estimatedDelay(ctx);lagLabel()
}
$('output').onchange=async()=>{
  stopCalibration()
  try{await route(band.ctx,$('output').value);warn('');await latency()}
  catch(e){warn(e.message);await updateRoute()}
}
function detect(time,c){
  if(!connected||c!==channel)return
  if(measure){
    const t=time-inputDelay-measure.zero
    const step=Math.round(t/.6)
    if(step>=0&&step<8&&Math.abs(t-step*.6)<.225&&!measure.picks.has(step)){
      measure.picks.set(step,(t-step*.6)*1000)
    }
  }else if(band.playing)reader.watch(time,c,band.position(time-inputDelay-offset/1000))
}
const instructions=$('guideCal').textContent
function stopCalibration(){
  if(!measure)return
  clearInterval(measure.timer)
  try{measure.src.stop()}catch{}
  measure=null
  set('calibrate','Calibrate with muted strums')
  set('guideCal',instructions)
  monitor()
}
$('calibrate').onclick=async()=>{
  if(measure)return stopCalibration()
  if(!connected)return
  const ctx=await band.wake()
  if(!connected||!$('settings').open||measure)return
  const at=ctx.currentTime+.25
  const src=ctx.createBufferSource()
  src.buffer=sound.buffer([clickBar(ctx.sampleRate,100)],ctx.sampleRate)
  const gain=ctx.createGain();gain.gain.value=.63
  src.connect(gain);gain.connect(sound.out);src.loop=true
  src.onended=()=>{src.disconnect();gain.disconnect()}
  src.start(at);src.stop(at+.6*12)
  cap.listen({on:false})
  set('calibrate','Cancel calibration')
  const run=measure={zero:at+2.4,src,picks:new Map()}
  run.timer=setInterval(()=>{
    const relative=(ctx.currentTime-band.delay-run.zero)/.6,beat=Math.floor(relative)
    set('guideCal',beat<0?'Count in · '+Math.min(4,-beat):'Strum · '+Math.min(8,beat+1)+' / 8   ·   '+run.picks.size+' detected')
    if(relative>8.2){
      const v=calibration([...run.picks.values()])
      stopCalibration()
      if(v===null)set('guideCal','Too few consistent strums. Check the input meter and try again with headphones.')
      else{changeDelay(v);set('guideCal','Timing adjusted from '+run.picks.size+' strums. The offset is saved on this Mac.')}
    }
  },40)
}
function inputUI(){
  $('inputPanel').hidden=!connected
  $('plug').classList.toggle('live',connected)
  if(!connected)$('plug').classList.remove('signal')
  set('connectedName',connected?cap.label:'Guitar input')
  $('connectedName').title=cap?.label||''
  set('deviceName',connected?isSolo(cap.label)?'Scarlett Solo':cap.label:'Connect guitar')
  $('plug').title=connected?cap.label+' · Audio settings':'Connect your guitar for pitch and timing scores'
  set('connect',connected?'Disconnect':'Connect guitar')
  $('calibrate').disabled=!connected
  if(connected)$('channelRow').hidden=cap.channels<2
  $('monitor').disabled=!connected
  set('tip',connected&&!isSolo(cap.label)?'Use wired headphones before turning on live guitar. A microphone can pick up the backing track and affect your score.':'Connect your Scarlett Solo and wired headphones. Turn Direct Monitor off to hear RiffKit’s amp. Stage scores the dry signal without saving audio.')
}
function disconnect(){
  stopCalibration()
  connected=false
  reader?.close();reader=null
  cap?.close();cap=null;band.session=false
  $('guide').checked=true
  $('monitor').checked=false
  levels();inputUI();clearScore(band.position())
}
let inputRequest=0
function preferredChannel(device,count,id){
  if(count>1&&id===incoming.device&&(incoming.input===0||incoming.input===1))return incoming.input
  return chooseChannel(device.label,count)
}
async function connect(id){
  const request=++inputRequest
  const playing=band.playing
  if(playing||band.starting)pauseBand()
  disconnect()
  warn('');message('Connecting guitar…')
  set('connect','Connecting…');$('connect').disabled=$('plug').disabled=true
  try{
    band.session=true
    const ctx=await band.wake()
    if(request!==inputRequest)return
    let previousCount
    const candidate=cap=new Capture(ctx,{limit:1,output:sound.out,attack:detect,
      meter:(peaks,n)=>{
        if(!connected||cap!==candidate)return
        // A browser can initially report mono, then begin sending both USB channels.
        if(previousCount!==n){
          previousCount=n
          channel=preferredChannel(candidate,n,id)
          $('channel').value=channel
          if(channel===0&&n>1&&isSolo(candidate.label))$('monitor').checked=false
          monitor();clearScore(band.position())
        }
        $('channelRow').hidden=n<2
        if($('settings').open)$('signal').value=Math.min(1,Math.sqrt(peaks[channel]||0)*1.4)
        $('plug').classList.toggle('signal',(peaks[channel]||0)>.012)
      },
      ended:()=>{
        if(cap!==candidate)return
        disconnect();message('Guitar disconnected. Reconnect to resume scoring.',4400)
      }})
    try{await candidate.open(id)}
    catch(e){
      if(id&&['OverconstrainedError','NotFoundError'].includes(e.name)&&!candidate.closed&&!candidate.stream){
        id=undefined
        await candidate.open()
      }else throw e
    }
    if(cap!==candidate||candidate.closed||request!==inputRequest)return
    previousCount=candidate.channels
    channel=preferredChannel(candidate,previousCount,id)
    $('source').replaceChildren(...candidate.devices.map((d,i)=>new Option(d.label||'Input '+(i+1),d.deviceId)))
    if(!$('source').options.length)$('source').add(new Option(candidate.label,candidate.id))
    $('source').value=candidate.id;$('channel').value=channel
    reader=new PickReader(candidate);connected=true
    $('monitor').checked=isSolo(candidate.label)&&(candidate.channels===1||channel===1)&&load('auto-monitor',1,0,1)===1
    $('guide').checked=false;levels()
    inputUI();monitor();clearScore(band.position())
    if(incoming.sink&&ctx.setSinkId&&!ctx.sinkId)try{await route(ctx,incoming.sink)}catch{warn('Previous output unavailable. Using system output.')}
    await Promise.all([updateRoute(),latency()])
    if(!connected)return
    message($('monitor').checked?'Guitar connected · Live amp on':'Guitar connected · Monitoring off',2300)
    if(!isSolo(candidate.label)&&!$('settings').open)openDialog($('settings'))
    if(playing&&!$('settings').open)toggle()
  }catch(e){
    if(request!==inputRequest)return
    disconnect();message('')
    warn(captureError(e))
    if(!$('settings').open)openDialog($('settings'))
  }finally{
    $('connect').disabled=$('plug').disabled=false
    inputUI()
  }
}
$('source').onchange=()=>connect($('source').value)
$('channel').onchange=()=>{
  stopCalibration();channel=+$('channel').value
  if(channel===0&&isSolo(cap.label))$('monitor').checked=false
  monitor();clearScore(band.position())
}
$('monitor').onchange=()=>{if(!measure)monitor()}
$('connect').onclick=()=>connected?disconnect():connect(incoming.device)
$('plug').onclick=()=>connected?settings():connect(incoming.device)
async function settings(routeOnly=false){
  openDialog($('settings'))
  try{await band.wake();await Promise.all([updateRoute(),latency()])}catch(e){warn(e.message)}
  if(routeOnly&&$('settings').open)$('output').focus()
}
$('setup').onclick=()=>settings()
$('speaker').onclick=()=>settings(true)
document.addEventListener('keydown',e=>{
  if(e.key==='Tab')keyboardFocus=true
  if(e.metaKey||e.ctrlKey||e.altKey||document.querySelector('dialog[open]')||e.target.matches('input:not([type=range])'))return
  const key=e.key.toLowerCase()
  if(e.target.matches('select')&&(['arrowleft','arrowright','arrowdown','arrowup'].includes(key)||keyboardFocus&&key===' '))return
  if(keyboardFocus&&e.target.matches('button,a')&&key===' ')return
  if(key==='escape'&&!$('syncPanel').hidden)return closeSync()
  if(key==='escape'&&document.body.classList.contains('focusMode'))return focusMode(false)
  if(e.target.matches('[type=range]')&&key.startsWith('arrow'))return
  const actions={' ':toggle,r:restart,t:()=>switchView(!tab),f:fullscreen,m:()=>$(part.tape?'tapeMix':'mix').click(),
    arrowleft:()=>jump(Math.floor(lastPos/4)-1),arrowright:()=>jump(Math.floor(lastPos/4)+1),
    '+':()=>adjustSpeed(percent+5),'=':()=>adjustSpeed(percent+5),'-':()=>adjustSpeed(percent-5)}
  if(!Object.hasOwn(actions,key))return
  e.preventDefault();awake()
  if(!e.repeat)actions[key]()
})
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){audition.stop();if(band.playing||band.starting)pauseBand();stopCalibration()}
})
window.addEventListener('pagehide',()=>{inputRequest++;audition.stop();band.pause();disconnect()})
$("parts").addEventListener("tapeplay",()=>audition.stop())
function tapes(action,key,value){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('riffkit-tapeout',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('songs',{keyPath:'id'})
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>{
   const db=req.result
   try{
    const tx=db.transaction('songs',action==='getAll'?'readonly':'readwrite')
    const store=tx.objectStore('songs')
    const op=action==='getAll'?store.getAll():action==='delete'?store.delete(key):store.put(value)
    tx.oncomplete=()=>resolve(op.result)
    tx.onabort=()=>reject(tx.error)
   }catch(e){reject(e)}
   finally{db.close()}
  }
 })
}
// Local recordings have an exact seconds grid. No fabricated tempo or notes.
function tapeClock(t){
 const s=Math.max(0,Math.floor(t+1e-7))
 return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
}
function songPrefs(){
 try{return JSON.parse(localStorage.getItem('riffkit-library-v2')||'{}')||{}}catch{return {}}
}
function labelFor(p){return (p.id&&songPrefs()[p.id]?.name)||p.shortTitle||p.title}
// Time stretching by waveform similarity overlap-add. All stems share
// sample positions, including muted stems, so mix changes stay in phase.
function stretchTape(ctx,tracks,start,end,offset,base,rate){
 const hz=44100,hop=1323,step=hop/hz
 const lo=Math.round(start*hz),length=Math.max(1,Math.min(Math.round((end-start)*hz),...tracks.map(t=>t.buf.length-lo)))
 const wrap=x=>((x%length)+length)%length
 const live=new Set()
 let k=0,prior,timer,stopped=false
 // Read only the current overlap and its search window. Asking for the
 // entire channel repeatedly after source.start() can copy the whole take.
 const radius=440,margin=radius+4
 let reference=new Float32Array(hop),probe=new Float32Array(hop)
 const search=new Float32Array(hop+2*margin)
 function windowAt(buf,pos,out){
  const count=Math.min(length-pos,out.length)
  if(count===out.length)buf.copyFromChannel(out,0,lo+pos)
  else{
   buf.copyFromChannel(out.subarray(0,count),0,lo+pos)
   buf.copyFromChannel(out.subarray(count),0,lo)
  }
 }
 function stop(t){
  if(stopped)return
  stopped=true;clearInterval(timer)
  for(const src of live)src.stop(t)
 }
 function align(goal){
  if(prior==null||length<4*hop)return goal
  let best=goal,quality=-2
  const expected=wrap(prior+hop)
  // Find a strong reference channel for this overlap.
  let selected,peak=0
  for(const {buf} of tracks){
   windowAt(buf,expected,probe)
   let power=0
   for(let j=0;j<hop;j+=12)power+=probe[j]**2
   if(power>peak){
    peak=power;selected=buf
    const temp=reference;reference=probe;probe=temp
   }
  }
  if(!selected||peak<1e-7)return goal
  windowAt(selected,wrap(goal-margin),search)
  function trial(d,stride){
   const at=margin+d
   let a=0,b=0,c=0
   for(let j=0;j<hop;j+=stride){
    const x=reference[j],y=search[at+j]
    a+=x*y;b+=x*x;c+=y*y
   }
   const score=a/Math.sqrt(b*c+1e-18)-.07*Math.abs(d)/radius
   if(score>quality){quality=score;best=goal+d}
  }
  for(let d=-radius;d<=radius;d+=4)trial(d,8)
  const center=best-goal;quality=-2
  for(let d=center-4;d<=center+4;d++)trial(d,2)
  return wrap(best)
 }
 function schedule(){
  if(stopped)return
  const now=ctx.currentTime
  if(base+k*step<now-.06){k=Math.ceil((now-base)/step);prior=null}
  while(base+k*step<now+.32){
   const at=base+k*step
   const pos=align(wrap(Math.round(offset*hz+k*hop*rate)))
   for(const {level,buf} of tracks){
    const src=ctx.createBufferSource(),env=ctx.createGain()
    src.buffer=buf;src.loop=true;src.loopStart=start;src.loopEnd=end
    src.connect(env);env.connect(level)
    env.gain.setValueAtTime(0,at)
    env.gain.linearRampToValueAtTime(1,at+(k?step:.003))
    env.gain.setValueAtTime(1,at+step)
    env.gain.linearRampToValueAtTime(0,at+2*step)
    src.onended=()=>{live.delete(src);src.disconnect();env.disconnect();if(stopped&&!live.size)for(const t of tracks)t.level.disconnect()}
    live.add(src);src.start(at,start+pos/hz);src.stop(at+2*step)
   }
   prior=pos;k++
  }
 }
 for(const t of tracks)t.src={stop}
 schedule();timer=setInterval(schedule,75)
}

function syncPrefs(id){
 try{return JSON.parse(localStorage.getItem('rk-sync-'+id)||'{}')||{}}catch{return {}}
}
function closeSync(){
 $('syncPanel').hidden=true
 $('syncToggle').setAttribute('aria-expanded','false')
 if(part.listen){part.listen=false;part.routeMix?.()}
}
function mixAmount(song,name){
 if(song.listen)return name==='guitar'?1:0
 return song.isolated&&song.isolated!==name?0:(song.mix[name]??1)
}
function tapeSegment(song,start,bars){
 const cut=region(song,start,bars)
 const first=start*4
 if(song.ticks?.length)cut.grid=song.ticks.filter(t=>t.at>=first&&t.at<first+cut.beats).map(t=>({...t,at:t.at-first}))
 return cut
}
function configureSync(result,song,prefs){
 const chart=part.chart
 const scope=$('syncScope'),panel=$('syncPanel'),shift=$('syncOffset')
 const prefsKey='rk-sync-'+song.id
 const offsets=prefs.offsets??={}
 const baseTuning=result.drop?dropD:standard
 const tune=$('syncTuning'),weak=$('syncWeak')
 let enabled=result.events.length>0
 const savePrefs=()=>{
  try{localStorage.setItem(prefsKey,JSON.stringify(prefs))}
  catch{message('Timing updated for this session only.',3200)}
 }
 function refresh(){
  const nextTune=chart?standard:tune.value==='drop'?dropD:tune.value==='standard'?standard:baseTuning
  const mapped=mappedGuide(result,offsets,part.bpm,part.duration,!weak.checked)
  if(nextTune!==baseTuning){
   mapped.events=mapped.events.filter(e=>{
    e.notes=e.notes.map(n=>({...n,f:n.f+baseTuning[n.s]-nextTune[n.s]}))
    return e.notes.every(n=>n.f>=0&&n.f<=24)
   })
  }
  part.tuning=nextTune
  part.ticks=mapped.ticks
  part.events=enabled?mapped.events:[]
  segment=tapeSegment(part,segment.start,segment.bars)
  $('guide43').disabled=!result.events.length
  $('guide43').setAttribute('aria-pressed',enabled)
  $('free43').setAttribute('aria-pressed',!enabled)
  document.body.classList.toggle('noNotes',!part.events.length)
  clearScore(band.position());formatLabel();resize()
  set('syncSource',(isTimed(chart)?'Timed tab':chart?'Attached tab':result.source==='legacy'?'Previous estimate':'Auto estimate')+' · '+(nextTune===dropD?'Drop D':'E standard'))
  const low=chart&&result.events.length<.55*result.total
  set('syncHint',!mapped.events.length?'No clear matches. Check the guide or use Free Play.':
   low?'Weak match. Check that the tab is for this recording.':
   !chart?'Fingering is estimated. Attach a rhythm guide from Songs for exact string choices.':
   'Move notes earlier if they arrive late. Changes save with this take.')
 }
 scope.replaceChildren(new Option('Entire song','all'))
 for(const [i,s] of result.sections.entries())scope.add(new Option(tapeClock(s.start)+' · '+s.name,'s'+i))
 $('syncScopeLabel').hidden=!result.sections.length
 function display(){
  const ms=offsets[scope.value]||0
  shift.value=ms
  $('syncValue').value=(ms>0?'+':'')+ms+' ms'
 }
 function update(v){
  offsets[scope.value]=clamp(v,-2000,2000)
  display();savePrefs();refresh()
 }
 scope.onchange=display
 shift.oninput=()=>update(+shift.value)
 $('syncEarlier').onclick=()=>update(+shift.value-25)
 $('syncLater').onclick=()=>update(+shift.value+25)
 $('syncReset').onclick=()=>update(0)
 const listen=$('syncListen')
 listen.hidden=!part.audio.guitar
 listen.onclick=()=>{
  part.listen=!part.listen;part.routeMix()
  listen.setAttribute('aria-pressed',part.listen)
  listen.textContent=part.listen?'Restore mix':'Hear guitar only'
 }
 $('syncClose').onclick=()=>{closeSync();$('syncToggle').focus()}
 $('syncToggle').onclick=()=>{
  if(!panel.hidden){closeSync();return}
  panel.hidden=false;$('syncToggle').setAttribute('aria-expanded','true')
  listen.setAttribute('aria-pressed','false');listen.textContent='Hear guitar only'
 }
 $('syncTuningLabel').hidden=!!chart
 tune.options[0].text='Auto · '+(result.drop?'Drop D':'E')
 tune.value=prefs.tuning||'auto'
 tune.onchange=()=>{prefs.tuning=tune.value;savePrefs();refresh()}
 $('syncWeakLabel').hidden=!result.events.some(e=>e.weak)
 weak.checked=prefs.weak??false
 weak.onchange=()=>{prefs.weak=weak.checked;savePrefs();refresh()}
 $('guide43').onclick=()=>{enabled=true;refresh()}
 $('free43').onclick=()=>{enabled=false;closeSync();refresh()}
 display();refresh()
}

function cueFor(song){
 const saved=localStorage.getItem('stage-cue-'+song.id)
 return saved===null?0:Number(saved)
}
function cueBeat(){
 return part.tape&&segment.start===0&&segment.bars===part.bars?cueFor(part.tape)*part.bpm/60:0
}

function setupTapes(){
 const names=['vocals','guitar','drums','bass','piano','other'],list=$('songList'),dlg=$('parts')
 const pref=songPrefs()
 let loading=0,preview,previewURL,job,items=[]
 window.addEventListener('beforeunload',e=>{if(job){e.preventDefault();e.returnValue=''}})
 const action=(el,name,cb)=>{
  const b=document.createElement('button');b.textContent=name;b.onclick=cb;el.append(b);return b
 }
 function stop(){
  if(preview){preview.pause();preview.btn.textContent='▶';preview=null;URL.revokeObjectURL(previewURL)}
 }
 function updateFactory(){
  let missing=0
  for(const [id,entry] of rows){
   const {row}=entry
   row.hidden=!!pref[id]?.removed
   if(row.hidden)missing++
   const name=pref[id]?.name||entry.base
   entry.title=name
   row.querySelector('b').firstChild.nodeValue=name
   row.querySelector('.songTitle').title='Open '+name
   entry.button.setAttribute('aria-label','Preview '+name)
   for(const b of row.querySelectorAll('[data-role]'))b.setAttribute('aria-label',b.textContent+' · '+name)
  }
  formatLabel()
 }
 function storePrefs(){
  try{localStorage.setItem('riffkit-library-v2',JSON.stringify(pref));updateFactory()}
  catch{alert('Could not save these song settings in this browser.')}
 }
 function tools(row,id,name,tape){
  const more=action(row,'⋯',()=>{
   for(const el of list.querySelectorAll('.songTools'))if(el!==box){el.hidden=true;el.previousElementSibling.setAttribute('aria-expanded','false')}
   box.hidden=!box.hidden;more.setAttribute('aria-expanded',String(!box.hidden))
  })
  more.className='more';more.setAttribute('aria-label','Song options for '+name);more.setAttribute('aria-expanded','false')
  const box=document.createElement('div');box.className='songTools';box.hidden=true;row.append(box)
  action(box,'Rename',async()=>{
   const next=prompt('Song name',tape?tape.title:pref[id]?.name||name)?.trim().slice(0,96)
   if(!next)return
   more.click();more.setAttribute('aria-label','Song options for '+next)
   if(!tape){pref[id]={...pref[id],name:next};storePrefs();return}
   try{
    await tapes('put',null,{...tape,title:next})
    tape.title=next;row.querySelector('b').textContent=next
    if(part.tape?.id===id){part.title=next;part.tape.title=next;formatLabel()}
   }catch{alert('Could not rename the recording.')}
  })
  action(box,'Delete',async()=>{
   if(!confirm(tape?'Delete “'+tape.title+'” and its saved edits from this browser?':'Remove “'+(pref[id]?.name||name)+'” from this browser?'))return
   stop();audition.stop()
   if(tape){
    cancelMatch();if(job?.id===id)job.cancel()
    try{
     await tapes('delete',id);invalidate(id);localStorage.removeItem('rk-sync-'+id);localStorage.removeItem('rk-mix-'+id);localStorage.removeItem('stage-tab-'+id);localStorage.removeItem('stage-cue-'+id);localStorage.removeItem('stage-guide-undo-'+id);row.remove()
     if(part.tape?.id===id){band.pause();selectSong(songs.find(s=>!pref[s.id]?.removed)||songs[0],'rhythm');showSongs()}
    }catch{alert('Could not delete this recording.')}
   }else{pref[id]={...pref[id],removed:true};storePrefs()}
  }).className='removeSong'
  return box
 }
 for(const [id,entry] of rows){entry.base=entry.title;tools(entry.row,id,entry.title)}
 updateFactory()
 const regular=band.swap.bind(band)
 band.swap=function(count=false){
  if(!part.tape)return regular(count)
  this.waitCount=false
  count=false // Time sections are not a measured musical tempo.
  const ctx=this.ctx,at=ctx.currentTime+.055
  const elapsed=Math.max(0,this.playing?this.position(at):this.frozen)
  const p=elapsed%segment.beats
  this.silence(this.playing?at:ctx.currentTime)
  const seconds=60/part.bpm
  const start=segment.start*4*seconds,end=start+segment.beats*seconds
  const rate=percent/100,tracks=[]
  this.period=seconds/rate
  const base=at+(count?4*seconds:0)
  if(count)this.nodes.click=this.node(sound.buffer([clickBar(ctx.sampleRate,part.bpm)],ctx.sampleRate),at,0,.6,false)
  for(const [name,buf] of Object.entries(part.audio)){
   const level=ctx.createGain();level.connect(sound.out)
   level.gain.value=mixAmount(part,name)
   const track={level,buf,at:base}
   this.nodes[name==='mix'?'original':'stem_'+name]=track
   tracks.push(track)
   if(rate!==1)continue
   const src=track.src=ctx.createBufferSource()
   src.buffer=buf;src.loop=true;src.loopStart=start;src.loopEnd=Math.min(end,buf.duration)
   src.connect(level)
   src.onended=()=>{src.disconnect();level.disconnect()}
   src.start(base,start+p*seconds)
  }
  if(rate!==1)stretchTape(ctx,tracks,start,end,p*seconds,base,rate)
  this.zero=base-elapsed*this.period;this.playing=true
 }
 async function decode(song){
  const ctx=new OfflineAudioContext(2,1,44100)
  return ctx.decodeAudioData(await song.wav.arrayBuffer())
 }
 async function unpack(blob){
  const samples=new Int16Array(await blob.arrayBuffer())
  const buf=new AudioBuffer({numberOfChannels:2,length:samples.length/2,sampleRate:44100})
  const l=buf.getChannelData(0),r=buf.getChannelData(1)
  for(let i=0;i<l.length;i++){l[i]=samples[2*i]/32768;r[i]=samples[2*i+1]/32768}
  return buf
 }
 function mixer(){
  const rack=$('tapeRack');rack.replaceChildren()
  const song=part.tape
  if(!song)return
  let solo=''
  const levels=[]
  function routeMix(){
   part.isolated=solo
   for(const {name,button} of levels){
    button.setAttribute('aria-pressed',solo===name)
    band.volume(name==='mix'?'original':'stem_'+name,mixAmount(part,name))
   }
  }
  part.routeMix=routeMix
  for(const name of Object.keys(part.audio)){
   const row=document.createElement('div');row.className='stemLevel'
   const title=name==='mix'?'Recording':name[0].toUpperCase()+name.slice(1)
   row.innerHTML='<span></span><input type="range" min="0" max="125" step="1"><output></output>'
   row.firstChild.textContent=title
   const slider=row.querySelector('input'),out=row.querySelector('output')
   slider.setAttribute('aria-label',title+' volume')
   slider.value=Math.round((part.mix[name]??1)*100)
   let prior=100
   const mute=action(row,'Mute',()=>{if(+slider.value){prior=+slider.value;slider.value=0}else slider.value=prior;slider.oninput()})
   const button=action(row,'Solo',()=>{solo=solo===name?'':name;routeMix()})
   button.hidden=name==='mix';levels.push({name,button})
   slider.oninput=()=>{
    const v=+slider.value;out.textContent=v+'%';mute.textContent=v?'Mute':'Unmute'
    part.mix[name]=v/100
    routeMix()
    try{localStorage.setItem('rk-mix-'+song.id,JSON.stringify(part.mix))}catch{}
   }
   slider.oninput();rack.append(row)
  }
 }
 $('tapeMix').onclick=()=>{closeSync();openDialog($('tapeMixer'),false)}
 let matching
 function cancelMatch(){
  loading++;matching?.abort();matching=null
 }
 async function play(song,useStems){
  cancelMatch()
  const token=loading
  matching=new AbortController()
  const signal=matching.signal
  audition.stop();stop()
  const state=$('fileError')
  state.classList.add('matching')
  warn('Opening recording…','fileError')
  const entry=jobs.find(j=>j.song===song)
  const notify=p=>{
   if(token!==loading)return
   const msg=(chart?.excerpt===true?'Finding passage':chart?'Matching tab':'Checking guitar notes')+' · '+p+'%'
   if(entry&&!entry.pending&&job?.id!==song.id)entry.info.textContent=msg
   warn(msg,'fileError')
  }
  let chart=null
  try{
   const audio={}
   if(useStems&&song.stems){for(const name of names){
    audio[name]=await unpack(song.stems[name])
    if(signal.aborted)return
   }}
   else audio.mix=await decode(song)
   if(!dlg.open||token!==loading)return
   const raw=localStorage.getItem('stage-tab-'+song.id)
   if(raw)chart=checkTab(JSON.parse(raw),song)
   const prefs=syncPrefs(song.id)
   const duration=Object.values(audio)[0].duration,bars=Math.max(1,Math.round(duration*(chart?.bpm||song.tempo||120)/240))
   // The playback clock measures the original file. No quantization of
   // onsets, rests, cue point or offset to integer bars.
   const bpm=bars*240/duration,scale=bpm/60
   let result,issue=''
   try{
    if(!isTimed(chart))notify(0)
    result=await followRecording(song,audio,chart,'auto',signal,notify)
   }catch(e){
    if(signal.aborted)return
    result={source:'legacy',events:[],drop:false,sections:[],total:0,pulses:[]}
    issue=e.message+' · Free Play available.'
   }
   if(!dlg.open||token!==loading)return
   if(!chart&&!result.events.length&&song.guide?.length&&result.source==='legacy'){
    result.events=song.guide;result.drop=song.drop;issue='Matcher unavailable. Using previous estimate.'
   }
   if(!result.events.length&&!issue)issue=chart?'No clear matches. Check the attached guide.':'Free Play · No clear guitar notes yet.'
   if(result.events.length&&!prefs.weak&&result.events.every(e=>e.weak))issue='Uncertain notes hidden. Review them under Sync.'
   if(chart&&result.events.length&&result.events.length<.55*result.total)issue='Partial tab match. Check the guitar under Sync.'
   const sections=[]
   if(result.sections.length){
    for(const {name,start} of result.sections){
     const i=Math.round(start*scale/4)
     if(i<bars&&i>(sections.at(-1)?.[1]??-1))sections.push([tapeClock(start)+' · '+name,i,start])
    }
    if(sections[0]?.[1]>0)sections.unshift(['0:00',0,0])
   }else if(song.cuts?.length){
    for(const t of [0,...song.cuts]){
     const i=Math.round(t*scale/4)
     if(i<bars&&i>(sections.at(-1)?.[1]??-1))sections.push([tapeClock(t),i,t])
    }
   }
   if(!sections.length)for(let i=0;i<bars;i+=6)sections.push([tapeClock(i*4/scale),i])
   let mix={}
   try{mix=JSON.parse(localStorage.getItem('rk-mix-'+song.id)||'{}')}catch{}
   if(audio.guitar&&mix.guitar==null)mix.guitar=.15
   percent=100
   choose({tape:song,chart,audio,mix,title:song.title,part:'Tapeout',events:[],duration,bars,bpm,sections,tuning:standard},0,bars)
   band.frozen=cueBeat();painted=-1
   mixer();configureSync(result,song,prefs)
   setSongUrl(null);dlg.close();warn('','fileError')
   if(issue)message(issue,6000)
  }catch(e){if(token===loading)warn('Recording could not open. '+e.message,'fileError')}
  finally{
   if(entry&&job?.id!==song.id&&!entry.pending)entry.update()
   if(token===loading||!dlg.open)state.classList.remove('matching')
  }
 }
 const local='http://127.0.0.1:49176'
 let connectedMac=false
 const jobs=[]
 let pendingLink=null
 async function openLinked(entry,chart){
  if(!dlg.open||!entry.row.isConnected)return
  installGuide(entry.song,chart)
  pendingLink=null
  for(const j of jobs)j.update()
  warn('','fileError')
  await play(entry.song,true)
  if(part.tape?.id===entry.song.id&&!dlg.open)message('Timed tab ready · Press Play',3200)
 }
 async function applyLink(hash){
  const ticket=loading
  warn('Finding your recording…','fileError')
  try{
   const {found,chart}=await linkedGuide(hash,items)
   if(!dlg.open||ticket!==loading)return
   if(found.length===1){
    const entry=jobs.find(j=>j.song===found[0])
    if(entry)await openLinked(entry,chart)
   }else{
    pendingLink={found,chart}
    for(const j of jobs)j.update()
    warn('More than one copy matches. Choose a highlighted recording to apply the guide.','fileError')
   }
  }catch(e){if(ticket===loading)warn(e.message||'Open the original guide link again.','fileError')}
 }
 // A portable song can open directly. Never run separation on an already
 // isolated guitar file, and never overwrite a song with the same name.
 async function dropSong(file){
  const {song,settings}=await readPortableSong(file)
  restoreSettings(song.id,settings)
  try{await tapes('put',null,song)}catch(e){
   for(const k of ['stage-tab-','rk-sync-','rk-mix-','stage-cue-'])localStorage.removeItem(k+song.id)
   throw e
  }
  items.push(song);render(song)
  if(!song.ready43&&localStorage.getItem('rk-mac'))connectMac()
  return song
 }
 const isFile=e=>e.dataTransfer?.types.includes('Files')
 window.addEventListener('dragover',e=>{if(isFile(e))e.preventDefault()})
 window.addEventListener('drop',async e=>{
  if(!isFile(e))return
  e.preventDefault()
  if(Array.from(document.querySelectorAll('dialog[open]')).some(d=>d!==dlg))return
  showSongs()
  const files=e.dataTransfer.files
  if(files.length!==1)return warn('Drop one saved song at a time.','fileError')
  const ticket=loading
  warn('Opening song…','fileError')
  try{
   const song=await dropSong(files[0])
   if(ticket!==loading||!dlg.open)return
   warn('','fileError')
   if(song.ready43||localStorage.getItem('stage-tab-'+song.id))await play(song,true)
  }catch(e){warn(e.message,'fileError')}
 })
 const adding=$('adding')
 $('recordTape').onclick=()=>{adding.hidden=!adding.hidden;$('recordTape').setAttribute('aria-expanded',String(!adding.hidden))}
 dlg.addEventListener('close',()=>{adding.hidden=true;$('recordTape').setAttribute('aria-expanded','false')})
 async function connectMac(){
  try{
   const r=await fetch(local+'/status',{signal:AbortSignal.timeout(4500)})
   connectedMac=r.ok
  }catch{connectedMac=false}
  $('macHelp').hidden=connectedMac
  if(connectedMac){localStorage.setItem("rk-mac","1");for(const entry of jobs)entry.queue();pump()}
  else $('macState').textContent='Open the Mac helper and allow local network access in Chrome, then reconnect.'
 }
 $('reconnect').onclick=connectMac
 async function pump(){
  if(job||!connectedMac)return
  const entry=jobs.find(x=>x.pending&&x.row.isConnected)
  if(!entry)return
  entry.pending=false
  const {song,info,row}=entry
  const controller=new AbortController()
  const signal=controller.signal
  job={id:song.id,cancel:()=>controller.abort()}
  let timer
  const rename=row.querySelector('.songTools button')
  row.querySelector('progress').hidden=false;rename.disabled=true
  entry.retry.hidden=true
  try{
   info.textContent='Reading audio…'
   const audio=await decode(song)
   if(signal.aborted)return
   const L=audio.getChannelData(0),R=audio.numberOfChannels>1?audio.getChannelData(1):L
   const pcm=new Float32Array(L.length*2)
   for(let i=0;i<L.length;i++){pcm[i*2]=L[i];pcm[i*2+1]=R[i]}
   info.textContent='Preparing on Mac…'
   timer=setInterval(async()=>{
    try{
     const s=await (await fetch(local+'/status',{signal})).text()
     if(s!=='Ready'&&job?.id===song.id&&timer)info.textContent=s.slice(0,60)+'…'
    }catch{}
   },2500)
   const r=await fetch(local+'/prepare',{method:'POST',headers:{'X-RiffKit':'43'},body:pcm,signal})
   if(!r.ok)throw Error(r.status===409?'Mac busy':r.status===413?'Song too long':'Processing failed')
   const blob=await r.blob()
   clearInterval(timer);timer=null
   info.textContent='Saving mix…'
   const bytes=new Uint8Array(await blob.slice(0,8000000).arrayBuffer())
   const offset=bytes.indexOf(10)+1
   if(!offset||blob.size-offset!==L.length*24)throw Error('Incomplete mix')
   const meta=JSON.parse(new TextDecoder().decode(bytes.subarray(0,offset)))
   const stems={}
   names.forEach((name,i)=>stems[name]=blob.slice(offset+i*L.length*4,offset+(i+1)*L.length*4))
   if(signal.aborted)return
   const next={...song,guide:meta.guide,drop:meta.drop,tempo:meta.tempo,cuts:meta.cuts,beats:meta.beats,stems,ready43:true}
   await tapes('put',null,next)
   await invalidate(song.id);Object.assign(song,next);entry.update()
  }catch(e){
   if(!signal.aborted){
    info.textContent=(e.name==='QuotaExceededError'?'Storage full':e instanceof TypeError?'Mac disconnected':e.message)+' · Free Play available'
    entry.retry.hidden=false
    if(e instanceof TypeError){connectedMac=false;$('macHelp').hidden=false}
   }
  }finally{row.querySelector('progress').hidden=true;clearInterval(timer);rename.disabled=false;job=null;pump()}
 }
 function render(song){
  const row=document.createElement('div')
  row.className='songChoice tapeSong';row.style.setProperty('--vinyl','#ff955d')
  row.innerHTML='<button class="preview">▶</button><button class="songTitle"><b></b><small aria-live="polite"></small><progress hidden></progress></button><button class="runTape">Play</button>'
  row.querySelector('b').textContent=song.title
  const info=row.querySelector('small'),btn=row.firstChild
  btn.setAttribute('aria-label','Preview '+song.title)
  btn.onclick=()=>{
   const same=preview?.btn===btn;stop();audition.stop();if(same)return
   previewURL=URL.createObjectURL(song.wav);preview=new Audio(previewURL)
   preview.btn=btn;btn.textContent='■';preview.onended=stop
   preview.play().catch(()=>{if(preview?.btn===btn)stop()})
  }
  const box=tools(row,song.id,song.title,song)
  const tabKey='stage-tab-'+song.id
  const exportSong=action(box,'Save song',async()=>{
   exportSong.disabled=true
   try{
    const filename=song.title.replace(/[\\/:*?"<>|]/g,'-').slice(0,96)+'.flac'
    let dest
    if(window.showSaveFilePicker)try{
     dest=await window.showSaveFilePicker({id:'riffkit-songs',suggestedName:filename,
      types:[{description:'RiffKit song',accept:{'audio/flac':['.flac']}}]})
    }catch(e){if(e.name==='AbortError')return;if(e.name!=='SecurityError')throw e}
    const {saveFlac}=await import('./stage-flac.js?v=50')
    const output=await saveFlac(song.wav,songTag(song),p=>{exportSong.textContent=p+'%'})
    if(dest){
     const writer=await dest.createWritable()
     try{await writer.write(output);await writer.close()}
     catch(e){await writer.abort().catch(()=>{});throw e}
    }else{
     const a=document.createElement('a')
     a.download=filename;a.href=URL.createObjectURL(output)
     a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
    }
    info.textContent=(dest?'Saved':'Download started')+' · FLAC · '+(output.size/1e6).toFixed(1)+' MB'
    setTimeout(()=>{if(!entry.pending&&job?.id!==song.id)update()},4000)
   }catch(e){warn('Could not save song. '+e.message,'fileError')}
   finally{exportSong.disabled=false;exportSong.textContent='Save song'}
  })
  exportSong.title='Save the original stereo recording with its guide and settings in one FLAC file'
  action(box,'Start time',()=>{
   const input=prompt('Start at (seconds)',cueFor(song))
   if(input===null)return
   const n=Number(input)
   if(!Number.isFinite(n)||n<0||n>=song.duration)return alert('Choose a time within the recording.')
   localStorage.setItem('stage-cue-'+song.id,n)
   update()
  })
  const attach=action(box,'Attach rhythm guide',()=>{
   const file=document.createElement('input');file.type='file';file.accept='.json'
   file.onchange=async()=>{
    try{
     const f=file.files[0];if(!f)return
     if(f.size>100000)throw Error('Select a RiffKit rhythm JSON file.')
     const tab=JSON.parse(await f.text())
     checkTab(tab,song)
     localStorage.setItem(tabKey,JSON.stringify(tab))
     localStorage.removeItem('stage-guide-undo-'+song.id)
     cancelMatch();invalidate(song.id);localStorage.removeItem('rk-sync-'+song.id)
     update();box.hidden=true;box.previousElementSibling.setAttribute('aria-expanded','false')
    }catch(e){alert('Could not attach guide. '+e.message)}
   }
   file.click()
  })
  const detach=action(box,'Remove guide',()=>{cancelMatch();invalidate(song.id);localStorage.removeItem('rk-sync-'+song.id);localStorage.removeItem(tabKey);localStorage.removeItem('stage-guide-undo-'+song.id);update()})
  const undo=action(box,'Undo guide change',()=>{
   try{undoGuide(song.id);cancelMatch();invalidate(song.id);update()}
   catch(e){warn(e.message,'fileError')}
  })
  const exportGuitar=action(box,'Save guitar WAV',()=>{
   const pcm=song.stems?.guitar
   if(!pcm)return
   const header=new DataView(new ArrayBuffer(44))
   const word=(i,s)=>{for(let n=0;n<s.length;n++)header.setUint8(i+n,s.charCodeAt(n))}
   const int=(i,v)=>header.setUint32(i,v,true),short=(i,v)=>header.setUint16(i,v,true)
   word(0,'RIFF');int(4,pcm.size+36);word(8,'WAVEfmt ');int(16,16);short(20,1);short(22,2)
   int(24,44100);int(28,44100*4);short(32,4);short(34,16);word(36,'data');int(40,pcm.size)
   const a=document.createElement('a')
   a.download=song.title+' - guitar.wav';a.href=URL.createObjectURL(new Blob([header,pcm],{type:'audio/wav'}))
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
  })
  const advanced=document.createElement('div')
  advanced.className='guideTools'
  advanced.hidden=true
  const toggleGuide=action(box,'Guide tools ▾',()=>{
   advanced.hidden=!advanced.hidden
   toggleGuide.setAttribute('aria-expanded',String(!advanced.hidden))
   toggleGuide.textContent=advanced.hidden?'Guide tools ▾':'Guide tools ▴'
  })
  toggleGuide.setAttribute('aria-expanded','false')
  advanced.append(attach,detach,undo,exportGuitar)
  const retry=action(box,'Retry analysis',()=>{entry.queue();connectMac()})
  box.append(box.querySelector('.removeSong'),advanced)
  exportSong.classList.add('saveSong')
  function update(){
   info.textContent=[tapeClock(song.duration),song.tempo?Math.round(song.tempo)+' BPM':'',song.ready43?(song.drop?'Drop D?':'E standard?'):'',song.guide?.length?'Rhythm guide':'Free Play'].filter(Boolean).join(' · ')
   detach.hidden=!localStorage.getItem(tabKey)
   attach.textContent=detach.hidden?'Attach rhythm guide':'Replace guide'
   if(!detach.hidden){
    let tab
    try{tab=JSON.parse(localStorage.getItem(tabKey))}catch{}
    info.textContent=tapeClock(song.duration)+(isTimed(tab)?' · Timed tab attached':tab?.excerpt===true?' · Clip tab attached':' · E standard · Tab attached')
   }
   else if(song.stems)info.textContent=tapeClock(song.duration)+' · Auto estimate'
   if(cueFor(song))info.textContent+=' · Start '+tapeClock(cueFor(song))
   undo.hidden=!localStorage.getItem('stage-guide-undo-'+song.id)
   const linked=pendingLink?.found.includes(song)===true
   row.classList.toggle('current',linked)
   row.querySelector('.runTape').textContent=linked?'Use guide':'Play'
   exportGuitar.hidden=!song.stems?.guitar
   retry.hidden=!!song.ready43
  }
  const entry={row,song,info,update,retry,queue(){
   if(song.ready43||job?.id===song.id)return
   entry.pending=true;info.textContent='Waiting for Mac…'
  }}
  jobs.push(entry);update()
  row.querySelector('.songTitle').onclick=row.querySelector('.runTape').onclick=()=>{
   if(pendingLink?.found.includes(song))return openLinked(entry,pendingLink.chart).catch(e=>warn(e.message,'fileError'))
   return play(song,true)
  }
  if(!song.ready43&&!connectedMac)$('macHelp').hidden=false
  list.prepend(row)
 }
 async function refresh(){
  try{
   jobs.length=0;items=await tapes('getAll')
   list.querySelectorAll('.tapeSong').forEach(e=>e.remove())
   if(!localStorage.getItem('stage-cue-init45')&&items.length){
    const matches=items.filter(t=>Math.floor(t.duration)===340)
    if(matches.length===1)localStorage.setItem('stage-cue-'+matches[0].id,'30')
    localStorage.setItem('stage-cue-init45','1')
   }
   for(const song of items){
    if(!song.restorePortable)continue
    try{
     const saved=await readSongTag(song.wav,song.duration)
     if(saved){
      restoreSettings(song.id,saved)
      if(saved.soloGuitar)song.soloGuitar=song.ready43=true
     }
     delete song.restorePortable
     await tapes('put',null,song)
    }catch{warn('Audio saved. The included settings could not be restored.','fileError')}
   }
   items.sort((a,b)=>a.created-b.created).forEach(render)
   if(guideLink){const hash=guideLink;guideLink='';await applyLink(hash)}
   if(initialUrl.searchParams.get('mac')==='1')localStorage.setItem('rk-mac','1')
   if(jobs.some(e=>!e.song.ready43)&&localStorage.getItem('rk-mac'))connectMac()
  }catch{warn('Could not open local recordings.','fileError')}
 }
 list.addEventListener('click',e=>{if(!e.target.closest('.tapeSong'))stop()},true)
 dlg.addEventListener('close',()=>{
  cancelMatch();stop()
  if(pendingLink){pendingLink=null;for(const j of jobs)j.update()}
 })
 window.addEventListener('pageshow',e=>{if(e.persisted&&!job)refresh()})
 refresh()
}

setupTapes()
const picking=initialUrl.hash==='#songs'
const firstRange=ranges(part).find(r=>r.key===initialUrl.searchParams.get('section'))
levels();inputUI();choose(part,firstRange?.start??0,firstRange?.bars,picking);tick()
if(picking){
  // Avoid rendering an unused four-bar metal performance behind the menu.
  $('parts').addEventListener('close',()=>{if(!band.data)prepare()},{once:true})
  showSongs()
}



