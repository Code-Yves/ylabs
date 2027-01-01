import {layout,styles,styleFor,styleTitle,keys,strings,sectionNames} from './lead-writer.js?v=54'

const cache=new WeakMap()
const id=t=>JSON.stringify([t.rate,t.song.bpm,layout(t.song)])
export function soloResult(t){
  const result=cache.get(t.solo)
  return result&&result.id===id(t)?result:null
}
export function cacheSolo(t,{idea,line,audio,right}){
  const result={idea,line,audio,right,id:id(t)}
  cache.set(idea,result)
  return result
}
const abort=()=>new DOMException('Cancelled','AbortError')
function job(payload,signal,progress){
  return new Promise((resolve,reject)=>{
    let worker,done=false
    function finish(fn,data){
      if(done)return
      done=true;signal?.removeEventListener('abort',cancel)
      worker?.terminate();fn(data)
    }
    function cancel(){finish(reject,abort())}
    if(signal?.aborted)return cancel()
    signal?.addEventListener('abort',cancel,{once:true})
    function fallback(){
      worker?.terminate()
      import('./lead-engine.js?v=54').then(({produce})=>{
        if(!done)return produce(payload,progress)
      }).then(r=>finish(resolve,r),e=>finish(reject,e))
    }
    try{
      worker=new Worker(new URL('./lead-worker.js?v=54',import.meta.url),{type:'module'})
      worker.onmessage=({data})=>{
        if(data.error)finish(reject,Error(data.error))
        else if(data.result)finish(resolve,data.result)
        else progress?.(data.progress)
      }
      worker.onerror=e=>{e.preventDefault();fallback()}
      worker.postMessage(payload)
    }catch{fallback()}
  })
}
export function perform(t,{idea,options,info,signal,progress}={}){
  const rows=layout(t.song),bpm=t.song.bpm,rate=t.rate
  const frames=t.raw?.length??Math.round(rows.reduce((n,r)=>n+r.bars,0)*240/bpm*rate)
  const payload={rows,bpm,rate,frames,idea,options,info}
  if(!idea&&!info){
    payload.raw=t.raw
    payload.parts=t.analysis.layout.map(({peaks})=>({peaks}))
    payload.tuning=t.song.groups[0]?.tuning||t.tuning
  }
  return job(payload,signal,progress)
}
export async function resolveSolo(t,signal,progress){
  if(!t.solo)return null
  const hit=soloResult(t)
  if(hit)return hit
  // A worker structured-clones its input. Cache against the song's own
  // score identity so reopening an IndexedDB song also finds the result.
  const idea=t.solo
  const result=await perform(t,{idea,signal,progress})
  return cacheSolo(t,{...result,idea})
}
export const keyName=idea=>keys[idea.tonic]+(idea.bright?' major':' minor')
const $=id=>document.getElementById(id)
const field=(id,label,icon)=>'<label class="field">'+label+'<span class="select"><select id="gen'+id+'"></select>'+icon('ChevronDown')+'</span></label>'

export function generateDialog({t,sound,dialog,close,icon,playBand,restore,keep}){
  const rows=layout(t.song),names=sectionNames(rows),bpm=t.song.bpm
  const old=t.solo,prev=soloResult(t)
  let selected=styleFor(old),listen='mix'
  const colour={metal:'High gain',blues:'Warm breakup',acoustic:'Melodic'}
  const styleButtons=Object.entries(styles).map(([style,name])=>
    '<button type="button" data-voice="'+style+'" aria-pressed="'+(style===selected)+'"><b>'+name+'</b><small>'+colour[style]+'</small></button>').join('')
  let info,draft,kill,timer,frame,closed=false,begin,end,position=0,playing=false
  // The two most recent ideas are enough for a level-matched A/B.
  // Keep the audio in this dialog only. The saved score is never edited.
  let other=prev?.line.events.length?prev:null
  let seed=Math.floor(Math.random()*4294967296)
  const ready=sound.wake(false).then(()=>true,()=>false)
  dialog('Generate lead','<div id="composer">'+
    '<div id="styleChooser"><div class="styleHeader"><span>Lead style</span><small id="soloSkill">Medium</small></div>'+
    '<div id="genStyle" role="group" aria-label="Lead style">'+styleButtons+'</div></div>'+
    field('Part','Play over',icon)+
    '<div id="soloBox"><div id="soloTop"><strong id="soloStatus" role="status"></strong><span id="soloBars"></span></div>'+
    '<div id="noteStrip"><canvas id="soloPlot" height="162" width="1080"></canvas><i id="soloCursor" hidden></i>'+
    '<progress id="soloProgress" max="1" value="0"></progress></div>'+
    '<div class="audition"><button class="plain" id="hearSolo" aria-label="Play lead" disabled>'+icon('Play')+'</button>'+
    '<span id="soloTime"></span><button id="compareLead" class="plain" hidden title="Switch between the last two ideas">Previous</button></div>'+
    '<div id="listenMode" role="group" aria-label="Audition"><button data-mix="mix" aria-pressed="true">Mix</button><button data-mix="lead" aria-pressed="false">Lead only</button><button data-mix="band" aria-pressed="false">Band only</button></div></div>'+
    '<div class="leadFields">'+field('Key','Key',icon)+field('Tuning','Tuning',icon)+'</div>'+
    (t.lead?'<small>Your recorded take stays available in the song.</small>':'')+
    '<div class="leadActions"><button id="trySolo" class="outline">'+icon('RefreshCw')+' Regenerate</button>'+
    '<button class="primary" id="useSolo" disabled>'+icon('Check')+' Keep lead</button></div></div>',()=>{
      closed=true;clearTimeout(timer);kill?.abort();stop();restore()
    })
  function optionsFor(el,values,v){
    el.replaceChildren(...values.map(([a,b])=>new Option(b,a)))
    el.value=String(v)
    if(el.selectedIndex<0)el.selectedIndex=0
    el.onchange=()=>schedule()
  }
  const lightStyle=()=>{
    for(const b of $('genStyle').children)b.setAttribute('aria-pressed',b.dataset.voice===selected)
  }
  for(const b of $('genStyle').children)b.onclick=()=>{
    if(selected===b.dataset.voice&&draft?.idea.version===2)return
    selected=b.dataset.voice;lightStyle();schedule()
  }
  optionsFor($('genPart'),[[-1,'Whole song'],...rows.map((r,i)=>[i,names[i]+' · '+(t.song.groups[r.riff].name||'Riff '+(r.riff+1))+' · '+r.bars+(r.bars===1?' bar':' bars')])],prev?.line.scope??-1)
  optionsFor($('genKey'),[[-1,'Auto'],...keys.map((x,i)=>[i,x+' minor']),...keys.map((x,i)=>[i+12,x+' major'])],old&&old.key>=0?old.tonic+(old.bright?12:0):-1)
  optionsFor($('genTuning'),[['','Auto'],...strings.map(x=>[x,x])],old&&!old.autoTuning?old.name:'')
  function stop(){
    cancelAnimationFrame(frame)
    if(playing)sound.pause()
    playing=false
    $('hearSolo').innerHTML=icon('Play')
    $('hearSolo').setAttribute('aria-label','Play lead')
  }
  function renderTime(){
    if(playing){
      const elapsed=Math.max(0,sound.ctx.currentTime-sound.start-begin)
      position=elapsed%(end-begin)
      frame=requestAnimationFrame(renderTime)
    }
    $('soloCursor').style.left=(position/(end-begin)*100)+'%'
    const bar=Math.floor(position*bpm/240)+1
    const label='Bar '+bar+' of '+Math.max(1,Math.round((end-begin)*bpm/240))+' · '+bpm+' BPM'
    if($('soloTime').textContent!==label)$('soloTime').textContent=label
  }
  function play(){
    if(!draft)return
    stop()
    playBand(draft,begin+position,listen)
    for(const {source} of sound.nodes){source.loopStart=begin;source.loopEnd=end}
    playing=true
    $('hearSolo').innerHTML=icon('Pause')
    $('hearSolo').setAttribute('aria-label','Pause lead')
    renderTime()
  }
  function plot(){
    const {line}=draft,c=$('soloPlot'),ctx=c.getContext('2d'),beat=60/bpm
    const w=c.width,h=c.height
    const steps=line.events.map(e=>line.tuning[e.notes[0].s]+e.notes[0].f)
    const lo=Math.min(...steps),hi=Math.max(lo+6,...steps.map((p,i)=>p+(line.events[i].bend||0)))
    const x=sec=>(sec-begin)*w/(end-begin)
    ctx.clearRect(0,0,w,h)
    for(let i=0;i<end-begin-.001;i+=beat*4){
      ctx.fillStyle='#ffffff25';ctx.fillRect(x(begin+i),0,2,h)
    }
    line.events.forEach((e,i)=>{
      const size=Math.max(3,e.len*beat*w/(end-begin)-2)
      const px=x(e.at*beat),y=n=>h-17-(h-31)*(n-lo)/(hi-lo)
      const bend=Math.max(1,Math.min(size*.55,.19*w/(end-begin)))
      ctx.strokeStyle=e.bend?'#ffbd75':e.legato?'#ffa777':'#ff7946'
      ctx.lineWidth=5+3*e.velocity;ctx.lineCap='round';ctx.lineJoin='round'
      ctx.beginPath()
      const points=e.bend||e.vibrato?Math.ceil(size/2):1
      for(let k=0;k<=points;k++){
        const dx=size*k/points,t=Math.min(1,dx/bend)
        const pitch=steps[i]+(e.bend||0)*(t*t*(3-2*t))+(e.vibrato&&dx>size*.52?.16*Math.sin(dx*.48):0)
        if(!k)ctx.moveTo(px,y(pitch));else ctx.lineTo(px+dx,y(pitch))
      }
      ctx.stroke()
    })
  }
  function schedule(again=false){
    if(draft)other=draft
    stop();clearTimeout(timer);kill?.abort();draft=null
    $('compareLead').hidden=!other
    $('compareLead').disabled=false
    $('compareLead').textContent='Previous'
    if(again)seed=(seed+0x9e3779b9)>>>0
    const controller=kill=new AbortController(),signal=controller.signal
    const p=$('soloProgress'),k=+$('genKey').value
    const options={seed,level:1,style:selected,scope:+$('genPart').value,
      key:k%12,major:k>=12,tuning:$('genTuning').value}
    if(old?.version===2&&old.style===options.style)options.fx=old.fx
    const row=rows[options.scope]
    begin=row?row.start*240/bpm:0
    end=row?(row.start+row.bars)*240/bpm:t.raw.length/t.rate
    position=0;renderTime()
    $('soloSkill').textContent='Medium'
    $('soloStatus').textContent=info?'Writing lead…':'Listening to your riffs…'
    $('soloBars').textContent=''
    $('soloCursor').hidden=$('useSolo').disabled=$('hearSolo').disabled=$('listenMode').inert=true
    $('soloPlot').style.opacity=0
    p.hidden=false;p.value=.04
    timer=setTimeout(async()=>{
      try{
        const result=await perform(t,{info,options,signal,progress:x=>{if(!signal.aborted)p.value=x}})
        const awake=await ready
        if(signal.aborted||closed)return
        info=result.info
        $('genKey').options[0].text='Auto · '+keyName(info)
        $('genTuning').options[0].text='Auto · '+info.tuning
        showIdea(result)
        if(awake&&sound.ctx.state==='running')play()
      }catch(e){
        if(signal.aborted||closed)return
        p.hidden=true;$('soloStatus').textContent=e.message||'Try another idea.'
      }
    },70)
  }
  function showIdea(result){
    draft=result
    const idea=result.idea
    selected=styleFor(idea)
    lightStyle()
    $('soloSkill').textContent=idea.version===1?'Saved · '+styleTitle(idea):'Medium'
    $('genPart').value=String(draft.line.scope)
    $('genKey').value=idea.key>=0?String(idea.tonic+(idea.bright?12:0)):'-1'
    $('genTuning').value=idea.autoTuning?'':idea.name
    $('soloStatus').textContent=keyName(idea)+' · '+idea.name
    $('soloBars').textContent=draft.line.events.length+' notes'
    plot();$('soloPlot').style.opacity=1
    $('soloProgress').hidden=true
    $('soloCursor').hidden=$('useSolo').disabled=$('hearSolo').disabled=$('listenMode').inert=false
    $('compareLead').hidden=!other
    renderTime()
  }
  $('compareLead').onclick=()=>{
    if(!other)return
    clearTimeout(timer);kill?.abort()
    const current=draft,previous=other,wasPlaying=playing
    other=current
    const row=rows[previous.line.scope]
    const from=row?row.start*240/bpm:0,to=row?(row.start+row.bars)*240/bpm:t.raw.length/t.rate
    const same=from===begin&&to===end
    if(!same){stop();position=0}
    else cancelAnimationFrame(frame)
    begin=from;end=to
    showIdea(previous)
    const b=$('compareLead')
    b.textContent=b.textContent==='Previous'?'Latest':'Previous'
    if(!wasPlaying)return
    if(!same)play()
    else playBand(draft,begin+position,listen,{begin,end})
  }
  for(const button of $('listenMode').children)button.onclick=()=>{
    if(!draft||listen===button.dataset.mix)return
    listen=button.dataset.mix
    for(const b of $('listenMode').children)b.setAttribute('aria-pressed',b.dataset.mix===listen)
    if(playing)playBand(draft,begin+position,listen,{begin,end})
  }
  $('hearSolo').onclick=async()=>{
    if(playing)return stop()
    await sound.wake(false)
    if(!closed)play()
  }
  $('noteStrip').onclick=e=>{
    if(!draft)return
    const rect=e.currentTarget.getBoundingClientRect()
    position=Math.min(.999,Math.max(0,(e.clientX-rect.left)/rect.width))*(end-begin)
    if(playing)play();else renderTime()
  }
  $('composer').onkeydown=e=>{
    if(e.code==='Space'&&!e.repeat&&!['SELECT','BUTTON'].includes(e.target.tagName)){
      e.preventDefault();$('hearSolo').click()
    }
  }
  $('trySolo').onclick=()=>schedule(true)
  $('useSolo').onclick=()=>{
    if(!draft)return
    close();keep(draft,begin)
  }
  schedule()
}
