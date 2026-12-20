import {Chess} from './chess.js'
import {maxLevel} from './strength.js'

export const practiceLevels=[400,600,800,1000,1200,1400,1600,1800,2000,2200,2400]

export const names = {p:'pawn', n:'knight', b:'bishop', q:'queen', k:'king', r:'rook'}
export const other = color => color === 'w' ? 'b' : 'w'
export const square = (i, side) => {
  const n = side === 'w' ? i : 63-i
  return 'abcdefgh'[n%8]+(8-Math.floor(n/8))
}
export const coords = (q, side) => {
  const x = q.charCodeAt(0)-97, y = 8-Number(q[1])
  return side === 'w' ? [x,y] : [7-x,7-y]
}

export const themes = {
  sage: ['Sage', '#f1efdf', '#759986'],
  green: ['Chess.com', '#ebecd0', '#739552'],
  walnut: ['Walnut', '#f0d9b5', '#af805f'],
  blue: ['Baltic', '#e3edf2', '#7392ac'],
  clay: ['Clay', '#fae6d4', '#bf7863'],
  graphite: ['Graphite', '#e4e5e3', '#8a8e92']
}

// Keep the original storage key and algebraic move list so saved games survive the redesign.
export class Game {
  constructor(saved={}) {
    this.elo=Number.isInteger(saved.elo) && saved.elo>=100 ? saved.elo : 800
    this.n=Number.isInteger(saved.n) && saved.n>=0 ? saved.n : 0
    this.style=Object.hasOwn(themes,saved.style) ? saved.style : 'sage'
    this.coordinates=saved.coordinates!==false
    // Earlier versions wrote manual:false on every save, even without an explicit choice.
    this.automatic=saved.automatic===true
    this.reset(saved.side==='b'?'b':'w',saved.rated===true,saved.fixed)
    try {
      for (const san of saved.h || []) {
        if(typeof san!=='string' || this.chess.isGameOver()) throw Error('Invalid move list')
        this.moves.push(this.chess.move(san,{strict:true}))
      }
      if (saved.end && typeof saved.end==='string') {
        this.end=saved.end
        if(Number.isInteger(saved.level)) this.level=saved.level
        this.detail=typeof saved.detail==='string'?saved.detail:''
      } else if (this.chess.isGameOver()) this.recordResult()
    } catch {
      // Never continue a partially restored game or apply its rating change.
      this.reset(this.side,false)
      this.invalidSave=true
    }
  }
  get adaptiveLevel(){return Math.min(maxLevel,this.elo+50)}
  reset(side,rated,fixed=null){
    this.chess=new Chess()
    this.side=side
    this.moves=[]
    this.rated=rated
    this.fixed=!rated && practiceLevels.includes(fixed)?fixed:null
    this.level=this.fixed??this.adaptiveLevel
    this.end=''
    this.detail=''
  }
  snapshot(){
    const {elo,n,style,coordinates,automatic,side,rated,fixed,level,end,detail}=this
    return {elo,n,style,coordinates,automatic,side,rated,fixed,level,end,detail,h:this.moves.map(m=>m.san)}
  }
  get myTurn(){return this.chess.turn()===this.side}
  get canUndo(){return !this.end && this.moves.length>(this.side==='w'?0:1)}
  play(move){
    if(this.end) return
    const played=this.chess.move(move)
    this.moves.push(played)
    if(this.chess.isGameOver()) this.recordResult()
    return played
  }
  recordResult(){
    const g=this.chess
    if(g.isCheckmate()) this.finish(this.myTurn?0:1,'Checkmate')
    else if(g.isDraw()) this.finish(.5,g.isStalemate()?'Stalemate':g.isInsufficientMaterial()?'Insufficient material':g.isThreefoldRepetition()?'Threefold repetition':'Fifty-move rule')
  }
  finish(score,detail='Resignation'){
    if(this.end) return
    this.end=score===1?'You win':score===0?'Computer wins':'Draw'
    this.detail=detail
    if(this.rated){
      const prev=this.elo
      const expected=1/(1+10**((this.level-prev)/400))
      this.elo=Math.max(100,prev+Math.round((this.n<5?80:32)*(score-expected)))
      this.n++
      const delta=this.elo-prev
      this.end+=' · '+(delta>0?'+':'')+delta+' Elo'
    }
  }
  undo(){
    if(!this.canUndo) return
    do {
      this.chess.undo()
      this.moves.pop()
    } while(!this.myTurn)
  }
}

// Analyse a copy of each position. A variation never becomes a played move.
const value={p:1,n:3,b:3,r:5,q:9,k:100}
const centre=['e4','d4','d5','e5']
const cap=s=>s[0].toUpperCase()+s.slice(1)
const unit=t=>names[t]
const on=(p,q)=>unit(p)+' on '+q
const castle=m=>m.isKingsideCastle()||m.isQueensideCastle()
function titleFor(m){
  if(castle(m)) return m.isKingsideCastle()?'Castle kingside':'Castle queenside'
  const text=cap(unit(m.piece))+' '+m.from+' to '+m.to
  return m.promotion?text+' = '+m.promotion.toUpperCase():text
}

function preview(chess,lan){
  if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(lan||'')||chess.isGameOver())return null
  return chess.moves({verbose:true}).find(m=>m.lan===lan)??null
}

function between(a,b,q){
  const [x,y]=coords(a,'w'),[u,v]=coords(b,'w'),[i,j]=coords(q,'w')
  return (i-x)*(v-y)===(j-y)*(u-x)&&(i-x)*(i-u)+(j-y)*(j-v)<0
}

function pinsKing(pos,m,target,king){
  if(!'brq'.includes(m.promotion||m.piece)||!between(m.to,king,target))return false
  // The target must be the only piece shielding the king.
  return !pos.board().flat().some(p=>p&&p.square!==target&&between(m.to,king,p.square))
}

function centralReply(pos,m,previous,centres){
  if(m.piece!=='p'||previous?.piece!=='p'||!centre.includes(previous.to))return ''
  const rank=m.color==='w'?'2':'7'
  const theirRank=m.color==='w'?'7':'2'
  for(const q of centres){
    if(pos.get(q))continue
    const start=q[0]+rank
    if(q[1]===(m.color==='w'?'4':'5')&&!pos.inCheck()){
      const probe=new Chess(pos.fen())
      probe.move(null)
      const push=preview(probe,start+q)
      if(push?.piece==='p'){
        probe.move(push)
        if(probe.attackers(previous.to,m.color).includes(q))
          return 'Their pawn supports a push to '+q+', where the pawn from '+start+' would attack your pawn on '+previous.to+'.'
      }
    }
    const push=q[0]+theirRank+q
    const advance=preview(pos,push)
    if(advance?.piece==='p'&&advance.isBigPawn()){
      const probe=new Chess(pos.fen())
      probe.move(advance)
      if(preview(probe,m.to+q))return 'Their pawn controls '+q+'. If you push your '+q[0]+'-pawn there, they can take it.'
    }
  }
  return ''
}

function stoppedMate(before,after,m,own){
  if(before.inCheck()||after.inCheck())return ''
  const probe=new Chess(before.fen())
  probe.move(null)
  const threat=probe.moves({verbose:true}).find(a=>a.san.endsWith('#'))
  if(!threat||after.moves().some(san=>san.endsWith('#')))return ''
  const actor=own?'Your':'Their'
  const attacker=own?'their':'your'
  if(m.to===threat.from) return actor+' '+unit(m.piece)+' takes the '+unit(threat.piece)+' that threatened mate on '+threat.to+'.'
  const block=between(threat.from,threat.to,m.to)
  if(block)return actor+' '+unit(m.piece)+' blocks '+attacker+' '+unit(threat.piece)+'’s path from '+threat.from+' to '+threat.to+', preventing checkmate.'
  return actor+' '+unit(m.piece)+' stops '+attacker+' '+unit(threat.piece)+' from delivering checkmate on '+threat.to+'.'
}

function activity(pos,m){
  const attacks=[],defends=[],covers=[],friendly=[]
  for(let i=0;i<64;i++){
    const q=square(i,'w')
    if(!pos.attackers(q,m.color).includes(m.to)) continue
    const p=pos.get(q)
    if(!p) {covers.push(q);continue}
    if(p.type==='k')continue
    const detail={q,type:p.type,label:on(p.type,q)}
    if(p.color!==m.color) attacks.push(detail)
    else {
      friendly.push(detail)
      if(pos.isAttacked(q,other(m.color)))defends.push(detail)
    }
  }
  const rank=(a,b)=>value[b.type]-value[a.type]
  return {attacks:attacks.sort(rank),defends:defends.sort(rank),friendly:friendly.sort(rank),covers}
}

function reasonFor(before,m,after,own,previous,next){
  const us=own?'your':'their', them=own?'their':'your',who=own?'You':'They'
  const noun=unit(m.promotion||m.piece)
  const subject=cap(us)+' '+noun
  const home=m.color==='w'?'1':'8'
  const king=after.findPiece({color:other(m.color),type:'k'})[0]
  if(after.isCheckmate())return 'Checkmate. The king on '+king+' has no escape, and there’s no way to stop the check.'
  if(after.isStalemate())return 'This draws by stalemate. The other side has no legal move and isn’t in check.'
  if(after.isInsufficientMaterial())return 'This leaves too little material for either side to give checkmate, so the game is drawn.'
  if(after.isDraw())return 'This move draws the game.'
  if(castle(m))return 'Castling moves '+us+' king away from the centre and brings '+us+' rook to '+(m.isKingsideCastle()?'f':'d')+home+'.'
  if(m.isEnPassant())return who+' can take the pawn on '+m.to[0]+m.from[1]+' en passant. This is the only turn when that capture is legal.'
  const mate=stoppedMate(before,after,m,own)
  if(mate)return mate
  const {attacks,defends,friendly,covers}=activity(after,m)
  const [target,second]=attacks
  const protectedPiece=defends.find(p=>p.q===previous?.to)||defends[0]
  const check=after.inCheck()
  const attackingCheck=check&&after.attackers(king,m.color).includes(m.to)
  const escaping=before.inCheck()
  const takesBack=!!(m.captured && previous?.captured && previous.to===m.to)
  const recaptured=!!(m.captured && next?.captured && next.to===m.to)
  const facts=[]
  if(escaping){
    const checkers=before.attackers(m.from,other(m.color))
    const ownKing=before.findPiece({color:m.color,type:'k'})[0]
    const attacker=before.attackers(ownKing,other(m.color))[0]
    if(m.captured && attacker===m.to)facts.push(subject+' takes the checking '+unit(m.captured)+' and gets '+us+' king out of check.')
    else if(m.piece==='k')facts.push(m.captured?who+' escape check and take the '+unit(m.captured)+' on '+m.to+'.':
      checkers.length>1?'Only a king move can escape a double check.':'The king escapes the check from '+attacker+'.')
    else facts.push(subject+' blocks the check from '+attacker+', keeping '+us+' king on '+ownKing+'.')
  }else if(m.promotion){
    facts.push(who+' can promote the pawn to a '+noun+(m.captured?' and take the '+unit(m.captured):'')+'.')
  }else if(m.captured){
    const enemy=unit(m.captured)
    const canRecapture=after.moves({verbose:true}).some(r=>r.to===m.to&&r.captured)
    if(takesBack){
      let response=subject+' recaptures on '+m.to+'.'
      if(!own&&next&&!next.captured&&value[next.piece]<value[m.piece]){
        const probe=new Chess(after.fen())
        probe.move(next)
        if(probe.attackers(m.to,next.color).includes(next.to)){
          response+=' You can attack it by moving your '+unit(next.piece)+' to '+next.to+'.'
        }
      }
      facts.push(response)
    }else if(recaptured && value[m.captured]>value[m.piece]){
      facts.push('Even after a recapture, '+(own?'you':'they')+' trade a '+noun+' for a more valuable '+enemy+'.')
    }else if(recaptured && value[m.captured]===value[m.piece]){
      facts.push('This offers an even trade and removes '+them+' '+on(m.captured,m.to)+'.')
    }else if(!canRecapture){
      facts.push(who+' take '+them+' '+enemy+' on '+m.to+'. No piece can recapture on that square right away.')
    }else facts.push(who+' take '+them+' '+enemy+' on '+m.to+'.')
  }
  if(check){
    if(target&&attackingCheck)facts.push(subject+' checks the king and attacks '+them+' '+target.label+' at the same time.')
    else if(!attackingCheck)facts.push('Moving off '+m.from+' opens a line of check from '+after.attackers(king,m.color)[0]+'.')
    else if(after.moves().length===1)facts.push(subject+' checks the king on '+king+', leaving only one legal reply.')
    else facts.push(subject+' checks the king on '+king+', forcing '+(own?'your opponent':'you')+' to respond immediately.')
  }
  if(!own && previous && defends.length){
    const defended=defends.find(p=>after.attackers(p.q,other(m.color)).includes(previous.to))
    if(defended)facts.push('This defends the '+unit(defended.type)+' on '+defended.q+' that your '+unit(previous.promotion||previous.piece)+' just attacked.')
  }
  if(!check&&target&&second && value[target.type]>=3){
    facts.push(subject+' forks the '+target.label+' and the '+second.label+', attacking both at once.')
  }else if(!check&&target && (value[target.type]>1 || !facts.length)){
    if(pinsKing(after,m,target.q,king)){
      facts.push(subject+' pins the '+target.label+' to the king. It can’t move off that line.')
    }else facts.push(subject+' attacks '+them+' '+target.label+'.')
  }
  if(!escaping&&!m.promotion&&!m.captured&&before.isAttacked(m.from,other(m.color))&&!after.isAttacked(m.to,other(m.color))){
    const attacker=before.attackers(m.from,other(m.color))[0]
    facts.push(subject+' escapes the attack from the '+on(before.get(attacker).type,attacker)+'.')
  }
  if(protectedPiece && !facts.some(f=>f.includes(protectedPiece.label))){
    facts.push(subject+' helps defend '+us+' '+protectedPiece.label+'.')
  }
  const centres=centre.filter(q=>after.attackers(q,m.color).includes(m.to))
  if(!own&&!facts.length){
    const plan=centralReply(after,m,previous,centres)
    if(plan)return plan
  }
  const develops='nb'.includes(m.piece)&&m.from[1]===home&&m.to[1]!==home
  if(m.piece==='p'&&centre.includes(m.to)&&m.isBigPawn()){
    const start=(m.to[0]==='e'?'f':'c')+home
    const bishop=before.get(start)
    const opens=bishop?.type==='b'&&bishop.color===m.color
    facts.push(who+' claim space in the centre'+(opens?' and open a diagonal for '+us+' bishop on '+start:centres.length?' and control '+centres[0]:'')+'.')
  }else if(develops){
    const kingside=['f','g'].includes(m.from[0])
    const clears=after.getCastlingRights(m.color)[kingside?'k':'q']&&m.from[0]!=='a'
    if(clears&&facts.length)facts.push('Clearing '+m.from+' helps '+(own?'you':'them')+' prepare to castle '+(kingside?'kingside':'queenside')+'.')
    else facts.push('This brings '+us+' '+noun+' into play'+(centres.length?' and controls '+centres.join(' and ')+' in the centre':'')+'.')
  }else if(centres.length && !facts.length){
    const shared=centres.find(q=>after.isAttacked(q,other(m.color)))
    facts.push(shared?'Both sides now contest '+shared+', a key square in the centre.':subject+' now controls '+centres.join(' and ')+' in the centre.')
  }
  if(!facts.length&&m.piece==='r'){
    const file=after.board().flat().filter(p=>p?.square[0]===m.to[0]&&p.type==='p')
    if(!file.length)facts.push('There are no pawns on the '+m.to[0]+'-file, giving '+us+' rook an open line to work with.')
  }
  if(!facts.length&&m.piece==='p'){
    const distance=Math.abs(Number(m.to[1])-(m.color==='w'?8:1))
    const passed=!after.board().flat().some(p=>p?.type==='p'&&p.color!==m.color&&Math.abs(p.square.charCodeAt(0)-m.to.charCodeAt(0))<=1&&
      (m.color==='w'?p.square[1]>m.to[1]:p.square[1]<m.to[1]))
    if(passed)facts.push('No opposing pawn is ahead on this file or the neighbouring files. '+subject+' is '+distance+' square'+(distance===1?'':'s')+' from promotion.')
  }
  if(!facts.length&&friendly.length)facts.push('From '+m.to+', '+us+' '+noun+' supports '+us+' '+friendly[0].label+'.')
  if(!facts.length&&covers.length)facts.push('From '+m.to+', '+us+' '+noun+' covers '+covers.slice(0,2).join(' and ')+'.')
  if(!facts.length)facts.push('This is the strongest continuation I found for '+(own?'your side':'the computer')+'.')
  return facts.slice(0,own?2:1).join(' ')
}

// Do not predict a continuation after a draw by repetition. A FEN alone
// cannot tell us whether this position has already occurred twice.
function repeated(game,after,extra=[]){
  const key=fen=>fen.split(' ').slice(0,4).join(' ')
  const target=key(after.fen())
  return [...game.moves,...extra].filter(m=>key(m.before)===target).length>=2
}

export function advice(game,move,line=[]){
  const before=game.chess
  const after=new Chess(before.fen())
  after.move(move)
  const title=titleFor(move)
  if(!after.isCheckmate()&&repeated(game,after))return [title,'This repeats the position for the third time and draws the game.']
  const reply=line[0]===move.lan?preview(after,line[1]):null
  const reason=reasonFor(before,move,after,true,game.moves.at(-1),reply)
  if(!reply)return [title,reason]
  const response=new Chess(after.fen())
  response.move(reply)
  const draw=!response.isCheckmate()&&repeated(game,response,[move])
  const next=draw?null:preview(response,line[2])
  const explanation=draw?'This repeats the position for the third time and draws the game.':
    reasonFor(after,reply,response,false,move,next)
  return [title,reason,{move:reply,title:titleFor(reply),reason:explanation}]
}
