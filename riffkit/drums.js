import {Filter} from './filters.js'
import {drumRoom,ShellEQ} from './drum-room.js?v=25'
import {clamp} from './pulse.js?v=22'
export const styles=['Heavy metal','Thrash','Groove','Metalcore','Doom','Death metal']
// k is a family of kick motifs, in sixteenths. Double is the extra foot
// density. Only Drum sound sets the kit voicing, across every style.
export const profiles={
  'Heavy metal':{k:[[0,6,8],[0,8,10],[0,3,8,14],[0,6,10]],feel:.003,intensity:72,double:30},
  Thrash:{k:[[0,4,8,12],[0,4,7,8,12],[0,4,8,12,13],[0,4,8,11,12]],feel:-.002,intensity:86,double:65},
  Groove:{k:[[0,3,6,10],[0,7,9,14],[0,2,7,10],[0,6,9,15]],feel:.012,intensity:68,double:25},
  Metalcore:{k:[[0,3,6,10],[0,6,7,12],[0,3,4,10],[0,6,12,14]],feel:.006,intensity:79,double:55},
  Doom:{k:[[0,10],[0,8],[0,6,12],[0,8]],feel:.02,intensity:61,double:0},
  'Death metal':{k:[[0,2,6,8,10,14],[0,1,6,7,8,10,14,15],[0,3,6,8,9,10,15],[0,1,2,7,8,10,14]],feel:-.001,intensity:92,double:85}
}
// Beat 1 retains the original guitar-following arrangement, including
// the seed of older saved recordings. Beats 2–5 use written, alternating
// kick phrases, snare placements and cymbal pulses in sixteenth-note units.
export const beatCount=5
// A cowbell part replaces the right hand on the fifth groove. The bell
// accents and foot patterns stay distinct even at the same tempo.
const bellParts=[
  [[[0,3,6,8,10],[0,3,7,10,14]],[4,12],[0,2,4,6,8,10,12,14]],
  [[[0,4,7,8,12,15],[0,3,4,8,11,12]],[2,6,10,14],[0,4,8,10,12,14]],
  [[[0,3,7,10,13],[0,3,6,9,14]],[4,12],[0,3,6,8,10,12,15]],
  [[[0,1,6,10,11],[0,3,6,10,14,15]],[8],[0,4,6,8,12,14]],
  [[[0,6,12],[0,3,8,11]],[8],[0,4,8,12]],
  [[[0,1,4,7,8,9,12,15],[0,1,4,5,8,11,14,15]],[2,6,10,14],[0,2,4,6,8,10,12,15]]
].map(([k,snare,accents])=>({k,snare,accents,hand:'cowbell'}))

const patterns={
  'Heavy metal':[
    {k:[[0,2,3,6,8,10,11],[0,2,3,8,10,11,14]],snare:[4,12],hand:'ride',pulse:2},
    {k:[[0,3,6,12,14],[0,3,5,10,12]],snare:[8],hand:'h',pulse:4},
    {k:[[0,1,3,6,8,9,11,14],[0,1,3,6,8,10,11,15]],snare:[4,12],hand:'open',pulse:2,offbeat:true}],
  Thrash:[
    {k:[[0,3,6,8,11,14],[0,3,6,7,8,11,14]],snare:[4,12],hand:'ride',pulse:2},
    {k:[[0,4,5,8,12,13],[0,1,4,8,9,12]],snare:[2,6,10,14],hand:'open',pulse:4},
    {k:[[0,1,4,7,8,9,12,15],[0,3,4,5,8,11,12,13]],snare:[2,6,10,14],hand:'ride',pulse:2}],
  Groove:[
    {k:[[0,3,5,7,10,14],[0,3,5,10,13,15]],snare:[8],hand:'ride',pulse:2},
    {k:[[0,2,6,9,11,14],[0,6,9,11,15]],snare:[4,11],hand:'h',pulse:2,offbeat:true},
    {k:[[0,1,5,7,10,12],[0,3,5,7,10,11,14]],snare:[4,12],hand:'h',pulse:2,offbeat:true}],
  Metalcore:[
    {k:[[0,2,3,6,7,8,10],[0,1,2,6,8,10,14,15]],snare:[4,12],hand:'h',pulse:2},
    {k:[[0,1,6,7,12,13],[0,1,4,10,11,14]],snare:[8],hand:'crash',pulse:4},
    {k:[[0,3,6,9,12,14],[0,3,6,10,11,14,15]],snare:[8],hand:'open',pulse:2,accents:[0,3,6,10,12,14]}],
  Doom:[
    {k:[[0,6,10],[0,2,8,14]],snare:[4,12],hand:'ride',pulse:4},
    {k:[[0,3,6,12],[0,5,10,13]],snare:[8],hand:'h',pulse:2,offbeat:true},
    {k:[[0,8,11],[0,7,12,14]],snare:[8],hand:'crash',pulse:4,accents:[0,6,12]}],
  'Death metal':[
    {k:[[0,1,2,3,6,7,8,9,10,11,14,15],[0,1,2,6,7,8,9,10,12,14,15]],snare:[4,12],hand:'ride',pulse:2},
    {k:[[0,2,4,6,8,10,12,14],[0,2,4,6,8,10,12,14,15]],snare:[1,3,5,7,9,11,13,15],hand:'h',pulse:2},
    {k:[[0,1,2,4,5,6,8,9,10,12,13,14],[0,1,2,4,6,7,8,9,10,12,14,15]],snare:[2,6,10,14],hand:'ride',pulse:2,offbeat:true}]
}
export function selectBeat(settings,style){
  if(style===settings.style)settings.beat=((settings.beat||0)+1)%beatCount
  else Object.assign(settings,{style,beat:0,variation:0,intensity:profiles[style].intensity,double:profiles[style].double})
}
export function preview(bpm=108) {
  const beat=60/bpm
  return {bpm,len:beat*16,peaks:[],beats:Array.from({length:18},(_,i)=>beat*i),swing:.5,loudness:[],lead:0,levelHz:1}
}
export function arrange(a,c) {
  const style=c.style,profile=profiles[style],energy=c.intensity/100,feet=clamp((c.double||0)/100,0,1)
  const pattern=c.beat===4?bellParts[styles.indexOf(style)]:patterns[style]?.[(c.beat||0)-1]
  const {peaks,len}=a, period=60/(c.bpm||a.bpm)
  let startBeat=a.gridStart??peaks[0]?.[0]??0
  if(Number.isFinite(a.gridStart)&&!a.barCount){
    const bar=4*period
    // Trimming a long rest can leave the first downbeat outside the clip.
    // Start with the bar containing the first pick and clip pre-roll hits.
    startBeat+=Math.floor(((peaks[0]?.[0]??0)+Math.min(.065,period*.25)-startBeat)/bar)*bar
  }
  const beats=c.bpm?Array.from({length:Math.ceil((len-startBeat)/period)+5},(_,i)=>startBeat+i*period):a.beats
  // Practice tempo should change the clock, not re-roll the phrase.
  const phraseBpm=c.practice?140:a.bpm
  let seed=151753+(c.variation||0)*777+Math.round(phraseBpm*19)+peaks.length*103
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const classic=style==='Heavy metal',groove=style==='Groove',doom=style==='Doom',thrash=style==='Thrash',core=style==='Metalcore',death=style==='Death metal'
  const swing=(groove||doom||classic)&&a.swing>.55?a.swing:.5
  const ev=[],alt={s:0,k:0,g:0,h:0}
  const offset=(c.offset||0)/1000,straight=c.bpm!=null
  function hit(name,when,level,tune=1,loose=.004){
    const time=when+offset+(when<.02?0:(rand()-.5)*2*loose)
    if(time<-.035||time>=len-.034)return
    const jitter=name==='k'?.0045:name==='s'?.007:.013
    if(name in alt)name+=alt[name]++%4
    ev.push({name,time:Math.max(0,time),level:level*(.95+.085*rand()),pitch:tune*(1+jitter*(2*rand()-1))})
  }
  const extras=[]
  let lastKick=-1
  for(let bar=0;4*bar<beats.length-1&&beats[4*bar]<len-.035;bar++){
    const start=beats[bar*4],end=beats[bar*4+4]??start+4*period
    const shape=(bar%2+(bar%4===3?1:0)+(c.variation||0))%4
    const base=pattern?pattern.k[bar%2]:profile.k[shape]
    const fill=energy>.26&&(bar%4===3||energy>.79&&bar%2===1&&!doom)&&end<=len+.12
    const crash=energy>.28&&(bar%4===0||bar%2===0&&(thrash||core||death||doom))
    const half=pattern?pattern.snare.length===1:doom||core&&(bar%8<4||energy<.61)
    const blast=pattern?pattern.snare.length>4:death&&energy>.72&&bar%4<2
    const dense=peaks.filter(([t])=>t>start-.055&&t<end-.055).length>=5
    const run=(shape*4+8)%16
    for(let step=0;step<16;step++){
      const i=4*bar+(step>>2)
      if(i>=beats.length-1)break
      const b=beats[i],beat=beats[i+1]-b
      const t=b+[0,swing*.5,swing,swing+(1-swing)*.5][step%4]*beat
      if(t>=len-.033)break
      if(t<-.04-Math.max(offset,0))continue
      const window=Math.min(.082,beat*.135)
      let accent=0,delta=0
      for(const [time,strength] of peaks){
        if(time<t-window)continue
        if(time>t+window)break
        const score=strength*(1-.42*Math.abs(time-t)/window)
        if(score>accent){accent=score;delta=time-t}
      }
      const target=t+(straight?0:delta*.74)
      const lv=a.loudness.slice(Math.max(0,Math.floor((t+a.lead)*a.levelHz)),Math.ceil((t+a.lead+.19)*a.levelHz))
      const presence=lv.length?Math.max(...lv):1
      const strength=.73+.27*Math.sqrt(presence)
      const odd=step%2!==0,fillStep=fill&&step>=(energy>.76?11:13)
      const back=pattern?pattern.snare.includes(step):half?step===8:blast?(!c.practice&&period>.47?step%2===0:step%4===2):thrash?step%4===2:step===4||step===12
      // The stronger strums replace the stock pattern in breakdowns. Keep
      // the primary downbeat and let gaps breathe when the player stops.
      const anchor=step===0||(!pattern&&((!half&&!groove&&step===8)||thrash&&step%4===0))
      const follow=accent>(core||groove?.46:doom?.82:.64)&&(!back||core||death)&&(!odd||energy>.4)
      const lock=!pattern&&(core||groove)&&dense
      const planted=anchor||(!lock&&base.includes(step)&&(!odd||energy>.4))
      // Add pedal strokes to a fixed performance. Rank gaps in each
      // phrase so the knob cannot reshuffle the snare or remove a kick.
      const kick=(planted||follow)&&(!peaks.length||presence>.038||anchor)
      if(kick&&!fillStep&&target-lastKick>Math.min(.056,beat*.22)){
        const vol=anchor?1:follow?.81+accent*.15:odd?.77:.86
        hit('k',target,strength*vol,1,.0021)
        lastKick=target
      }else if(!peaks.length||presence>.038||anchor){
        const distance=(step+16-run)%16
        const rank=(fillStep?22:0)+distance+((bar*7+step*3)%11)*.08-(accent>.5?2:0)
        extras.push({rank,bar,time:target,level:strength*(odd?.74:.84)})
      }
      if(back&&(!fillStep||step===12)){
        const snare=groove&&energy<.52||blast&&step%4!==0?'g':'s'
        hit(snare,t+profile.feel,strength*(blast?.86:1.06),1,death?.002:.004)
      }
      if(fillStep){
        if(step===12)continue
        if(step===14||energy>.49||step===15&&energy>.47){
          const fillType=(bar+(c.variation||0))%3
          const drum=([['g','s','high','mid','low'],['s','s','s','high','low'],['high','s','mid','low','low']])[fillType][step-11]
          hit(drum,t,strength*(.59+.062*(step-11)),1)
        }
        continue
      }
      if(!kick&&odd&&[3,7,9,11,15].includes(step)&&energy>.32&&rand()<(groove?.8:half?.36:.24)*energy){
        hit('g',t+.008,(.17+.17*rand())*strength,1,.009)
      }
      if(step===0&&crash){
        hit('crash',t,.74*strength,1);continue
      }
      if(pattern){
        if(pattern.accents?pattern.accents.includes(step):step%pattern.pulse===0){
          const accent=pattern.offbeat?step%4===2:step%4===0
          const level=(pattern.hand==='crash'?.48:pattern.hand==='open'?.65:.87)*(accent?1:.69)
          hit(pattern.hand,t+.002,level*strength,1,.004)
        }
        continue
      }
      if(odd&&!(groove&&energy>.65&&step%4===3)||step%4===2&&(energy<.27||doom||core&&half||thrash&&energy>.67))continue
      let cymbal=doom||classic&&bar%8>=4||death||core&&half?'ride':'h'
      if(!doom&&energy>.37&&(step===14&&bar%2===1||step===6&&energy>.52&&rand()<.36||thrash&&step%4===0))cymbal='open'
      if((core||doom)&&step===8&&energy>.57)cymbal='crash'
      const emphasis=cymbal==='crash'?.62:step%4===0?.95:odd?.42:.69
      hit(cymbal,t+.002,emphasis*strength,1,.005)
    }
  }
  if(feet){
    // Count added strokes per four bars, including a final short phrase.
    for(let i=0;i<extras.length;){
      let n=i+1
      while(n<extras.length&&(extras[n].bar>>2)===(extras[i].bar>>2))n++
      const picks=extras.slice(i,n).sort((a,b)=>a.rank-b.rank)
      for(const p of picks.slice(0,Math.round(feet*picks.length)))hit('k',p.time,p.level,1,.0021)
      i=n
    }
  }
  return ev.sort((x,y)=>x.time-y.time)
}
let kit
export async function loadKit(){
  // The two files split the original stereo bank at a sample boundary.
  // Keep the original offsets intact regardless of download order.
  if(!kit)kit=Promise.all(['studio.json','studio-a.pcm','studio-b.pcm'].map(async name=>{
    const res=await fetch('./kit/'+name+'?v=5')
    if(!res.ok)throw Error('Could not load drum sounds. Check your connection and try again.')
    return name.endsWith('json')?res.json():new Int16Array(await res.arrayBuffer())
  })).then(([layout,first,second])=>{
    if(first.byteLength!==6312144 || second.byteLength!==6816372)
      throw Error('Drum sounds did not finish loading. Try again.')
    const data=new Int16Array(first.length+second.length)
    data.set(first)
    data.set(second,first.length)
    if(!Object.values(layout).every(([offset,count,gain])=>gain>0&&2*(offset+count)<=data.length))
      throw Error('Drum sounds did not finish loading. Try again.')
    return [layout,data]
  }).catch(e=>{kit=null;throw e})
  return kit
}
// Choose an actual recorded strength, foot, hand and cymbal. The sequence
// is deterministic so audition, arrangement and export always agree.
const kits={
  thrash:{prefix:'t',tom:1.12,top:1.05,room:.86},
  doom:{prefix:'d',tom:.82,top:.91,room:1.21},
  industrial:{prefix:'i',tom:.925,top:.98,room:.947}
}
function voice(ev,seq,arena,extra){
  let {name,pitch,level}=ev
  if(/^k[0-3]$/.test(name)){
    const i=seq.foot++,fast=ev.time-seq.kick<.128
    const layer=(level<.84||fast&&i%5===3)?2:0
    name=(arena?'ak':'k')+((i%2)+layer)
    pitch*=arena?.97:1.026
    if(fast)level*=.967
    seq.kick=ev.time
  }else if(/^s[0-3]$/.test(name)){
    const i=seq.snare++
    if(level<.56)name='g'+(seq.ghost++%4)
    else{
      const layer=(level<.89||i%7===5)?2:0
      name=(arena?'as':'s')+((i%2)+layer)
    }
    pitch*=arena?.98:1.012
  }else if(/^g[0-3]$/.test(name)){
    // A blast beat has full stick contact. Reserve soft layers for ghost notes.
    if(level>.61){name=(arena?'as':'s')+(2+seq.snare++%2);pitch*=arena?.98:1.012}
    else name='g'+(seq.ghost++%4)
  }else if(name==='crash'){
    const cycle=arena?['big','right','crash','right']:['crash','right','big','china']
    name=cycle[seq.crash++%4]
  }else if(name==='ride'){
    const i=seq.ride++
    name=i%8===5?'bell':level<.8&&i%3!==1?'ride2':i%4<2?'ride':'ride3'
  }else if(name==='open'){
    name=['open','loose','loose2','open2','loose','loose2'][seq.open++%6]
  }else if(['high','mid','low'].includes(name)){
    if(seq[name]++%2)name+='2'
  }else if(/^h[0-3]$/.test(name)){
    const weak=level<.79
    const index=weak?seq.tip++:seq.hat++
    if(!weak&&level>.88&&index%4===1)name=index%8===1?'loose':'loose2'
    else name='h'+((weak?2:0)+index%2)
  }
  if(extra){
    if(/^[ks][0-3]$/.test(name))name=extra.prefix+name
    else if(/^(high|mid|low)/.test(name))pitch*=extra.tom
    else if(!/^(g|rim)/.test(name))pitch*=extra.top
  }
  return {name,pitch,level}
}

// A linked parallel compressor adds some of the decay back under the
// dry hits, while the original room mics preserve placement.
function bus(L,R,rate,arena,extra,studio){
  // High-pass only the detector. A run of low kicks should not make
  // the cymbals and stereo room audibly pump.
  let env=0,low=0
  const blend=clamp(Number(studio)||0,0,1)
  const centre=blend?new Filter(rate,'peak',328,.87,-1.55*blend):null
  const snap=blend?new Filter(rate,'peak',3470,1.05,1.21*blend):null
  const sideBass=blend?new Filter(rate,'hp',145,.71):null
  const sense=1-Math.exp(-2*Math.PI*98/rate)
  const peakGuard=x=>Math.abs(x)<.72?x:Math.sign(x)*(.72+.21*Math.tanh((Math.abs(x)-.72)/.21))
  const attack=1-Math.exp(-1/(rate*(.0046+.0021*blend))),release=1-Math.exp(-1/(rate*(arena?.118:.077)))
  const width=extra?.room??(arena?1.13:1.02)
  // Only turn the brass down when repeated strikes build up. One slow
  // detector covers both channels, keeping the cymbal image stable.
  const airL=new Filter(rate,'band',6860,1.13),airR=new Filter(rate,'band',6860,1.13)
  const rise=1-Math.exp(-1/(rate*.013)),fall=1-Math.exp(-1/(rate*.096))
  let glare=0
  for(let i=0;i<L.length;i++){
    const l=L[i],r=R[i]
    low+=sense*(.5*(l+r)-low)
    const peak=Math.max(Math.abs(l-.73*low),Math.abs(r-.73*low))
    env+=(peak-env)*(peak>env?attack:release)
    const gain=((arena?.76:.78)+(arena?.54:.49)/(1+3.35*env))*(.988+.027*Number(studio))
    let side=(l-r)*.5*width,mid=(l+r)*.5
    if(blend){
      // Centre the impact of kick/snare and keep the room on the sides.
      mid=snap.tick(centre.tick(mid))
      side+=blend*(sideBass.tick(side)-side)
    }
    const a=mid+side,b=mid-side,hi=airL.tick(a),hj=airR.tick(b)
    const heat=.5*(hi*hi+hj*hj)
    glare+=(heat-glare)*(heat>glare?rise:fall)
    const excess=Math.max(0,glare-.00145)
    const soften=(.29+.065*blend)*excess/(excess+.002)
    const outL=gain*(a-soften*hi),outR=gain*(b-soften*hj)
    const crest=Math.max(Math.abs(outL),Math.abs(outR))
    const linked=crest>.72?peakGuard(crest)/crest:1
    L[i]=linked*outL
    R[i]=linked*outR
  }
}
function interpolate(data,q,u){
  const a=data[q-2],b=data[q],c=data[q+2],d=data[q+4]
  return b+.5*u*(c-a+u*(2*a-5*b+4*c-d+u*(3*(b-c)+d-a)))
}
// The last hit of a loop can be cut short by the first hit on the next
// pass. Use the same choke/release times as elsewhere in the phrase.
function nextGap(events,i,match,period){
  for(let n=i+1;n<events.length;n++)if(match.test(events[n].name))return events[n].time-events[i].time
  if(period)for(let n=0;n<=i;n++)if(match.test(events[n].name))return period+events[n].time-events[i].time
  return Infinity
}
// A struck cowbell has two strong mouth resonances, quieter beating
// side walls, and a much shorter woody contact at the stick. Precompute
// alternating strikes. The shell pitch stays the same across drum kits.
let bells
function bellStrike(rate,variant){
  const wave=new Float32Array(Math.ceil(rate*.53))
  const mouth=[1,.91,1.03,.96][variant],hit=[.92,1.12,1.04,.86][variant]
  const shift=[1,1.002,.999,.997][variant]
  const modes=[
    [538,.52*mouth,.098],[545,.11,.066],[799,.45,.084],[811,.15*hit,.063],
    [1061,.115,.047],[1436,.105*mouth,.051],[1748,.16,.035],[2131,.116*hit,.027],
    [2766,.105,.019],[3328,.094*hit,.014],[4180,.071,.011],[5733,.05,.009]
  ]
  const tau=2*Math.PI
  // The steel relaxes after the initial flex. Higher modes lose energy first.
  for(const [hz,amp,decay] of modes){
    if(hz>rate*.45)continue
    const step=tau*hz*shift/rate,loss=Math.exp(-1/(decay*rate))
    let phase=.11*variant*hz/1000,level=amp,bend=.023*hit
    const relax=Math.exp(-1/(rate*.004))
    for(let i=0;i<wave.length&&level>1e-5;i++){
      wave[i]+=level*Math.sin(phase)
      phase+=step*(1+bend);bend*=relax;level*=loss
    }
  }
  let seed=3217+variant*473,low=0,high=0,body=0
  for(let i=0;i<wave.length;i++){
    const t=i/rate
    const noise=(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2147483648-1
    high+=(1-Math.exp(-tau*7200/rate))*(noise-high)
    low+=(1-Math.exp(-tau*1600/rate))*(high-low)
    const stick=hit*((high-low)*.55*Math.exp(-t*303)+.22*Math.sin(tau*1080*t)*Math.exp(-t*430))
    const hitBody=(wave[i]+stick)*Math.min(1,t*4500)
    body+=.18*(hitBody-body)
    wave[i]=(.82*hitBody+.18*body)/(1+.29*Math.abs(hitBody))*Math.min(1,(wave.length-i)/(.027*rate))
  }
  return wave
}
function strikeBell(L,R,room,start,rate,event,wrap,index){
  if(bells?.rate!==rate)bells={rate,rows:[]}
  const n=index%4,wave=bells.rows[n]??=bellStrike(rate,n)
  const level=event.level*.264
  for(let j=0,k=start;j<wave.length;j++,k++){
    if(k>=L.length){if(wrap<0)break;k=wrap}
    const v=wave[j]*level
    L[k]+=v*.88;R[k]+=v
    if(room)room[k]+=v*.48
  }
}
export function render(events,length,sampleRate,[layout,data],tone='metal',studioMix=false,loop=false,controls={}){
  const seq={hat:0,tip:0,ride:0,crash:0,high:0,mid:0,low:0,foot:0,snare:0,ghost:0,kick:-1,open:0}
  const arena=tone==='arena',extra=kits[tone]
  const frames=Math.round(length*sampleRate)
  const music=tone!=='guide',period=loop?length:0
  const pre=loop?Math.min(frames,Math.round(.75*sampleRate)):0
  const L=new Float32Array(pre+frames),R=L.slice()
  const room=music||controls.drumReverb>0?new Float32Array(L.length):null
  // 50 is neutral. A short transient envelope changes attack relative to
  // sustain on the shells, preserving all the cymbal and hit timings.
  const punch=clamp(((controls.drumPunch??50)-50)/50,-1,1)
  let lastCymbal=-Infinity,bellIndex=0
  for(let i=0;i<events.length;i++){
    const ev=events[i],start=Math.round(ev.time*sampleRate)
    if(start>=frames)break
    if(ev.name==='cowbell'){
      strikeBell(L,R,room,start+pre,sampleRate,ev,loop?pre:-1,bellIndex++)
      continue
    }
    const {name,pitch,level}=voice(ev,seq,arena,extra)
    const [base,n,trim]=layout[name],speed=pitch*44100/sampleRate
    let limit=Math.min(loop?Infinity:frames-start,Math.floor((n-2)/speed)),choke=limit
    const hat=/^(open|loose|h[0-3])/.test(name)
    if(/^(open|loose)/.test(name)||music&&hat){
      const next=nextGap(events,i,music?/^(h[0-3]|open)$/:/^h[0-3]$/,period)
      if(Number.isFinite(next)){
        choke=Math.round(next*sampleRate)
        limit=Math.min(limit,choke+Math.floor((music?.052:.034)*sampleRate))
      }
    }
    const kick=/^[adti]?k/.test(name)
    const amp=level*trim/32768
    // Shape real shell samples separately from overheads. A short parallel
    // attack, a firmer kick tail and a more open snare leave the room intact.
    const snare=/^[adti]?s[0-3]$/.test(name),tom=/^(high|mid|low)/.test(name)
    const pitched=kick||snare||tom,shell=music&&pitched
    const mic=shell?new ShellEQ(sampleRate,kick,tom,tone,level<.83):null
    const send=room&&(snare||tom)
    const cymbal=music&&!shell&&!/^(g|rim)/.test(name)
    const rush=cymbal?Math.max(0,1-(ev.time-lastCymbal)/.245):0
    if(cymbal)lastCymbal=ev.time
    // Ease the splash of overlapping brass without dulling sparse hats.
    const edge=hat?7650:4680,cut=-(hat?.95:1.35)-1.7*rush
    const leftEQ=cymbal?new Filter(sampleRate,'peak',edge,1.22,cut):null
    const rightEQ=cymbal?new Filter(sampleRate,'peak',edge,1.22,cut):null
    const balance=cymbal?.985-.108*rush:!music?1:tom?1.035:snare?.963:1
    let snap=1,bass=0,body=0,top=0
    const impact=pitched?punch+(shell?.115*Number(studioMix)*(1-Math.abs(punch)):0):0
    let extraAttack=impact*.68
    const sustain=1-impact*.14
    const fadeSnap=Math.exp(-1/(sampleRate*(kick?.012:snare?.017:.025)))
    const hp=1-Math.exp(-2*Math.PI*(kick?29:snare?72:40)/sampleRate)
    const lp=1-Math.exp(-2*Math.PI*(kick?1750:1250)/sampleRate)
    const air=1-Math.exp(-2*Math.PI*6400/sampleRate)
    // Overlap both beaters, then shorten the preceding low tail on fast runs.
    let tail=1,release=1,duck=limit
    if(music&&kick){
      const interval=nextGap(events,i,/^k/,period)
      if(interval<.25){
        duck=Math.max(0,Math.round((interval-Math.min(.032,.37*interval))*sampleRate))
        release=Math.exp(-1/(sampleRate*Math.min(interval*.25,arena?.031:.021)))
      }
    }
    let frame=start+pre,sub=0
    const centre=1-Math.exp(-2*Math.PI*135/sampleRate)
    for(let k=0;k<limit;k++){
      const pos=k*speed,j=pos|0,f=pos-j,q=2*(base+j)
      if(k>=duck)tail*=release
      const s=amp*tail*(sustain+extraAttack)*(k>choke?(limit-k)/(limit-choke):1)
      extraAttack*=fadeSnap
      let l=(j===0?data[q]:interpolate(data,q,f))*s
      let r=(j===0?data[q+1]:interpolate(data,q+1,f))*s
      let add=0
      if(shell){
        const mid=.5*(l+r)
        bass+=hp*(mid-bass)
        body+=lp*(mid-body)
        top+=air*(mid-top)
        const weight=kick?(arena?.86:.81)+.19*snap:snare?.95+.12*snap:.97+.08*snap
        const crack=kick?.32+.52*snap:snare?.15+.42*snap:.12+.19*snap
        add=(weight-1)*mid-weight*bass+crack*(top-body)
        add=mic.tick(mid+add)-mid
        if(kick){
          // Centre low kick energy while preserving stereo beater detail.
          sub+=centre*(.5*(l-r)-sub)
          l-=sub;r+=sub
        }
        snap*=fadeSnap
      }else if(cymbal){
        l=leftEQ.tick(l);r=rightEQ.tick(r)
      }
      if(send)room[frame]+=(.5*(l+r)+add)*(tom?.87:1)
      L[frame]+=(l+add)*balance
      R[frame]+=(r+add)*balance
      if(++frame===L.length)frame=pre
    }
  }
  // Wrap the recorded tails before the bus and feed its detectors a
  // lead-in from the previous bar. Nothing sums above the bus ceiling.
  if(loop)for(const row of [L,R,room])row?.copyWithin(0,frames,frames+pre)
  if(room)drumRoom(L,R,room,sampleRate,tone,studioMix,controls.drumReverb)
  if(music)bus(L,R,sampleRate,arena,extra,studioMix)
  if(loop)return [L.subarray(pre),R.subarray(pre)]
  const fade=Math.round(sampleRate*.025)
  for(let i=0;i<fade&&i<frames;i++){L[frames-1-i]*=i/fade;R[frames-1-i]*=i/fade}
  return [L,R]
}
