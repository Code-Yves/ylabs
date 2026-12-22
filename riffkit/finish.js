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
  const mid=new Filter(rate,'peak',930,.9,1.45),top=new Filter(rate,'lp',6900)
  const presence=new Filter(rate,'peak',2670,1.22,-1.25)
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
    const high=j<0?0:history[j%history.length]*(1-frac)+history[(j+1)%history.length]*frac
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
  const bite=new Filter(rate,'band',3250,1.48)
  const up=coef(rate,.006),down=coef(rate,.065)
  let input=0,output=0,peak=0,power=0
  for(let i=0;i<row.length;i++){
    const x=row[i],v=edge.tick(body.tick(high.tick(x)))
    // Leave the initial pick intact, and soften persistent upper-mid fizz.
    const bodyTone=mid.tick(mud.tick(v)),band=bite.tick(bodyTone),p=band*band
    power+=(p-power)*(p>power?up:down)
    const excess=Math.max(0,power-.0028)
    const y=bodyTone-.26*band*excess/(excess+.0028)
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
  const removeDC=new Filter(rate,'hp',27)
  const cross=new Filter(rate,'lp',142)
  const preHP=new Filter(rate,'hp',146),preLP=new Filter(rate,'lp',2250)
  const postHP=new Filter(rate,'hp',285),postLP=new Filter(rate,'lp',3900)
  const grit=new Filter(rate,'peak',890,.88,3.1)
  for(let i=0;i<raw.length;i++){
    full[i]=removeDC.tick(raw[i])
    low[i]=cross.tick(full[i])
  }
  const back=new Filter(rate,'lp',142)
  for(let i=low.length-1;i>=0;i--)low[i]=back.tick(low[i])
  const attack=coef(rate,.010),release=coef(rate,.082)
  const drive=clean?6.5:15
  let env=0,energy=0,reduced=0,top=0,wet=0,last=0
  for(let i=0;i<raw.length;i++){
    const x=low[i],a=Math.abs(x)
    env+=(a-env)*(a>env?attack:release)
    const compressed=env>.147?x*(.147/env)**(2/3):x
    energy+=x*x;reduced+=compressed*compressed
    const h=full[i]-x
    const v=drive*preLP.tick(preHP.tick(h))
    const over=.5*(Math.tanh(.5*(last+v))+Math.tanh(v))
    last=v
    const y=grit.tick(postLP.tick(postHP.tick(over)))
    top+=h*h;wet+=y*y
    full[i]=y
  }
  const makeup=Math.min(1.6,Math.sqrt(energy/(reduced+1e-12)))
  const mix=Math.min(.20,(clean?.29:.68)*Math.sqrt(top/(wet+1e-12)))
  // A quiet, filtered second harmonic of the bass fundamental helps the
  // pitch carry on small speakers. Keep the original deep band centred.
  const harmonicHP=new Filter(rate,'hp',67),harmonicLP=new Filter(rate,'lp',234)
  const gloss=clean?.19:.29
  const second=new Filter(rate,'hp',27),mud=new Filter(rate,'peak',235,1.4,-1.2)
  // Reuse the measured gain for the full performance.
  env=0
  for(let i=0;i<raw.length;i++){
    const x=second.tick(raw[i]),original=low[i],a=Math.abs(original)
    env+=(a-env)*(a>env?attack:release)
    low[i]=makeup*(env>.147?original*(.147/env)**(2/3):original)
    const octave=harmonicLP.tick(harmonicHP.tick(low[i]*low[i]))
    full[i]=mud.tick(low[i]+gloss*octave+(clean?.98:.91)*(x-original)+mix*full[i])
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
