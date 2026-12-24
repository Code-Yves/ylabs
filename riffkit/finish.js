import {Filter} from './filters.js'

const clip=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
const coef=(rate,time)=>1-Math.exp(-1/(rate*time))
const keys=['amp','drivenAmp','drive','depth','body','clarity','compression','reverb','doubleTrack','doubleVoice','autoBass']
const snapshot=s=>Object.fromEntries(keys.map(k=>[k,s[k]]))

// Store only control values. Switching either way must never bake a mix into the DI.
export function switchMix(s){
  if(s.studioMix)return {...s,studioPreset:snapshot(s),...s.normalPreset,studioMix:false}
  const preset=s.studioPreset||{autoBass:true,doubleTrack:true}
  return {...s,normalPreset:snapshot(s),...preset,studioMix:true}
}
export const strength=s=>s.studioMix?clip((s.enhancement??100)/100,0,1):0

// For single takes, keep the low strings in phase on the two sides.
// A forward/backward crossover avoids delaying the dry attack. Only
// the upper part gets the second speaker colour and small timing drift.
export function studioDouble(left,rate,voice,clean=false){
  const right=new Float32Array(left.length)
  const low=new Filter(rate,'lp',139),back=new Filter(rate,'lp',139)
  for(let i=0;i<left.length;i++)right[i]=low.tick(left[i])
  for(let i=right.length-1;i>=0;i--)right[i]=back.tick(right[i])
  const mid=new Filter(rate,'peak',clean?1780:675,1.05,clean?.68:1.06),top=new Filter(rate,'lp',clean?8650:7460)
  const presence=new Filter(rate,'peak',clean?4140:2670,1.22,clean?-.75:-1.25)
  const delay=rate*(voice==='tight'?.0075:voice==='wide'?.017:.0132),phase=2*Math.PI/rate
  let pos=0,inc=0
  const history=new Float32Array(Math.ceil(rate*.022)+3)
  for(let i=0;i<left.length;i++){
    if(!(i%64)){
      const next=delay+rate*(.00136*Math.sin(phase*(i+64)*.41)+.00089*Math.sin(phase*(i+64)*.23+.87))
      if(!i)pos=next
      inc=(next-pos)/64
    }
    history[i%history.length]=left[i]-right[i]
    const index=i-(pos+=inc),j=Math.floor(index),frac=index-j
    // Cubic interpolation avoids a moving treble dip as the fractional
    // delay drifts. It only reads past samples on the second channel.
    let high=0
    if(j>=0){
      const n=history.length,a=j?history[(j-1)%n]:0,b=history[j%n]
      const c=history[(j+1)%n],d=history[(j+2)%n]
      high=b+.5*frac*(c-a+frac*(2*a-5*b+4*c-d+frac*(3*(b-c)+d-a)))
    }
    const x=top.tick(mid.tick(presence.tick(high)))
    right[i]=clip(right[i]+(clean?x:Math.tanh(1.12*x))*Math.min(1,(left.length-i)/(.009*rate)),-.94,.94)
  }
  return right
}
// Voice only the second performance. All filters start flat in Auto.
// The original guitar and its amp settings remain independent.
export function colourDouble(right,rate,voice){
  const bands={
    tight:[[195,.74,-3.8],[2040,.93,2.1]],
    wide:[[740,.85,-2.5],[3150,.96,1.8]],
    warm:[[450,.75,3.5],[3600,.73,-3.7]],
    bright:[[380,.8,-2.7],[2920,.83,3.8]]
  }
  if(!Object.hasOwn(bands,voice))return
  const [a,b]=bands[voice].map(p=>new Filter(rate,'peak',...p))
  let orig=0,power=0
  for(let i=0;i<right.length;i++){
    orig+=right[i]**2
    right[i]=b.tick(a.tick(right[i]))
    power+=right[i]**2
  }
  const gain=clip(Math.sqrt(orig/(power+1e-15)),.75,1.28)
  for(let i=0;i<right.length;i++)right[i]=clip(right[i]*gain,-.97,.97)
}
export const partnerAmp=amp=>amp==='acoustic'||amp==='clean'||amp==='dry'?amp:amp==='chug'?'studio':'chug'

// A fixed, bounded trim for the whole performance. Ignore rests and the
// very loudest peaks. Never chase the level of a held or dying note.
export function inputTrim(x,rate){
  const block=Math.round(rate*.05),levels=[]
  let peak=0
  for(let i=0;i<x.length;i+=block){
    let e=0
    const end=Math.min(i+block,x.length)
    for(let j=i;j<end;j++)e+=x[j]*x[j]
    const v=Math.sqrt(e/(end-i))
    if(v>.003)levels.push(v)
    if(v>peak)peak=v
  }
  if(peak<.009||levels.length<3)return 1
  const active=levels.filter(v=>v>=peak*.17).sort((a,b)=>a-b)
  if(active.length<3)return 1
  const body=active[Math.floor(.80*(active.length-1))]
  const db=20*Math.log10(.16/body)
  return 10**(clip(Math.sign(db)*Math.max(0,Math.abs(db)-1),-7,9)/20)
}

export function shapeGuitar(row,rate,right,amount=1){
  const original=amount<1?row.slice():null
  const high=new Filter(rate,'hp',right?78:76)
  const body=new Filter(rate,'peak',right?300:148,right?1:1.76,right?1.2:-1.3)
  const edge=new Filter(rate,'peak',right?2180:2120,right?1.27:1.30,right?-1.85:-1.65)
  const mid=new Filter(rate,'peak',670,.84,1.24)
  const mud=new Filter(rate,'peak',252,1.09,right?-1.75:-1.25)
  const bite=new Filter(rate,'band',3390,1.48)
  const resonance=new Filter(rate,'band',right?1090:1190,2.4)
  const settle=coef(rate,.019),relax=coef(rate,.093)
  let ring=0,bodyPower=0
  const up=coef(rate,.006),down=coef(rate,.065)
  let input=0,output=0,peak=0,power=0
  for(let i=0;i<row.length;i++){
    const x=row[i],v=edge.tick(body.tick(high.tick(x)))
    // Leave the initial pick intact, and soften persistent upper-mid fizz.
    const bodyTone=mid.tick(mud.tick(v)),band=bite.tick(bodyTone),p=band*band
    power+=(p-power)*(p>power?up:down)
    const excess=Math.max(0,power-.0028)
    // A narrow sustained vowel-like cabinet resonance can cover the
    // second guitar. Leave broadband chords and initial picks alone.
    const centre=resonance.tick(bodyTone)
    ring+=(centre*centre-ring)*(centre*centre>ring?settle:relax)
    bodyPower+=(bodyTone*bodyTone-bodyPower)*(bodyTone*bodyTone>bodyPower?up:relax)
    const mask=Math.max(0,ring-.235*bodyPower-.00038)
    const y=bodyTone-.27*band*excess/(excess+.0028)-.27*centre*mask/(ring+.0009)
    input+=x*x;output+=y*y
    peak=Math.max(peak,Math.abs(y))
    row[i]=y
  }
  const trim=Math.min(.89/(peak+1e-9),1.45,.92*Math.sqrt(input/(output+1e-12)))
  for(let i=0;i<row.length;i++)row[i]=row[i]*trim*amount+(original?.[i]||0)*(1-amount)
  return row
}

// No new pitch or timing decisions here. Shape the already aligned bass.
// Use a forward/backward crossover so the lows recombine without a delay.
export function finishBass(raw,rate,clean=false){
  const full=new Float32Array(raw.length),low=new Float32Array(raw.length)
  const removeDC=new Filter(rate,'hp',22,.71)
  const cross=new Filter(rate,'lp',142)
  const preHP=new Filter(rate,'hp',195),preLP=new Filter(rate,'lp',2450)
  const postHP=new Filter(rate,'hp',285),postLP=new Filter(rate,'lp',3900)
  const grit=new Filter(rate,'peak',1280,.91,1.3)
  for(let i=0;i<raw.length;i++){
    full[i]=removeDC.tick(raw[i])
    low[i]=cross.tick(full[i])
  }
  const back=new Filter(rate,'lp',142)
  for(let i=low.length-1;i>=0;i--)low[i]=back.tick(low[i])
  // An RMS detector over the fundamental ignores the pick. Smooth the
  // gain separately to avoid modulating every cycle of a low D.
  const follow=coef(rate,.018),open=coef(rate,.011),relax=coef(rate,.115)
  const drive=clean?4.8:9.5
  let env=0,energy=0,reduced=0,top=0,wet=0,last=0,gain=1
  // Store the low gain separately at 1 ms resolution. The unchanged
  // source band is needed to subtract it precisely from the dry DI.
  const step=Math.max(1,Math.round(rate*.001))
  const gains=new Float32Array(Math.ceil(raw.length/step))
  for(let i=0;i<raw.length;i++){
    const x=low[i]
    env+=(x*x-env)*follow
    if(i%step===0){
      const target=env>.015?Math.max(.61,(.015/env)**.31):1
      gains[i/step]=target
    }
    const target=gains[Math.floor(i/step)]
    gain+=(target-gain)*(target<gain?open:relax)
    energy+=x*x;reduced+=x*x*gain*gain
    const h=full[i]-x
    const v=drive*preLP.tick(preHP.tick(h))
    const over=.5*(Math.tanh(.5*(last+v))+Math.tanh(v))
    last=v
    const y=grit.tick(postLP.tick(postHP.tick(over)))
    top+=h*h;wet+=y*y
    full[i]=y
  }
  const makeup=Math.min(1.42,Math.sqrt(energy/(reduced+1e-12)))
  const mix=Math.min(.17,(clean?.20:.44)*Math.sqrt(top/(wet+1e-12)))
  // A quiet, filtered second harmonic carries the bass on smaller speakers.
  const harmonicHP=new Filter(rate,'hp',67),harmonicLP=new Filter(rate,'lp',234)
  const gloss=clean?.29:.52
  const second=new Filter(rate,'hp',22,.71),mud=new Filter(rate,'peak',265,1.1,-1.25)
  // Reuse the measured gain for the full performance.
  gain=1
  for(let i=0;i<raw.length;i++){
    const x=second.tick(raw[i]),original=low[i],target=gains[Math.floor(i/step)]
    gain+=(target-gain)*(target<gain?open:relax)
    low[i]=original*gain*makeup
    const octave=harmonicLP.tick(harmonicHP.tick(low[i]*low[i]))
    full[i]=mud.tick(low[i]+gloss*octave+(clean?.98:.94)*(x-original)+mix*full[i])
  }
  return {full,low}
}

// Link the bass to final scheduled kicks, including fills, tempo and offset.
// Shorten recovery for double kicks. Restore from the unducked signal each time.
export function linkBass({full,low},rate,hits,enabled=true){
  const out=full.slice()
  if(!enabled)return out
  const kicks=hits.filter(e=>e.name.startsWith('k'))
  for(let j=0;j<kicks.length;j++){
    const {time,level}=kicks[j]
    const gap=(kicks[j+1]?.time??time+.5)-time
    const release=clip(.60*gap-.006,.021,.091)
    const first=Math.max(0,Math.floor((time-.002)*rate))
    const end=Math.min(out.length,Math.ceil((time+.023+release)*rate))
    const cut=1-10**(-3.4*Math.min(1,level*1.21)/20)
    for(let i=first;i<end;i++){
      const t=i/rate-time,u=clip((t+.002)/.006,0,1)
      const shape=u*u*(3-2*u)*(t<=.023?1:.5+.5*Math.cos(Math.PI*(t-.023)/release))
      const amount=low[i]*shape*cut
      if(Math.abs(amount)>Math.abs(full[i]-out[i]))out[i]=full[i]-amount
    }
  }
  return out
}
