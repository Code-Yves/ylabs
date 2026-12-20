import {gauge,pointGauge} from './meters.js?v=23'
export const tunings={
  'E standard':[40,45,50,55,59,64],'Drop D':[38,45,50,55,59,64],
  'E♭ standard':[39,44,49,54,58,63],'D standard':[38,43,48,53,57,62],
  'Drop C♯':[37,44,49,54,58,63],'Drop C':[36,43,48,53,57,62],
  'C standard':[36,41,46,51,55,60],'Drop B':[35,42,47,52,56,61],
  'B standard':[35,40,45,50,54,59],'Drop A':[33,40,45,50,54,59],
  '7-string B':[35,40,45,50,55,59,64],'7-string Drop A':[33,40,45,50,55,59,64],
  'Chromatic':[]
}
const note=(n,flat)=>(flat?['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B']:['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'])[n%12]+(Math.floor(n/12)-1)
export function reading(hz,strings=[],lock=null){
  const n=69+12*Math.log2(hz/440)
  const target=lock??(strings.length?strings.reduce((a,b)=>Math.abs(n-a)<=Math.abs(n-b)?a:b):Math.round(n))
  const cents=Math.round(100*(n-target))
  return {target,cents,advice:Math.abs(cents)<=3?'In tune':cents<0?'Flat · tune up':'Sharp · tune down'}
}

// Normalised autocorrelation with quadratic interpolation. Reject low
// confidence frames and prefer the shortest strong periodic peak.
export function detectPitch(samples,rate){
  const stride=Math.max(1,Math.round(rate/8000)),sr=rate/stride
  const n=Math.floor(samples.length/stride),x=new Float32Array(n)
  const low=Math.max(3,Math.floor(sr/1000)),high=Math.min(Math.floor(sr/42),Math.floor(n*.4))
  let dc=0,energy=0
  for(let i=0;i<n;i++){
    let v=0
    for(let j=0;j<stride;j++)v+=samples[i*stride+j]
    dc+=(x[i]=v/stride)
  }
  dc/=n
  for(let i=0;i<n;i++){x[i]-=dc;energy+=x[i]*x[i]}
  if(energy/n<.000002||low>=high)return null
  const score=new Float32Array(high+2)
  let max=0
  for(let lag=low-1;lag<=high+1;lag++){
    let norm=0,prod=0
    for(let i=0;i<n-lag;i++){
      const a=x[i],b=x[i+lag]
      norm+=a*a+b*b
      prod+=a*b
    }
    score[lag]=2*prod/(norm+1e-12)
    if(lag>low&&score[lag-1]>=score[lag]&&score[lag-1]>score[lag-2])max=Math.max(max,score[lag-1])
  }
  if(max<.72)return null
  for(let k=low;k<=high;k++){
    const a=score[k-1],b=score[k],c=score[k+1]
    if(b>=max*.94&&b>a&&b>=c)return sr/(k+.5*(a-c)/(a-2*b+c))
  }
  return null
}

// Only the lowest string changes between these two tunings. Require
// successive stable D2 or E2 readings, never a D or E in a higher octave.
const autoLabel='Auto · E / Drop D'
export class LowString {
  name='E standard'
  count=0
  hear(hz){
    const midi=69+12*Math.log2(hz/440)
    const match=Math.abs(midi-38)<.55?'Drop D':Math.abs(midi-40)<.55?'E standard':null
    this.count=match&&match===this.candidate?this.count+1:match?1:0
    this.candidate=match
    if(this.count===4&&match!==this.name){this.name=match;return true}
    return false
  }
}
const $=id=>document.getElementById(id)
const setText=(id,text)=>{if($(id).textContent!==text)$(id).textContent=text}
const shortName=name=>name.replace('7-string ','7-str ').replace(' standard',' std')
export const validTuning=name=>typeof name==='string'&&Object.hasOwn(tunings,name)

// A fretted E on a Drop D guitar must not erase an audible low D.
// Use stable pitches from the take, independent of the tuning practice menu.
export function lowTuning(raw,rate,peaks=[]){
  const size=Math.round(.087*rate)
  if(raw.length<size)return null
  const seen=new Set()
  const evidence=new Map()
  const places=peaks.slice(0,32).map(([t])=>t+.012)
  const n=Math.min(48,Math.ceil(raw.length/size))
  for(let i=0;i<n;i++)places.push(i*raw.length/n/rate)
  for(const t of places){
    const start=Math.max(0,Math.min(raw.length-size,Math.round(t*rate)))
    if(seen.has(Math.round(start/size)))continue
    seen.add(Math.round(start/size))
    const hz=detectPitch(raw.subarray(start,start+size),rate)
    if(!hz)continue
    const midi=69+12*Math.log2(hz/440)
    const pitch=Math.round(midi)
    if(pitch>=33&&Math.abs(midi-pitch)<.42)evidence.set(pitch,1+(evidence.get(pitch)||0))
  }
  const stable=n=>evidence.get(n)>=2
  const low=Math.min(...[...evidence.keys()].filter(stable))
  if(low===40)return 'E standard'
  if(low===38){
    // D standard has different upper strings. Only prefer it over Drop D
    // when several of those strings are audible and the others aren't.
    const support=name=>tunings[name].slice(1).filter(stable).length
    return support('D standard')>=3&&support('Drop D')===0?'D standard':'Drop D'
  }
  // Lower tunings can share a root. Do not infer one just from a fret
  // or a string next to it. Require a unique match on other strings too.
  const options=Object.keys(tunings).filter(name=>tunings[name][0]===low&&
    tunings[name].slice(1).filter(stable).length>=2)
  return options.length===1?options[0]:null
}
export class Tuner {
  constructor(){
    this.el=$('guitarTuner')
    this.pending=false
    gauge($('tuneGauge'))
    const menu=$('tuning')
    this.low=new LowString()
    this.selected=autoLabel
    try{
      const saved=localStorage.getItem('riffkit-tuning')
      if(validTuning(saved)&&(saved!=='E standard'||localStorage.getItem('riffkit-tuning-manual')))this.selected=saved
    }catch{}
    const names=Object.keys(tunings)
    names.splice(2,0,autoLabel)
    for(const title of names)menu.add(new Option(title,title))
    const locks=document.createElement('optgroup')
    locks.label='Lock a string'
    const choose=()=>{
      this.auto=this.selected===autoLabel
      this.strings=tunings[this.tuning]
      this.flat=this.tuning.includes('♭')
      this.lock=null
      locks.replaceChildren()
      if(this.strings.length&&!this.auto){
        for(const midi of this.strings)locks.append(new Option(note(midi,this.flat),'lock-'+midi))
        menu.append(locks)
      }else locks.remove()
      menu.value=this.selected
      this.display(this.last)
    }
    menu.onchange=()=>{
      this.low.hear(null)
      if(menu.value.startsWith('lock-')){
        this.lock=Number(menu.value.slice(5));this.display(this.last);return
      }
      this.selected=menu.value
      try{
        localStorage.setItem('riffkit-tuning',this.selected)
        localStorage.setItem('riffkit-tuning-manual','1')
      }catch{}
      choose()
    }
    choose()
  }
  get tuning(){return this.auto?this.low.name:this.selected}
  forRecording(raw,rate,peaks){
    return lowTuning(raw,rate,peaks)
  }
  get active(){return !!this.input}
  waiting(on){
    if(this.pending===on)return
    this.pending=on
    this.display(this.last)
  }
  display(hz){
    this.last=hz
    const r=hz?reading(hz,this.strings,this.lock):null,n=r?.target??this.lock
    const target=n==null?'':note(n,this.flat),inTune=!!r&&Math.abs(r.cents)<=3
    const name=this.auto?'Auto · '+(this.low.name==='Drop D'?'Drop D':'E'):this.selected
    const label=this.lock==null?shortName(name):target+' lock'
    setText('tuningName',label)
    const options=$('tuning')
    const title='Tuning · '+name+(this.lock==null?'':' · '+target)
    if(options.title!==title){options.title=title;options.setAttribute('aria-label',title)}
    const waiting=this.pending&&!this.active
    const cents=r?(r.cents>0?'+':'')+r.cents:''
    const prompt=waiting?'Connecting…':!this.active?'Tap to tune':target?'Pluck '+target:'Pluck a string'
    setText('tuneDisplay',r?target+'  '+(inTune?'In tune':cents+'¢'):prompt)
    $('tuneDisplay').title=hz?hz.toFixed(1)+' Hz':'A4 = 440 Hz'
    // Announce a note or a change in direction, never every jittering cent.
    setText('tuneStatus',r?target+' · '+r.advice:prompt)
    this.el.classList.toggle('inTune',inTune)
    const state=waiting?'Cancel connection':this.active?'Turn tuner off':'Turn tuner on'
    if(this.el.title!==state){
      this.el.setAttribute('aria-pressed',this.active||waiting)
      this.el.title=state
    }
    pointGauge($('tuneGauge'),r?r.cents/50:null)
  }
  disconnect(){
    this.pending=false
    this.low.hear(null)
    cancelAnimationFrame(this.frame)
    if(this.split){
      try{this.input.disconnect(this.split)}catch{}
      this.split.disconnect()
      this.input=this.split=null
    }
    this.display(null)
  }
  listen(capture,channel){
    if(!capture?.src||capture.closed)return
    this.disconnect()
    const ctx=capture.ctx,analyser=ctx.createAnalyser()
    analyser.fftSize=ctx.sampleRate>100000?16384:ctx.sampleRate>50000?8192:4096
    const samples=new Float32Array(analyser.fftSize)
    this.input=capture.src
    this.split=ctx.createChannelSplitter(2)
    this.input.connect(this.split)
    this.split.connect(analyser,channel)
    this.display(null)
    let lastTime=-1000,misses=0
    const scan=time=>{
      if(time-lastTime>=65){
        lastTime=time
        analyser.getFloatTimeDomainData(samples)
        const hz=detectPitch(samples,ctx.sampleRate)
        if(this.auto&&this.lock==null&&this.low.hear(hz))this.strings=tunings[this.low.name]
        if(hz){
          misses=0
          const near=this.last&&Math.abs(hz/this.last-1)<.018
          this.display(near?.6*this.last+.4*hz:hz)
        }else if(++misses===4)this.display(null)
      }
      this.frame=requestAnimationFrame(scan)
    }
    this.frame=requestAnimationFrame(scan)
  }
}
