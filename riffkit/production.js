// Expression belongs to a mastered arrangement. Never edit the saved
// pattern, count, drum offset, or the guide the player practised to.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
export function playSections(hits,{layout,bpm},amount){
  if(!amount||!layout?.length)return hits
  const beat=60/bpm
  let section=0,pick=0
  for(const hit of hits){
    while(section+1<layout.length&&hit.time>=layout[section+1].start){
      section++;pick=0
    }
    const {part,start,len,width,peaks=[],rhythm}=layout[section]
    if(rhythm?.simpleBeat||hit.name==='cowbell')continue
    const at=hit.time-start
    while(pick<peaks.length&&peaks[pick][0]<at-.037)pick++
    const accent=pick<peaks.length&&Math.abs(peaks[pick][0]-at)<=.037?
      clamp(peaks[pick][1],0,1):0
    const b=at/beat,cycle=4*(width||1),rep=Math.floor((b+.04)/cycle)
    const bar=Math.floor((b+.04)/4)
    const down=Math.abs(b-Math.round(b))<.09
    const hook=part==='Chorus',heavy=part==='Breakdown'
    const next=layout[section+1]?.part
    const build=next==='Chorus'||next==='Breakdown'
    const toEnd=(len-at)/beat
    const push=build?clamp(1-toEnd/3,0,1):0
    const kick=hit.name[0]==='k',snare=/^[sg]\d/.test(hit.name)
    const hat=/^h\d$/.test(hit.name)
    let change=0
    if(kick)change=.074*accent-(down?.014:.045)
    else if(snare)change=(heavy?.055:hook?.029:-.012)+.054*push+.024*accent
    else if(hat||hit.name==='ride'||hit.name==='open'){
      change=(down?.03:-.084)+.13*push+.038*accent
      // Move the same stroke between cymbals. Keep introduced cymbal
      // changes away from very low Enhancement values and ghost strokes.
      if(hat&&amount>=.40&&hit.level>.29){
        if(hook&&(rep%2||bar%4>=2)&&down){hit.name='ride';change-=.11}
        else if((push>.62||rep%2&&Math.abs((b+.05)%4-3.55)<.12)&&!heavy){
          hit.name='open';change-=.15
        }
      }
    }else if(hit.name==='crash')change=hook?.045:-.02
    else change=.08*push
    // Subtle, deterministic alternating accents. The same inputs give
    // the same result in the editor, library and 24-bit export.
    const localBar=bar-rep*(width||1)
    const hand=((localBar+rep+section+Math.round(b*2))&1)?-.024:.016
    hit.level*=1+amount*(change+hand)
  }
  return hits
}

// Ride a stem once per section, never on every chord. The upper-middle
// window level rejects silence, the peak guard leaves loud attacks alone.
// Both sides share a short smooth ramp around the edit point.
const character={
  guitar:{Intro:-.56,Verse:-.17,Chorus:.58,Bridge:-.28,Breakdown:.19,Interlude:-.47,Solo:-.79,Outro:-.16},
  drums:{Intro:-.56,Verse:-.12,Chorus:.24,Bridge:-.36,Breakdown:.34,Interlude:-.44,Solo:-.28},
  bass:{Intro:-.62,Verse:-.13,Chorus:.22,Breakdown:.66,Interlude:-.38,Solo:-.16}
}
export function rideSections(rows,layout,rate,amount,stem){
  if(!amount||!rows[0]||!layout||layout.length<2)return rows
  const [left,right]=rows,step=Math.round(.15*rate)
  const sections=layout.map(({start,len,part})=>{
    const from=Math.max(0,Math.round(start*rate)),to=Math.min(left.length,Math.round((start+len)*rate))
    let peak=0
    const levels=[]
    for(let i=from;i<to;i+=step){
      const end=Math.min(to,i+step)
      let sum=0
      for(let j=i;j<end;j++){
        const l=left[j],r=right?right[j]:l
        peak=Math.max(peak,Math.abs(l),Math.abs(r))
        sum+=l*l+r*r
      }
      if(end-i>=step*.5&&sum>.00014*(end-i))levels.push(sum/(2*(end-i)))
    }
    levels.sort((x,y)=>x-y)
    const energy=levels[Math.floor(.65*(levels.length-1))]||0
    return {from,to,energy,peak,part}
  })
  const levels=sections.map(x=>x.energy).filter(Boolean).sort((x,y)=>x-y)
  if(levels.length<2)return rows
  const median=Math.sqrt(levels[(levels.length-1)>>1]*levels[levels.length>>1])
  for(const s of sections){
    const error=s.energy?10*Math.log10(median/s.energy):0
    // Preserve deliberate quiet sections. Reduce excesses more than
    // lifting, particularly on cymbal tails and exposed bass notes.
    const trim=clamp(.24*error,-.93,.46)+(character[stem][s.part]||0)
    const lifted=10**(amount*clamp(trim,-1.16,.82)/20)
    s.gain=trim>0?Math.min(lifted,Math.max(1,.94/(s.peak+1e-6))):lifted
  }
  // Start the ramp before the edit so the next kick lands at full weight.
  for(let k=0;k<sections.length;k++){
    const {from,to,gain}=sections[k],next=sections[k+1]?.gain??gain
    const fade=next===gain?0:Math.min(Math.floor((to-from)/4),Math.round(rate*.085))
    for(let i=from;i<to;i++){
      let v=gain
      if(i>=to-fade){
        const t=(i-to+fade)/fade
        v+=(next-gain)*t*t*(3-2*t)
      }
      left[i]*=v
      if(right)right[i]*=v
    }
  }
  return rows
}
