// Numbers are sixteenth-note positions within the original bar. Every
// sub-loop keeps its own part of the performance, including turnaround fills.
// Bass rows are [position, MIDI key, optional length in steps].
const arrangements={
  'iron-pulse':{
    kicks:[[0,3,8,10,12],[0,4,7,10,12],[0,2,8,11,12],[0,3,6,10,12]],
    snare:[4,12],crash:[0,2],open:[14,6,14,-1],ghost:[[],[9],[7],[]],
    fill:[[13,'high'],[14,'mid'],[15,'low']],feel:.002,
    bass:[[[0,36],[3,36],[4,31],[8,31,1],[10,31,1],[12,38]],
      [[0,38],[4,31],[7,38,1],[10,38,1],[12,34]],
      [[0,36],[2,36],[4,31],[8,31,1],[11,31,1],[12,38]],
      [[0,38],[3,38],[6,31],[10,38],[12,31,3]]]
  },
  'low-road':{
    kicks:[[0,6,8],[0,8,11],[0,2,8],[0,6,8,12]],
    snare:[4,12],crash:[],open:[-1,14,-1,-1],ghost:[[11],[3,9],[7],[7]],
    feel:.012,blues:true,fill:[[13,'g'],[14,'mid'],[15,'low']],
    bass:[[[0,28],[4,35],[8,33],[12,34],[14,35]],
      [[0,38],[4,33],[8,36],[10,33],[12,31,2],[15,30,1]],
      [[0,28],[4,31],[8,33],[12,28],[14,30]],
      [[0,35],[4,30],[8,33],[10,34],[12,35,2],[15,27,1]]]
  },
  'porch-swing':{
    kicks:[[0,6,8],[0,8,14],[0,6,8,10],[0,6,8]],
    snare:[4,12],crash:[],open:[-1,14,-1,-1],ghost:[[10],[2,10],[6],[]],
    feel:.011,blues:true,shuffle:true,fill:[[12,'s'],[14,'low']],
    bass:[[[0,33],[4,37],[8,40],[12,42],[14,40]],
      [[0,38],[4,42],[8,45],[12,36],[14,35]],
      [[0,33],[4,37],[8,43],[10,42],[12,40],[14,35]],
      [[0,28],[4,35],[8,38],[10,37],[12,36],[14,28]]]
  },
  blacktop:{
    kicks:[[0,4,6,8,12],[0,4,8,10,14],[0,4,6,8,12],[0,6,8,10,12]],
    snare:[4,12],crash:[0,2],open:[6,14,6,-1],ghost:[[11],[7],[11],[]],
    feel:.007,fill:[[13,'g'],[14,'mid'],[15,'low']],
    bass:[[[0,26,3],[4,26],[6,26],[8,29,2],[12,31]],
      [[0,26,2],[4,26],[8,31],[10,32],[12,33,2]],
      [[0,26,3],[4,26],[6,26],[8,31,2],[12,29]],
      [[0,33],[4,36],[6,33],[8,32],[10,31],[12,29,2]]]
  },
  'mountain-king':{
    kicks:[[0,4,8,12],[0,6,8,12],[0,4,8,12,14],[0,4,8]],
    snare:[4,12],crash:[0,2],open:[14,14,-1,-1],ghost:[[],[11],[7],[]],
    feel:.002,fill:[[10,'high'],[11,'mid'],[12,'s'],[14,'low'],[15,'low']],
    bass:[[[0,35],[4,38],[8,42],[12,42]],
      [[0,41],[4,41],[8,40],[12,40]],
      [[0,35],[4,38],[8,42],[12,42],[14,35]],
      [[0,33],[4,38],[8,33,8]]]
  }
}

function grid(step,swing){
  if(!swing)return step/4
  return Math.floor(step/4)+[0,1/3,2/3,5/6][step%4]
}

export function rhythm(segment,c){
  const part=arrangements[segment.songId]
  if(!part)return null
  const beat=60/c.bpm,hits=[],notes=[]
  const {blues,shuffle}=part
  for(let i=0;i<segment.bars;i++){
    const bar=segment.start+i, clocks=step=>(i*4+grid(step,shuffle))*beat
    let seed=33001+bar*471
    const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2147483648-1)
    const strike=(name,step,level,late=0,loose=.003)=>{
      const time=Math.max(i*4*beat,clocks(step)+late+(step===0?0:loose*rand()))
      const pitch=1+(name==='k'?.0025:name==='s'?.006:.011)*rand()
      hits.push({name:/^[ksgh]$/.test(name)?name+'0':name,time,pitch,level:level*(1+rand()*.036)})
    }
    const fills=bar===3?part.fill:[]
    const touch=[.98,.91,1,.975][bar],push=bar===2
    const half=segment.songId==='blacktop'&&bar===2
    const stop=fills[0]?.[0]??16
    for(const s of part.kicks[bar])strike('k',s,(s%8===0?1:.86)*(blues?.81:.955)*touch,0,.0016)
    for(const s of half?[8]:part.snare)if(s<stop)
      strike('s',s,(s===4?.956:1.033)*(blues?.595:.87)*touch,part.feel)
    for(const s of part.ghost[bar])strike('g',s,.23+rand()*.047,part.feel,.004)
    for(let s=0;s<stop;s+=2){
      const strong=s%4===0
      if(s===0&&part.crash.includes(bar))strike('crash',s,push?.81:.78)
      else if(s===part.open[bar])strike('open',s,blues?.50:.69)
      else if(shuffle&&bar>=2)strike('ride',s,strong?.77:.53,.003)
      else if(segment.songId==='mountain-king'&&bar>=2||half||segment.songId==='iron-pulse'&&bar===2)strike('ride',s,strong?.98:.72,.0015)
      else strike('h',s,(strong?.989:.68)*(blues?.99:1.03)*touch,blues?.004:.0015)
    }
    for(const [j,[s,name]] of fills.entries()){
      strike(name,s,(name==='g'?.32:name==='s'?.95:.73+.063*j)*(blues?.83:1),name==='s'?part.feel:0)
    }
    if(blues&&!shuffle&&bar===1)strike('h',15,.38,.009)
    if(half)strike('g',12,.255,.007)
    if(!blues&&bar===1)strike('g',15,.285,.003)
    // Consecutive strokes first, with fixed timing and strength for all
    // existing hits as the second pedal is turned up.
    const order=[9,11,7,3,1,10,5,6,2,8,4,13,14,15,12]
    const extra=order.filter(s=>s<stop&&!part.kicks[bar].includes(s))
    const count=Math.floor((c.double??0)/100*extra.length+[.88,.38,.63,.13][bar])
    const line=part.bass[bar]
    for(const [j,[s,key,len]] of line.entries()){
      const next=line[j+1]?.[0]??16
      const ahead=clocks(Math.min(next,s+(len??16)))
      const time=clocks(s)+(blues?.006:.002)
      const muted=len!==undefined&&len<=2
      const duration=ahead-time-(muted?.006:.002)
      notes.push({time,duration,key,velocity:(s%8===0?.94:s%4===0?.84:.74)+.025*rand(),
        muted,connected:!muted&&s!==12&&ahead===clocks(next)})
    }
    for(const s of extra.slice(0,count))strike('k',s,s%2?.715:.81,0,.0019)
  }
  return {hits:hits.sort((a,b)=>a.time-b.time),notes}
}
