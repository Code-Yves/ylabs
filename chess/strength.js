// Local strength curve. Stockfish Lite's native UCI_Elo starts at 1320.
// Search time limits protect slow devices. Scores are relative to the root side.
const ladder=[
  // level, depth, variations, score scale (cp), maximum loss (cp)
  [150,   3, 15, 305, 735],
  [400,   4, 12, 195, 440],
  [600,   5, 10, 150, 325],
  [800,   6,  9, 120, 240],
  [1000,  7,  8,  97, 205],
  [1200,  8,  7,  77, 167],
  [1400,  9,  6,  56, 130],
  [1600, 10,  5,  40,  95],
  [1800, 11,  4,  28,  66],
  [2000, 12,  3,  18,  43],
  [2200, 13,  2,  11,  24],
  [2400, 14,  1,   0,   0]
]
export const maxLevel=ladder.at(-1)[0]
export function profile(level){
  const x=Math.max(ladder[0][0],Math.min(ladder.at(-1)[0],level))
  const hi=ladder.findIndex(row=>row[0]>=x), a=ladder[Math.max(0,hi-1)],b=ladder[hi]
  const t=hi?(x-a[0])/(b[0]-a[0]):0
  const at=i=>a[i]+(b[i]-a[i])*t
  return {depth:Math.round(at(1)),count:Math.round(at(2)),scale:at(3),cap:at(4)}
}

// In a basic rook or queen finish a short search often values many checks
// equally. Follow the winning plan rather than shuffling until the draw rule.
export function searchPlan(game,hint){
  if(hint) return {depth:13,count:1,scale:0,cap:0}
  const plan=profile(game.level)
  const men=game.chess.board().flat().filter(p=>p&&p.type!=='k')
  if(men.every(p=>p.color===game.chess.turn()) && men.some(p=>'qr'.includes(p.type))){
    return {depth:Math.max(plan.depth,12),count:1,scale:0,cap:0}
  }
  return plan
}

// Every alternative must be a scored legal move from the same completed
// search depth. Never mix a partial update with older, shallower scores.
export class Variations {
  constructor(count){
    this.count=count
    this.batch=[]
    this.complete=[]
  }
  add(message){
    const fields=message.match(/^info depth (\d+) .*?multipv (\d+) score (cp|mate) (-?\d+) .*? pv (.+)$/)
    if(!fields)return
    const [,depth,rank,kind,score,moves]=fields
    if(rank==='1') this.batch=[]
    if(+rank!==this.batch.length+1 || (this.batch.length&&this.batch[0].depth!==+depth))return
    if(/\b(?:upperbound|lowerbound)\b/.test(message))return
    const pv=moves.trim().split(/\s+/)
    this.batch.push({depth:+depth,move:pv[0],pv,kind,score:+score})
    if(this.batch.length===this.count) this.complete=this.batch
  }
}

// Close alternatives give variety. A missed recapture and a slightly quieter
// developing move should not be equally likely just because both rank second.
export function selectLine(best,lines,moves,settings,ply,random=Math.random){
  const first=lines[0]
  if(!first||first.move!==best)return {move:best,pv:[best]}
  if(first.kind==='mate'||!settings.scale||lines.length<2)return first
  const opening=ply<6
  const scale=settings.scale*(opening ? .62 : 1)
  const cap=settings.cap*(opening ? .6 : 1)
  const pool=[]
  let total=0
  for(const [i,line] of lines.entries()){
    if(i && (line.kind!=='cp'||line.score>first.score||first.score-line.score>cap))continue
    if(!moves.some(m=>m.lan===line.move))continue
    total+=Math.exp((line.score-first.score)/scale)/Math.pow(i+1,opening ? .85 : .37)
    pool.push({line,total})
  }
  const draw=random()*total
  return pool.find(p=>draw<p.total)?.line||first
}
