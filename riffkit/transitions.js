// Join the clean DI before amplification, double tracking and room effects.
// All edits happen inside the two selected clips, on the existing bar grid.
const ease=t=>t*t*(3-2*t)
function rms(x,a,b){
  let power=0
  for(let i=a;i<b;i++)power+=x[i]*x[i]
  return Math.sqrt(power/(b-a))
}

// Find a cycle that matches both the shape and level of the held note.
// Search at ~10 kHz, then refine the strongest match at the session rate.
function cycle(x,end,rate){
  const n=Math.round(.015*rate),low=Math.round(.006*rate),high=Math.round(.032*rate)
  const step=Math.max(1,Math.round(rate/10000))
  function match(lag,stride){
    let cross=0,power=1e-12
    for(let i=end-n;i<end;i+=stride){
      const a=x[i],b=x[i-lag]
      cross+=a*b
      power+=a*a+b*b
    }
    return 2*cross/power
  }
  let best=0,lag=0
  for(let j=low;j<=high;j+=step){
    const score=match(j,step)
    if(score>best){best=score;lag=j}
  }
  if(best<.58)return 0
  const center=lag
  best=0
  for(let j=Math.max(low,center-step);j<=Math.min(high,center+step);j++){
    const score=match(j,1)
    if(score>best){best=score;lag=j}
  }
  return best>.65?lag:0
}

export function blendJoin(x,at,rate,prev,next){
  const ms=t=>Math.round(t*.001*rate)
  // Consecutive slices from the same performance already join naturally.
  if(prev.end===next.src){
    const n=Math.min(prev.frames,ms(7))
    if(prev.gain!==next.gain)for(let j=0;j<n;j++)
      x[at-n+j]*=1+(next.gain/prev.gain-1)*ease(j/n)
    return
  }
  // Look behind the baked-in clip release. A muted stop, dying noise or
  // short final attack gets just an edge fade, never a synthesized note.
  const end=at-ms(6)
  let lag=0,level=0
  if(prev.frames>=ms(60)&&next.frames>=ms(45)){
    level=rms(x,end-ms(15),end)
    if(level>Math.max(.0002,prev.rms*.07,rms(x,end-ms(45),end-ms(15))*.22)
      &&rms(x,end,at)>level*.18&&rms(x,at-ms(4),at)>level*.09)
      lag=cycle(x,end,rate)
  }
  const attack=Math.min(ms(.65),next.frames)
  if(Math.abs(x[at])>Math.max(.00001,next.rms*.02)){
    for(let j=0;j<attack;j++)x[at+j]*=ease(j/attack)
  }
  if(!lag){
    const n=Math.min(prev.frames,ms(1.8))
    for(let j=0;j<n;j++)x[at-1-j]*=ease(j/n)
    return
  }
  // Crossfade into the phase-matched cycle before the trim. Copy it
  // first so the overlap cannot recursively feed back into the tail.
  const tail=x.slice(end-lag,end),overlap=ms(4)
  for(let i=end-overlap;i<end;i++)x[i]+=(x[i-lag]-x[i])*ease(1+(i-end)/overlap)
  // Duck the tail under the first incoming attack. Never move or stretch
  // the new riff, even when the guitarist deliberately comes in late.
  let onset=ms(31)
  const gate=Math.max(.0002,Math.min(level*.36,next.rms*.25))
  for(let j=0;j<onset;j+=ms(1)){
    if(rms(x,at+j,at+j+ms(1))>gate){onset=j;break}
  }
  const stop=at+onset+ms(7)
  for(let i=end;i<stop;i++){
    const release=ease(Math.max(0,1-(i-end)/ms(44)))
    const duck=ease(Math.min(1,(stop-i)/ms(13)))
    const old=tail[(i-end)%lag]*release*duck
    if(i<at)x[i]=old
    else {
      // Use available headroom without hard-clipping a strong attack.
      const fresh=x[i]
      x[i]=fresh+old*(fresh*old>0?1-Math.min(1,Math.abs(fresh)):1)
    }
  }
}

// A short tom pickup is opt-in. Free-time arrangements already have
// fills. Leave the chosen feet, snare and first beat exactly in place.
export function joinFills(events,layout,beat){
  for(let i=1;i<layout.length;i++){
    const a=layout[i-1],b=layout[i]
    if(a.riff===b.riff||!Number.isFinite(a.rhythm?.phase)||a.rhythm.simpleBeat)continue
    const offset=(a.rhythm.offset||0)/1000
    const last=events.filter(e=>e.time>=b.start-beat&&e.time<b.start)
    if(last.some(e=>/^(high|mid|low)$/.test(e.name)))continue
    const strokes=b.part==='Breakdown'?[[.5,'low',.75]]:[[.5,'mid',.58],[.25,'low',.74]]
    for(const [step,name,level] of strokes){
      const time=b.start-step*beat+offset
      if(time<b.start-beat||time>=b.start-.04)continue
      const hands=last.filter(e=>Math.abs(e.time-time)<.045&&!/^k\d/.test(e.name))
      if(hands.length>1||hands.some(e=>! /^(h[0-3]|ride|open)$/.test(e.name)))continue
      if(hands.length)Object.assign(hands[0],{name,level,pitch:1})
      else events.push({time,name,level,pitch:1})
    }
  }
}
