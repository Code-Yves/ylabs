// Phrase shapes are *relative scale degrees*, with onsets in beats.
// Choose a question and a response as a pair, then develop the question
// on the next pass. The chords and accent map come from the dry riff.
const books={
  metal:[
    [[0,.5,1,1.5,2.5,3],[0,0,2,1,3,4],[0,1,1.5,2,2.5],[4,3,2,1,0]],
    [[0,.75,1.5,2,2.5,3.5],[0,2,4,3,2,3],[0,.5,1.5,2,3],[2,3,1,-1,0]],
    [[.5,1,1.5,2,3,3.5],[-2,0,1,3,1,2],[0,.5,1,1.5,2.5],[3,2,3,1,0]],
    [[0,.5,1,2,2.5,3],[0,1,3,2,3,5],[.5,1,1.5,2.5],[3,1,2,0]],
    [[0,.5,1.5,2,3],[0,3,2,0,1],[0,.5,1,2,2.5],[3,4,3,1,0]],
    [[0,1,1.5,2,2.75,3.5],[2,1,0,-1,0,2],[0,.5,1.5,2,2.5],[3,4,2,1,0]]
  ],
  blues:[
    [[2/3,1,5/3,2,3],[0,2,1,0,2],[0,2/3,1,2],[2,1,-1,0]],
    [[0,1,5/3,2,8/3],[1,2,1,0,-1],[2/3,1,5/3,2.5],[-2,-1,1,0]],
    [[0,2/3,1,2,8/3],[0,1,2,1,0],[1,5/3,2,3],[1,2,1,0]],
    [[.5,1,1.5,2.5],[-1,0,1,2],[0,1,5/3,2],[2,1,-1,0]],
    [[0,1,1.5,2,3],[0,-1,0,2,1],[0,2/3,1,5/3,2.5],[1,0,-1,-2,0]],
    [[1,5/3,2,3],[0,1,2,1],[0,.5,1.5,2,2.5],[2,1,0,-1,0]]
  ],
  acoustic:[
    [[0,1,1.5,2.5,3],[0,2,4,3,2],[0,.5,1,2.5],[1,0,-1,0]],
    [[0,.5,1.5,2,3],[0,2,4,5,4],[.5,1,2,2.5],[3,1,-1,0]],
    [[0,1.5,2,3],[0,1,3,2],[0,1,1.5,2],[1,-1,1,0]],
    [[0,.5,1,2,3.5],[-2,0,2,3,2],[0,.5,1.5,2.5],[1,2,1,0]],
    [[.5,1,2,2.5,3.5],[0,2,1,3,4],[0,1,1.5,2.5],[2,0,-1,0]],
    [[0,1,2,2.5,3],[2,0,1,2,4],[0,1.5,2,2.5],[3,2,1,0]]
  ]
}
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const pc=n=>(n%12+12)%12
function random(seed){
  let x=(seed^0xB457A3D1)>>>0
  return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296}
}

// A held power chord often has its fifth detected on a soft upstroke.
// Pool neighbouring attacks, prioritising the downbeat. Allow a real
// chord change on beat 3, but don't chase every passing eighth.
function harmony(notes,rows,tonic){
  const length=rows.reduce((n,r)=>n+r.bars*2,0)
  const bins=Array.from({length},()=>({weights:new Float32Array(12),hits:[]}))
  for(const n of notes){
    const i=Math.floor(n.at/2),bin=bins[i]
    if(!bin)continue
    const beat=n.at-i*2
    bin.weights[pc(n.note)]+=(n.weight||1)*(beat===0?1.75:beat%1?.54:1)
    if(n.pick)bin.hits.push(beat)
  }
  let prior=tonic
  for(const [i,bin] of bins.entries()){
    const w=bin.weights
    let top=0,root=prior
    for(let n=0;n<12;n++){
      if(!w[n])continue
      const weight=w[n]+.22*w[pc(n+7)]+(n===prior?.28:0)
      if(weight>top){top=weight;root=n}
    }
    if(i%2&&top<.76&&bins[i-1].evidence)root=prior
    prior=bin.root=root
    bin.evidence=top
  }
  return bins
}
function chooseShape(style,section,chords,roll){
  let best=-Infinity,pattern
  for(const pair of books[style]){
    let fit=0
    for(let b=0;b<Math.min(2,section.bars);b++){
      for(const t of pair[b*2]){
        const hits=chords[(section.start+b)*2+(t>=2?1:0)].hits
        const together=hits.some(h=>Math.abs(h-t%2)<.12)
        // Sync some metal accents to the chugs. Let the other styles
        // use the smaller gaps between the player's pick strokes.
        if(together)fit+=(style==='metal'||t===0?.15:-.12)
      }
    }
    const weight=fit+roll()*1.45
    if(weight>best){best=weight;pattern=pair}
  }
  return pattern
}
const closest=(notes,pitch)=>notes.reduce((a,v,i)=>Math.abs(v-pitch)<Math.abs(notes[a]-pitch)?i:a,0)

// Optimise a complete bar, including the approach to its final note.
// Give the shape priority on weak beats and prefer actual chord tones
// at strong landings, even on chromatic chords in a metal progression.
function voiceBar(plan,scale,tonic,low,high,last,style){
  let states=[],prior=null
  const blues=style==='blues'
  for(const [i,e] of plan.entries()){
    const {root,accent,aim,land}=e
    const pool=[]
    for(let p=low;p<=high;p++){
      const interval=pc(p-root),degree=pc(p-tonic),home=interval===0,fifth=interval===7
      const third=(interval===3||interval===4)&&scale.includes(degree)
      const blue=blues&&[3,6,10].includes(degree)&&!accent&&!land
      const chord=home||fifth||third
      if(!scale.includes(degree)&&!blue&&!(chord&&(land||accent)))continue
      if(land&&!chord)continue
      const diff=Math.abs(p-aim)
      let penalty=.6*diff+.06*diff*diff
      if(accent||land)penalty+=home?-.88:fifth?-.47:third?-.5:2.9
      if(land)penalty+=home?-1.55:0
      if(!chord&&[1,6,11].includes(interval)&&!blue)penalty+=3.15
      if(blue)penalty-=.26
      const from=prior?.aim??aim
      let best=Infinity,prev=null
      for(const x of states.length?states:[{p:last??aim,cost:0}]){
        const step=p-x.p,reach=Math.abs(step)
        const contour=aim-from
        const size=Math.max(0,reach-(i?5:7))
        const jump=.11*reach+.96*size*size
        let move=0
        if(i){
          move+=.6*Math.abs(step-contour)
          if(step*contour<0)move+=1.7
          if(!step&&contour)move+=3.35
          if(blues&&pc(x.p-tonic)===6&&Math.abs(step)!==1)move+=3.8
        }
        const cost=x.cost+jump+move
        if(cost<best){best=cost;prev=x}
      }
      pool.push({p,prev,cost:best+penalty})
    }
    states=pool
    prior=e
  }
  let point=states.reduce((a,b)=>a.cost<b.cost?a:b)
  for(let i=plan.length-1;i>=0;i--){plan[i].target=point.p;point=point.prev}
}

// One fingering path per section. When time is short, moving to the
// next string beats sliding the whole hand five frets up the neck.
function fingers(events,tuning,centre,beat){
  let states=[]
  for(const [i,e] of events.entries()){
    const positions=[]
    const seconds=i?(e.at-events[i-1].at)*beat:1
    for(let s=2;s<6;s++){
      const f=e.target-tuning[s]
      for(const bend of e.wantBend&&s>=3?[e.wantBend,0]:[0]){
        const fret=f-bend
        if(fret<1||fret>17||bend&&fret<5)continue
        const weight=Math.abs(fret-centre)*.36+(e.wantBend&&!bend?3.6:0)
        let prev=null,best=i?Infinity:0
        for(const last of states){
          const frets=Math.abs(last.f-fret),skip=Math.abs(last.s-s)
          const travel=.3*frets+.61*skip+1.4*Math.max(0,skip-1)**2+1.7*Math.max(0,frets-3)**2
          const c=last.cost+travel*(seconds>.56?.4:seconds<.26?1.85:1)
          if(c<best){prev=last;best=c}
        }
        positions.push({s,f:fret,bend,cost:weight+best,prev})
      }
    }
    if(!positions.length)throw Error('This lead is out of range for the selected tuning.')
    states=positions
  }
  let pos=states.reduce((a,b)=>a.cost<b.cost?a:b)
  for(let i=events.length-1;i>=0;i--){
    const e=events[i]
    e.notes=[{s:pos.s,f:pos.f}]
    if(pos.bend)e.bend=pos.bend
    pos=pos.prev
  }
}
function articulations(plan,tuning,centre,beat,style,roll){
  const blues=style==='blues',steel=style==='acoustic'
  let lastBend=-8
  for(const [i,e] of plan.entries()){
    const span=e.len*beat,prev=plan[i-1]
    const rising=prev&&e.target>prev.target
    if(!steel&&span>.42&&e.target>=62&&e.at-lastBend>=(blues?3.5:6)&&
       (rising||e.land||blues&&!i)&&roll()<(blues?.91:.48)){
      e.wantBend=blues&&[3,4,7].includes(pc(e.target-e.root))&&roll()<.48?1:2
      lastBend=e.at
    }
    e.vibrato=!steel&&span>.4&&(e.wantBend||e.land||roll()<(blues?.77:.50))?true:false
    e.muted=style==='metal'&&span<.34&&!e.land&&(!e.accent||plan[i+1]?.target===e.target)&&roll()<.65
  }
  fingers(plan,tuning,centre,beat)
  return plan.map((e,i)=>{
    const {at,len,notes,velocity,muted,vibrato,bend}=e
    const event={at,len,notes,velocity,muted,vibrato}
    if(bend)event.bend=bend
    const before=plan[i-1]
    if(!before||before.bend||before.muted||muted||bend||before.notes[0].s!==notes[0].s||
        Math.abs(before.at+before.len-at)>.001)return event
    const move=e.target-before.target
    if(Math.abs(move)>=2&&Math.abs(move)<=4&&len*beat>.26&&roll()<(steel?.25:.49)){
      event.slide=move>0?'/':'\\'
    }else if(move&&Math.abs(move)<=3&&!e.accent&&roll()<(steel?.4:.72))event.legato=true
    return event
  })
}
export function phrases({notes,rows,scope,bpm,seed,style,tonic,bright,tuning}){
  const steel=style==='acoustic',blues=style==='blues'
  const scale=blues?(bright?[0,2,4,7,9,10]:[0,3,5,7,10]):(bright?[0,2,4,5,7,9,11]:[0,2,3,5,7,8,10])
  const beat=60/bpm,gap=.152/beat
  const chords=harmony(notes,rows,tonic)
  const output=[]
  const low=Math.max(tuning[2]+2,tuning[3]+(steel?-1:2)),high=Math.min(78,tuning[5]+16)
  const steps=Array.from({length:high-low+1},(_,i)=>low+i).filter(n=>scale.includes(pc(n-tonic)))
  const hooks=new Map()
  for(const [index,row] of rows.entries()){
    if(scope!==-1&&scope!==index)continue
    const lift=/chorus|solo|outro/i.test(row.part),quiet=/breakdown|verse/i.test(row.part)
    const signature=row.riff+'-'+row.part
    const roll=random(seed^Math.imul(row.riff+1,28579)^(lift?38771:quiet?37111:59441))
    const pattern=hooks.get(signature)||chooseShape(style,row,chords,roll)
    hooks.set(signature,pattern)
    // A held opening and its answer fit in two bars. Bring the hook
    // back with a higher turn on bar three, and a longer resolution on four.
    const centre=clamp((steel?5:blues?8:9)+(lift?2:quiet?-1:0)+Math.floor(roll()*3)-1,4,13)
    const register=tuning[4]+centre
    const first=closest(steps,register)
    const start=clamp(first+Math.floor(roll()*3)-1,2,steps.length-3)
    const plan=[]
    for(let b=0;b<row.bars;b++){
      const down=(row.start+b)*4,reply=b%2,last=b===row.bars-1
      const phase=b%4,cycle=Math.floor(b/4)
      const shape=cycle%2===0||phase===0?pattern:books[style][(books[style].indexOf(pattern)+1)%books[style].length]
      const ticks=shape[reply*2],degrees=shape[reply*2+1]
      const shift=phase===2?(lift?2:1):phase===3?-1:0
      // Let the downbeat ring before the answer. A sparse fourth bar
      // leaves space for the rhythm part and the following pickup.
      const held=phase===3||(!reply&&!lift&&quiet&&phase===0)
      const breath=blues?.28:steel?.22:.16
      const targets=[]
      for(let i=0;i<ticks.length;i++){
        const t=ticks[i],prior=targets.at(-1)
        if(prior&&t-prior.t<gap-.001)continue
        if(held&&i===1&&ticks.length>=4&&!last&&t<1.1)continue
        if(phase===3&&i>1&&t>2.4)continue
        if(last&&t>2.6||quiet&&reply&&!last&&t>2.1)continue
        if(quiet&&b%4===2&&i===0&&row.bars>=4)continue
        const root=chords[(row.start+b)*2+(t>=2?1:0)].root
        const accent=t===0||t===2||!i
        const degree=degrees[i]+(phase===2&&i===ticks.length-2?1:0)
        const aim=steps[clamp(start+shift+degree,0,steps.length-1)]
        targets.push({at:down+t,t,root,accent,aim})
      }
      const end=targets.at(-1)
      if(last||phase===3){
        end.land=true
        end.accent=true
        end.aim=steps[start]
      }
      if(last&&end.t<2&&end.t+gap<=2.5){
        end.land=false
        targets.push({at:down+2.5,t:2.5,root:chords[(row.start+b)*2+1].root,land:true,accent:true,aim:steps[start]})
      }
      voiceBar(targets,scale,tonic,low,high,plan.at(-1)?.target,style)
      for(const [i,e] of targets.entries()){
        const next=targets[i+1]
        const room=(next?.t??4)-e.t
        const breakHere=next&&room>=1&&!e.land&&i>0&&i%2&&next.accent
        const rest=next?(breakHere?breath:0):last?.12:blues?(reply?.72:.42):steel?(reply?.45:.11):reply?.42:.18
        e.len=room-Math.min(room*.56,rest)
        const emphasis=e.accent?.98:blues?.73:steel?.76:.80
        const contour=next&&e.target<next.target?.02:!e.land&&reply?-.049:0
        e.velocity=clamp(emphasis+contour+(roll()-.5)*.13+(lift?.045:quiet?-.035:0)+(e.land?.055:0),.60,1.10)
        plan.push(e)
      }
    }
    output.push(...articulations(plan,tuning,centre,beat,style,roll))
  }
  return output
}
