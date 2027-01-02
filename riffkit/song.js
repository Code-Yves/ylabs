import {blendJoin,joinFills} from './transitions.js?v=27'
import {onsets,pitchSampler,clamp} from './pulse.js?v=22'
import {arrange,render,preview} from './drums.js?v=56'

const mean=xs=>xs.reduce((a,b)=>a+b,0)/Math.max(1,xs.length)
const q=(xs,f)=>[...xs].sort((a,b)=>a-b)[Math.floor(f*(xs.length-1))]||0
export const MAX_SONG=180
export const letter=i=>i>25?letter(Math.floor(i/26)-1)+letter(i%26):String.fromCharCode(65+i)

export function guideEvents(bpm,count=false) {
  const beat=60/bpm,out=[]
  function add(name,step,level,pitch=1){out.push({name,time:step*beat,level,pitch})}
  for(let n=0;n<4;n++){
    if(count){add('rim',n,n===0?1.28:1,n===0?1.22:1);add('h0',n,.85);continue}
    add(n%2===0?'k'+(n>>1):'s'+(n>>1),n,n===0?1:.86)
    add('h0',n,.97);add('h1',n+.5,.47)
  }
  return out
}
// One sample-aligned 4/4 bar. BufferSource loops on the audio clock,
// so display refresh, browser timers and skipped frames cannot move a click.
export function clickBar(rate,bpm){
  const step=rate*60/bpm,out=new Float32Array(Math.round(4*step))
  for(let beat=0;beat<4;beat++){
    const base=Math.round(beat*step),frequency=beat?1050:1580
    for(let n=0;n<rate*.067;n++){
      const t=n/rate,phase=2*Math.PI*frequency*t
      out[base+n]=(beat?.44:.57)*Math.min(1,t/.00048)*Math.exp(-t*110)*
        (Math.sin(phase)+.23*Math.sin(2.4*phase)*Math.exp(-t*205))
    }
  }
  return out
}
// Count, guide and input all reference the same AudioContext clock.
// The guide goes only to the output. The capture graph reads the hardware.
// For a free single riff, schedule a single bar and no repeating source.
export function startGuide(sound,kit,bpm,volume,countIn,click=false,{countOnly=false,backingBuffer=null,practice=false}={}){
  const ctx=sound.ctx,duration=240/bpm,nodes=[]
  const level=ctx.createGain()
  level.gain.value=volume
  level.connect(sound.out)
  const ticks=click?sound.buffer([clickBar(ctx.sampleRate,bpm)],ctx.sampleRate):null
  const make=count=>{
    const n=ctx.createBufferSource()
    n.buffer=(!count&&backingBuffer)||ticks||sound.buffer(render(guideEvents(bpm,count),duration,ctx.sampleRate,kit,'guide'),ctx.sampleRate)
    n.connect(level);nodes.push(n)
    return n
  }
  const count=countIn?make(true):null,loop=count&&countOnly?null:make(false)
  const now=ctx.currentTime+.09,loopStart=count?now+count.buffer.duration:now
  const beat=(loop||count).buffer.duration/(loop&&backingBuffer?16:4)
  // One continuous source drives rehearsal and capture. Schedule the second
  // pass on the exact audio frame boundary, independently of UI updates.
  const practiceBars=practice&&loop?4:0,zero=loopStart+practiceBars*4*beat
  if(count)count.start(now)
  if(loop){loop.loop=true;loop.start(loopStart)}
  return {
    zero,loopStart,practiceBars,beat,countIn,countOnly:!loop,
    volume:v=>level.gain.setTargetAtTime(v,ctx.currentTime,.014),
    stop(){
      level.gain.setTargetAtTime(0,ctx.currentTime,.004)
      for(const n of nodes){try{n.stop(ctx.currentTime+.021)}catch{}}
      // A count-only source can already have ended when the screen updates.
      if(loop)loop.onended=()=>level.disconnect()
      else if(ctx.currentTime>=zero)level.disconnect()
      else count.onended=()=>level.disconnect()
    }
  }
}

function dot(a,b){
  let sum=0
  for(let k=0;k<a.length;k++)sum+=a[k]*b[k]
  return sum
}
// Estimate a shared audio-interface/performer delay without quantizing notes.
// The guide fixes the bar phase, including intentional rests on the downbeat.
function originOf(peaks,lead,beat){
  if(lead==null)return Math.max(0,(peaks[0]?.[0]||0)-.009)
  const step=beat/4,limit=Math.min(.12,beat*.36)
  let best=-Infinity,shift=0
  for(let dt=-.036;dt<=limit;dt+=.002){
    let score=0
    for(const [t,w] of peaks){
      const n=(t-lead-dt)/step,k=Math.round(n)
      const error=step*(n-k)
      const position=k%16===0?1.55:k%4===0?1.21:k%2===0?1.06:1
      score+=w*position*Math.exp(-.5*(error/Math.min(.022,step*.195))**2)
    }
    score*=1-.1*Math.min(1,Math.abs(dt-.028)/.105)
    if(score>best){best=score;shift=dt}
  }
  return Math.max(0,lead+shift-.009)
}
function describeBar(track,fs,start,dur,peaks,profile,ref,gate){
  const step=dur/16,edges=[],attacks=new Float32Array(16),levels=[],tones=[]
  const left=Math.round(start*fs),right=Math.min(track.length,Math.round((start+dur)*fs))
  const maxSlip=Math.min(.058,step*.43)
  let clip=0,peak=0,energy=0,error=0,sum=0
  for(const [t,w] of peaks){
    if(t<start-maxSlip||t>=start+dur-maxSlip)continue
    const time=t-start,n=clamp(Math.round(time/step),0,15)
    attacks[n]=Math.max(attacks[n],w)
    edges.push([Math.max(0,time),w])
    error+=w*Math.min(1,Math.abs(time-.008-n*step)/maxSlip)
    sum+=w
  }
  for(let i=0;i<16;i++){
    const t=start+i*step,from=Math.round(fs*t),to=Math.min(right,Math.round(fs*(t+step)))
    let s=0
    for(let j=from;j<to;j++){
      const v=Math.abs(track[j])
      s+=v*v
      if(v>.993)clip++
      peak=Math.max(peak,v)
    }
    energy+=s
    const rms=Math.sqrt(s/Math.max(1,to-from))
    levels.push(rms)
    tones.push(rms>gate?profile(t+Math.min(.081,.47*step)):null)
  }
  const rms=Math.sqrt(energy/Math.max(1,right-left))
  const scale=Math.max(.00001,q(levels,.88),Math.max(...levels)*.35)
  const volume=levels.map(v=>Math.min(1,v/scale))
  const active=levels.filter(v=>v>gate).length
  const played=clamp((right-left)/(dur*fs),0,1)
  const silent=active===0||peak<Math.max(.0005,ref*.038)||rms<gate*.6||(!edges.length&&rms<ref*.08)
  const clipping=Math.min(1,clip/(fs*dur*.003))
  const timing=sum?1-error/sum:.48
  const quality=.58*timing+.17*clamp(1.8*rms/(ref+.0001),0,1)+.25*played-.64*clipping
  return {start,played,tones,volume,attacks,edges,rms,peak,quality,clipping,active,silent}
}
// Compare both the pitches and the relative attack positions. A repeated
// rhythm on different chords, and different rhythms on a pedal tone, matter.
function compare(x,y){
  if(x.silent||y.silent)return +(x.silent===y.silent)
  let tone=0,weight=0,shape=0
  for(let k=0;k<16;k++){
    const a=x.volume[k],b=y.volume[k],w=Math.max(a,b)
    shape+=Math.abs(a-b)
    if(w<.1)continue
    weight+=w
    if(x.tones[k]&&y.tones[k])tone+=w*dot(x.tones[k],y.tones[k])*(1-.42*Math.abs(a-b))
  }
  const rhythm=dot(x.attacks,y.attacks)/Math.sqrt(Math.max(1e-8,dot(x.attacks,x.attacks)*dot(y.attacks,y.attacks)))
  return .58*tone/Math.max(.01,weight)+.28*rhythm+.14*(1-shape/16)
}
function phrases(bars,width){
  const n=bars.length
  const matrix=bars.map((bar,i)=>bars.map((b,j)=>i===j?1:compare(bar,b)))
  const sim=(i,j,len)=>{
    const vals=Array.from({length:len},(_,k)=>matrix[i+k][j+k])
    return mean(vals)*.78+Math.min(...vals)*.22
  }
  const blocks=[]
  for(let i=0;i<n;){
    if(bars[i].silent){i++;continue}
    let end=i+1
    while(end<n&&!bars[end].silent)end++
    const available=end-i
    // Stopping midway through a familiar phrase should not invent a new
    // one-bar riff. Keep genuinely different endings and the full source.
    if(end===n&&blocks.some(b=>b.size>available&&sim(b.i,i,available)>.81)&&
      !blocks.some(b=>b.size===available&&sim(b.i,i,available)>.765))break
    let size=Math.min(available,width||2),score=-1
    if(!width){
      // Prefer the shortest convincing repeat. Look past a single similar
      // bar when a longer call/response repeats more closely.
      for(const k of [1,2,4,8,3,6]){
        if(available<k*2)continue
        const fit=sim(i,i+k,k)
        const rank=fit-(k===1?0:.027*Math.log2(k))-(k%2&&k>1?.04:0)
        if(fit>.776&&rank>score){score=rank;size=k}
      }
      for(const prior of blocks){
        if(prior.size>available)continue
        const similarity=sim(prior.i,i,prior.size)
        if(similarity>.79&&similarity>score+.014){
          size=prior.size;score=similarity
        }
      }
      if(score<0){
        if(available===1||available>2&&sim(i+1,i+2,1)>.82)size=1
        else if(available>=3&&available<=8&&bars[end]?.silent)size=available
      }
    }
    blocks.push({i,size})
    i+=size
  }
  const groups=[]
  for(const block of blocks){
    let closest=.765,match
    for(const g of groups){
      if(block.size!==g.bars)continue
      const fitness=mean(g.members.map(c=>sim(c.i,block.i,g.bars)))
      if(fitness>closest){match=g;closest=fitness}
    }
    if(!match){match={bars:block.size,members:[]};groups.push(match)}
    match.members.push(block)
  }
  return groups.map(({bars:size,members})=>{
    const counts=members.map(({i})=>bars.slice(i,i+size).reduce((n,b)=>n+b.edges.length,0))
    const target=q(counts,.65)
    const takes=members.map(({i},idx)=>{
      const slice=bars.slice(i,i+size)
      const consistency=mean(members.map(c=>sim(i,c.i,size)))
      const density=counts[idx]/size
      const completeness=1-Math.min(1,Math.abs(counts[idx]-target)/Math.max(2,target))
      const score=.67*mean(slice.map(b=>b.quality))+.17*consistency+.16*completeness
      return {bar:i,start:bars[i].start,score,density,rms:mean(slice.map(b=>b.rms)),peak:Math.max(...slice.map(b=>b.peak)),
        fill:mean(slice.map(b=>b.active))/16,clipping:Math.max(...slice.map(b=>b.clipping)),
        attacks:slice.map(b=>b.edges),levels:slice.map(b=>b.volume)}
    })
    const best=takes.reduce((best,t,i)=>t.score>takes[best].score?i:best,0)
    return {bars:size,takes,best,choice:best}
  })
}
export function analyzeSession(track,fs,{bpm,width=0,lead=null}){
  if(!Number.isFinite(bpm)||bpm<40||bpm>180)throw Error('Choose a guide tempo from 40 to 180 BPM.')
  const bar=240/bpm
  if(track.length/fs<bar*.7)throw Error('Play at least one whole bar after the count-in.')
  const {peaks,a,gate}=onsets(track,fs)
  if(a<.00018)throw Error('No clear guitar signal. Check the meter and try again.')
  const start=originOf(peaks,lead,bar/4)
  const profile=pitchSampler(track,fs),bars=[]
  for(let t=start;t+bar*.65<=track.length/fs;t+=bar){
    bars.push(describeBar(track,fs,t,bar,peaks,profile,a,Math.max(gate,a*.032)))
  }
  while(bars.length>1&&(bars.at(-1).silent||
      (bars.at(-1).active<3&&bars.at(-1).edges.length<2&&bars.at(-1).rms<a*.09)))bars.pop()
  if(!bars.length||bars.every(b=>b.silent))throw Error('No full guitar phrase found. Start on beat one and play a few steady bars.')
  const groups=phrases(bars,width)
  return {groups,bpm,width,start,lead,barCount:bars.length,version:0}
}

export function analyzeInWorker(track,rate,options){
  return new Promise((resolve,reject)=>{
    let worker
    const fallback=()=>{worker?.terminate();try{resolve(analyzeSession(track,rate,options))}catch(e){reject(e)}}
    try{
      worker=new Worker(new URL('song-worker.js?v=56',import.meta.url),{type:'module'})
      worker.onmessage=({data})=>{worker.terminate();data.error?reject(Error(data.error)):resolve(data.result)}
      worker.onerror=fallback
      worker.postMessage({track,rate,options})
    }catch{fallback()}
  })
}

// Use stable original indices for labels, colours, saved choices and restores.
export function includedRiffs(song){
  return song.groups.flatMap((g,i)=>g.excluded?[]:[i])
}
export function toggleRiff(song,index){
  const group=song.groups[index]
  if(!group||(!group.excluded&&includedRiffs(song).length===1))return false
  group.excluded=!group.excluded
  if(!song.sections)return true
  // Undo retains user-edited ordering and repeats, even across saves.
  const parts=song.sections.concat(song.hiddenParts||[])
  parts.forEach((s,i)=>s.order??=i)
  parts.sort((a,b)=>a.order-b.order)
  if(!group.excluded&&!parts.some(s=>s.riff===index)){
    const at=parts.findIndex(s=>s.part==='Outro')
    parts.splice(at<0?parts.length:at,0,{part:'Bridge',riff:index,loops:1,width:group.bars})
    parts.forEach((s,i)=>s.order=i)
  }
  song.hiddenParts=parts.filter(s=>song.groups[s.riff].excluded)
  song.sections=parts.filter(s=>!song.groups[s.riff].excluded)
  if(!song.sections.length)planSong(song,song.version)
  return true
}

// Select a spacious hook, a more rhythmic verse and a contrasting breakdown.
// Every included group gets at least one full pass, even in a long jam.
export function planSong(song,version=0){
  const {groups,bpm}=song,bar=240/bpm
  const ids=includedRiffs(song)
  if(!ids.length)throw Error('Keep at least one riff to make a song.')
  delete song.hiddenParts
  if(ids.length===1){
    const riff=ids[0],width=groups[riff].bars
    const loops=Math.min(4,Math.floor((MAX_SONG+1e-6)/(bar*width)))
    if(!loops)throw Error('Trim this riff to three minutes or less.')
    song.version=version
    song.sections=[{part:'Verse',riff,width,loops}]
    return song
  }
  const take=i=>groups[i].takes[groups[i].choice]
  const pick=(pool,fn)=>pool.reduce((best,i)=>fn(take(i))>fn(take(best))?i:best,pool[0])
  const hook=pick(ids,t=>t.fill-.047*t.density+.23*t.rms)
  const others=ids.filter(i=>i!==hook)
  const verse=others.length?pick(others,t=>t.density+.6*t.fill):hook
  const palette=[verse,hook,...others.filter(i=>i!==verse)].filter((v,i,a)=>a.indexOf(v)===i)
  const which=i=>palette[(i+version)%palette.length]
  const lead=which(0),chorus=which(1),bridge=which(2)
  const extras=palette.slice(3).map((_,k)=>which(k+3))
  const variant=version%3
  const items=[]
  function add(part,riff,goal,mandatory=false,cut=0){
    const width=cut?Math.min(cut,groups[riff].bars):groups[riff].bars
    items.push({part,riff,width,loops:Math.max(1,Math.round(goal/width)),mandatory})
  }
  add('Intro',variant===0?chorus:lead,variant===1?2:4,false,2)
  add('Verse',lead,variant===2?6:8,true)
  if(variant===1&&ids.length>1)add('Breakdown',bridge,4)
  add('Chorus',chorus,8,lead!==chorus)
  if(ids.length<=4&&ids.length>1&&variant!==2)add('Verse',lead,4)
  extras.forEach((id,i)=>add(i%2?'Interlude':'Bridge',id,4,true))
  add(variant===1?'Bridge':'Breakdown',bridge,ids.length>1?6:4,ids.length>2)
  if(ids.length>1&&variant===2)add('Verse',lead,4)
  add('Chorus',chorus,variant===2?8:4)
  add('Outro',variant===0?lead:chorus,2,false,2)
  const maxBars=Math.floor(MAX_SONG/bar)
  const count=()=>items.reduce((s,e)=>s+e.width*e.loops,0)
  while(count()>maxBars){
    const resizable=items.filter(e=>e.loops>1).sort((a,b)=>b.width*b.loops-a.width*a.loops)
    if(resizable.length){resizable[0].loops--;continue}
    const order=['Verse','Bridge','Chorus','Breakdown','Intro','Outro']
    const drop=order.map(part=>items.findIndex(e=>!e.mandatory&&e.part===part)).find(i=>i>=0)
    if(drop==null)break
    items.splice(drop,1)
  }
  song.version=version
  song.sections=items.map(({part,riff,width,loops})=>({part,riff,width,loops}))
  return song
}
export function duration(song){
  return song.sections.reduce((n,s)=>n+s.width*s.loops,0)*240/song.bpm
}
// Keep the guitarist's selected pass on the main track. Avoid layering a
// clipped, incomplete, mismatched or significantly sloppier performance.
export function partner(group){
  const main=group.takes[group.choice]
  let candidate
  for(const t of group.takes){
    if(t===main||t.clipping>.02||t.score<Math.max(.74,main.score-.11))continue
    if(Math.abs(t.fill-main.fill)>.18||Math.abs(t.density-main.density)>Math.max(1.5,main.density*.28))continue
    if(t.rms<main.rms*.44||t.rms>main.rms*2.25)continue
    if(!candidate||t.score>candidate.score)candidate=t
  }
  return candidate
}
export function canDouble(song){
  return !!song&&song.sections.some(s=>partner(song.groups[s.riff]))
}
export function compose(song,rate,alternate=false){
  const {source,groups,sections,bpm}=song
  const bar=240/bpm,frames=Math.round(duration(song)*rate)
  if(frames>MAX_SONG*rate+1)throw Error('That would be over three minutes. Try fewer repeats.')
  const raw=new Float32Array(frames)
  if(!sections.length||sections.some(s=>!groups[s.riff]||groups[s.riff].excluded))
    throw Error('Choose an included riff for each section.')
  const median=q(includedRiffs(song).map(id=>groups[id].takes[groups[id].choice].rms),.55)
  const layout=[]
  const transitions=song.transitions||'smooth'
  let pos=0,peak=0,energy=0,previous
  for(let si=0;si<sections.length;si++){
    const section=sections[si],g=groups[section.riff]
    const r=(alternate&&partner(g))||g.takes[g.choice]
    const start=pos,peaks=[],loudness=[]
    const trim=clamp(Math.sqrt(median/(r.rms+.000001)),.69,1.56)
    const gain=Math.min(trim,.99/(r.peak+.00001))
    const src=Math.round(r.start*rate)
    for(let rep=0;rep<section.loops;rep++){
      const left=Math.round(pos*bar*rate)
      pos+=section.width
      const right=Math.round(pos*bar*rate)
      // Keep the previous edit available for comparison and older mixes.
      const fade=transitions==='original'?Math.min(left,Math.round(rate*.011)):0
      for(let j=-fade;j<right-left;j++){
        const value=(source[src+j]||0)*gain
        if(j<0){
          const weight=.5+.5*Math.cos(Math.PI*j/fade)
          raw[left+j]=raw[left+j]*(1-weight)+value*weight
        }else raw[left+j]=value
      }
      const current={src,end:src+right-left,frames:right-left,rms:r.rms*gain,gain}
      if(previous&&transitions!=='original')blendJoin(raw,left,rate,previous,current)
      previous=current
      for(let b=0;b<section.width;b++){
        for(const [time,w] of r.attacks[b])peaks.push([(rep*section.width+b)*bar+time,w])
        loudness.push(...r.levels[b])
      }
    }
    layout.push({riff:section.riff,part:section.part,start:start*bar,len:(pos-start)*bar,peaks,loudness,width:section.width,rhythm:r.rhythm||g.rhythm})
  }
  const fadeOut=Math.round(rate*Math.min(.24,bar*.12))
  for(let j=0;j<raw.length;j++){
    if(j<rate*.0015)raw[j]*=j/(rate*.0015)
    if(j>=raw.length-fadeOut)raw[j]*=(raw.length-1-j)/fadeOut
    peak=Math.max(peak,Math.abs(raw[j]));energy+=raw[j]*raw[j]
  }
  const gain=Math.min(50,.9/(peak+.00001),.155/Math.sqrt(energy/frames+.0000001))
  return {raw,analysis:{layout,transitions,len:raw.length/rate,bpm,gain}}
}
export function scoreDrums(analysis,settings,version){
  const beat=60/analysis.bpm,events=[]
  analysis.layout.forEach(({part,start,len,peaks,loudness,width,rhythm},i)=>{
    // A riff recorded to the four-bar guide keeps the selected beat,
    // including its original bar phase and the player's drum offset.
    const pattern=rhythm?{...settings,...rhythm}:settings
    if(rhythm&&width&&(Number.isFinite(rhythm.phase)||rhythm.simpleBeat)){
      const bpm=analysis.bpm,bar=240/bpm,period=bar*(rhythm.simpleBeat?1:4)
      const phrase=rhythm.simpleBeat?guideEvents(bpm):
        arrange(preview(bpm),{...pattern,bpm,practice:true,offset:0})
      const loop=bar*width,phase=(rhythm.phase||0)*bar
      const mod=(t,n)=>{
        const value=((t%n)+n)%n
        // Sample rounding when cutting at a bar can put beat one a
        // fraction of a sample before zero. Keep that hit on beat one.
        return value<.00005||n-value<.00005?0:value
      }
      for(const hit of phrase){
        for(let at=mod(hit.time-phase,period);at<loop-1e-7;at+=period){
          const shifted=mod(at+(rhythm.offset||0)/1000,loop)
          for(let j=0;j<Math.round(len/loop);j++)events.push({...hit,time:start+j*loop+shifted})
        }
      }
      return
    }
    const count=Math.round(len/beat)
    const first=i===0,last=i===analysis.layout.length-1
    const isHook=part==='Chorus',drop=part==='Breakdown',intro=part==='Intro',outro=part==='Outro'
    const strength=({Intro:.68,Verse:.91,Chorus:1.16,Breakdown:1.06,Bridge:.79,Interlude:.74,Outro:.83})[part]||1
    const c={...pattern,bpm:null,offset:0,intensity:Math.min(100,pattern.intensity*strength),
      double:clamp(pattern.double*(isHook?1.25:intro?.15:drop?.43:outro?.53:.9),0,100),
      variation:(pattern.variation||0)+version*13+i}
    const a={bpm:analysis.bpm,beats:Array.from({length:count+2},(_,j)=>j*beat),swing:.5,peaks,len,loudness,levelHz:4/beat,lead:0}
    const notes=arrange(a,c).filter(e=>{
      const q=e.time/beat
      if(last&&q>=count-2.15)return false
      if(drop&&/^[sg]/.test(e.name))return false
      if(drop&&/^(h[0-3]|ride|open)$/.test(e.name)&&Math.abs(q-Math.round(q))>.18)return false
      if(intro&&q<4&&/^[gs]/.test(e.name))return false
      return true
    })
    const put=(name,t,level,pitch=1)=>notes.push({name,time:t*beat,level,pitch})
    if(drop)for(let j=2;j<count;j+=4)put('s'+((j-2)/4%4),j+.015,1.06,1)
    if(isHook)for(const e of notes)if(/^h[0-3]$/.test(e.name)&&e.time/beat%2<1.03){e.name='ride';e.level*=.96}
    if(!first&&!notes.some(e=>e.name==='crash'&&e.time<.055)){
      const k=notes.findIndex(e=>/^(h[0-3]|ride|open)$/.test(e.name)&&e.time<.055)
      if(k!==-1)notes.splice(k,1)
      put('crash',0,.67)
    }
    if(!last&&count>=4&&pattern.intensity>24){
      // Prepare the next downbeat with a different pickup in each part.
      // Let some phrases breathe. Keep kicks independent of the hands.
      const next=analysis.layout[i+1].part
      const fill=(c.variation+(next==='Chorus'?1:0))%4
      const strokes=next==='Breakdown'?[[.5,'low',.94]]:
        fill===0?[[.5,'mid',.73],[.25,'low',.9]]:
        fill===1?[[.75,'g1',.46],[.5,'s2',.8],[.25,'high',.85]]:
        fill===2?[[.5,'open',.8]]:[[.75,'high',.68],[.5,'mid',.8],[.25,'low',.91]]
      for(let j=notes.length-1;j>=0;j--)if(notes[j].time>(count-1)*beat+.04&&!notes[j].name.startsWith('k'))notes.splice(j,1)
      for(const [q,name,power] of strokes){
        if(q!==.5&&(c.intensity<54||beat<.25))continue
        put(name,count-q+(q===.75?-.008:q===.25?.01:0),power,1)
      }
    }
    if(last){
      put('k0',count-2,.98);put('crash',count-2,.84,1)
    }
    for(const e of notes){
      const time=start+e.time+(pattern.offset||0)/1000
      if(time>-.04&&time<analysis.len-.02)events.push({...e,time:Math.max(0,time)})
    }
  })
  if(analysis.transitions==='fills')joinFills(events,analysis.layout,beat)
  return events.sort((a,b)=>a.time-b.time)
}
