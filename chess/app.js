import {Game, other, advice, themes, names, practiceLevels} from './game.js'
import {piece, glyph} from './art.js'
import {Board} from './board.js'
import {Engine} from './engine.js'

const $=id=>document.getElementById(id)
const modal=$('modal')
for(const el of document.querySelectorAll('[data-icon]')) el.insertAdjacentHTML('afterbegin',glyph(el.dataset.icon))

let stored
try{ stored=JSON.parse(localStorage.getItem('rook3')) }catch{}
const game=new Game(stored||{})
const board=new Board(game,play,promote)
const engine=new Engine()
let replyTimer,tip,visible=false,view=''
function warn(text){
  $('warning').textContent=text
  $('warning').hidden=false
}
function save(){
  try{localStorage.setItem('rook3',JSON.stringify(game.snapshot()))}
  catch{warn('Your browser couldn’t save this game.')}
}
function theme(){
  const [,light,dark]=themes[game.style]
  document.documentElement.style.setProperty('--light',light)
  document.documentElement.style.setProperty('--dark',dark)
  board.el.classList.toggle('no-coords',!game.coordinates)
}
function player(id,color,rating){
  const row=$(id),human=id==='human'
  row.querySelector('.colour').innerHTML=piece(color,'k')
  const text=row.querySelector('.rating')
  text.textContent=(human?'':'≈')+rating+' Elo'
  text.title=human?(game.n<5?'Provisional rating':'Local rating'):
    (game.fixed?'Fixed practice level':'Adaptive level')+' · Estimated by Rook'
  const caps=game.moves.filter(m=>m.color===color&&m.captured).map(m=>m.captured)
  caps.sort((a,b)=>'pnbrq'.indexOf(a)-'pnbrq'.indexOf(b))
  row.querySelector('.captures').innerHTML=caps.map(t=>piece(other(color),t)).join('')
  const turn=row.querySelector('.turn')
  turn.hidden=!!game.end||human!==game.myTurn
  const check=game.chess.inCheck()&&!game.end
  turn.classList.toggle('alert',human&&check)
  turn.textContent=human?(check?'In check':'Your turn'):'Thinking…'
  if(!turn.hidden) $('status').textContent=(game.moves.at(-1)?.san||'')+' '+turn.textContent
}
function renderOutcome(){
  const finished=!!game.end
  // A cached copy of the original page may still have only the turn label.
  if(!$('outcome')){
    if(finished){
      const turn=$('human').querySelector('.turn')
      turn.hidden=false
      turn.textContent=game.end
    }
    return
  }
  $('outcome').hidden=!finished
  for(const id of ['hint','undo','resign']) $(id).hidden=finished
  if(!finished)return
  // Saved games store the result and any rating change in a single label.
  const [result,delta]=game.end.split(' · ')
  const state=result==='You win'?'win':result==='Computer wins'?'loss':'draw'
  const title={win:'You won',loss:'You lost',draw:'Draw'}[state]
  const reason=game.detail==='Resignation'?'You resigned':game.detail
  $('outcome').dataset.state=state
  $('outcomeTitle').textContent=title
  $('outcomeReason').textContent=reason
  $('eloChange').hidden=!delta
  $('eloChange').textContent=delta?.replace(/^-/,'−')||''
  $('outcomeArt').innerHTML=state==='draw'?piece('w','k')+piece('b','k'):piece(game.side,'k')
  $('status').textContent=[title,reason,delta].filter(Boolean).join('. ')
}
function repaint(played,dragged){
  clearTimeout(replyTimer)
  if($('warning').querySelector('button')){ $('warning').hidden=true; $('warning').replaceChildren() }
  engine.cancel()
  tip=null
  dismissHint()
  board.reset(played,dragged)
  $('mode').textContent=game.rated?'Rated':'Practice'
  player('opponent',other(game.side),game.level)
  player('human',game.side,game.elo)
  $('undo').disabled=!game.canUndo
  $('hint').disabled=!!game.end||!game.myTurn
  $('resign').disabled=!!game.end
  renderOutcome()
  if(modal.open){
    if(view==='history') fillHistory()
    else if(game.end && view!=='settings') modal.close()
  }
  save()
  if(game.end)return
  if(!game.myTurn)requestReply()
  else if(!game.rated&&game.automatic)showHint()
}
function play(move,dragged=false){
  if(game.end)return
  const played=game.play(move)
  repaint(played,dragged)
}
function requestReply(){
  const start=performance.now()
  engine.analyse(game,false,move=>{
    replyTimer=setTimeout(()=>play(move),Math.max(0,690-(performance.now()-start)))
  },()=>{
    // Never substitute an arbitrary legal move when Stockfish fails.
    const note=$('opponent').querySelector('.turn')
    note.textContent='Computer paused'
    const w=$('warning')
    w.hidden=false
    w.textContent='Couldn’t load the chess engine. '
    w.append(button('Retry',()=>{ w.hidden=true; repaint() }))
  })
}
function dismissHint(){
  if(visible)engine.cancel()
  visible=false
  board.showArrow(null)
  $('advice').hidden=true
  $('response').hidden=true
  $('hint').setAttribute('aria-expanded','false')
  $('hint').setAttribute('aria-label','Hint')
  $('hint').title='Hint'
  $('hint').querySelector('span').textContent='Hint'
}
function showHint(){
  if(game.rated||game.end||!game.myTurn)return
  visible=true
  $('hint').setAttribute('aria-expanded','true')
  $('hint').setAttribute('aria-label','Hide hint')
  $('hint').title='Hide hint'
  $('hint').querySelector('span').textContent='Hide hint'
  $('advice').hidden=false
  $('move').textContent='Analysing…'
  $('reason').textContent=''
  if(tip)return displayTip()
  engine.analyse(game,true,(move,line)=>{
    tip={move,line}
    displayTip()
  },()=>{
    $('move').textContent='Hint unavailable'
    $('reason').textContent='Close this hint and try again.'
  })
}
function displayTip(){
  if(!visible||!tip)return
  const [title,explanation,reply]=advice(game,tip.move,tip.line)
  $('move').textContent=title
  $('reason').textContent=explanation
  $('response').hidden=!reply
  $('replyMove').textContent=reply?.title||''
  $('replyReason').textContent=reply?.reason||''
  board.showArrow(tip.move,reply?.move)
}
function button(label,fn,style=''){
  const b=document.createElement('button')
  b.textContent=label
  b.className=style
  b.onclick=fn
  return b
}
function openDialog(which,title,template){
  view=which
  $('title').textContent=title
  $('actions').replaceChildren()
  $('content').replaceChildren()
  if(template)$('content').append($(template).content.cloneNode(true))
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
}
function confirm(title,message,yes,fn,danger=false){
  openDialog('confirm',title)
  const p=document.createElement('p')
  p.textContent=message
  $('content').append(p)
  $('actions').append(button('Cancel',()=>modal.close()),button(yes,()=>{
    modal.close()
    fn()
  },danger?'primary danger':'primary'))
}
function assist(fn){
  if(!game.rated)return fn()
  confirm('Switch to practice?','This game will no longer affect your Elo.','Continue',()=>{
    game.rated=false
    $('mode').textContent='Practice'
    save()
    fn()
  })
}
$('close').onclick=()=>modal.close()
modal.onclick=e=>{
  if(e.target!==modal)return
  const r=modal.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()
}
$('hint').onclick=()=>visible?dismissHint():assist(showHint)
window.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!modal.open&&visible)dismissHint()
})
$('undo').onclick=()=>assist(()=>{game.undo();repaint()})
$('resign').onclick=()=>confirm('Resign?',game.rated?'You’ll lose this game and your Elo will drop.':'This ends your practice game.','Resign',()=>{
  game.finish(0)
  repaint()
},true)

function promote(moves){
  openDialog('promote','Promote pawn')
  const options=document.createElement('div')
  options.className='promote'
  for(const type of ['q','r','b','n']){
    const b=button('',()=>{modal.close();play(moves.find(m=>m.promotion===type))})
    b.setAttribute('aria-label',names[type])
    b.title=names[type]
    b.innerHTML=piece(game.side,type)
    options.append(b)
  }
  $('content').append(options)
}
function fillHistory(){
  const target=$('content')
  target.replaceChildren()
  if(game.end){
    const summary=document.createElement('p')
    summary.id='result'
    summary.textContent=[game.detail,game.end].filter(Boolean).join(' · ')
    target.append(summary)
  }
  if(!game.moves.length){
    if(!game.end)target.innerHTML='<p>No moves yet.</p>'
    return
  }
  const list=document.createElement('div')
  list.className='scroll'
  let rows=''
  for(let i=0;i<game.moves.length;i+=2){
    rows+='<tr><th scope="row">'+(i/2+1)+'.</th><td>'+game.moves[i].san+'</td><td>'+(game.moves[i+1]?.san||'')+'</td></tr>'
  }
  list.innerHTML='<table id="moves"><thead><tr><th></th><th>White</th><th>Black</th></tr></thead><tbody>'+rows+'</tbody></table>'
  target.append(list)
  list.scrollTop=list.scrollHeight
}
$('history').onclick=()=>{
  openDialog('history','Move history')
  fillHistory()
}
$('fresh').onclick=()=>{
  openDialog('start','New game','startOptions')
  for(const c of ['w','b']){
    const label=document.createElement('label')
    label.innerHTML='<input type="radio" name="side" value="'+c+'">'+piece(c,'k')+(c==='w'?'White':'Black')
    label.querySelector('input').checked=game.side===c
    $('sides').append(label)
  }
  const strength=$('strength')
  strength.add(new Option('Adaptive','0'))
  for(const rating of practiceLevels) strength.add(new Option('≈'+rating+' Elo',String(rating)))
  strength.value=String(game.fixed??0)
  const note=()=>{
    const rated=modal.querySelector('[name=kind]:checked').value==='rated'
    $('difficulty').hidden=rated
    $('gameNote').textContent=rated?'Your result updates your Elo. A hint or undo switches you to practice.':'Use hints and undo moves without changing your Elo.'
  }
  for(const radio of modal.querySelectorAll('[name=kind]')){
    radio.checked=game.rated===(radio.value==='rated')
    radio.onchange=note
  }
  note()
  if(game.canUndo){
    $('replace').hidden=false
    $('replace').textContent=game.rated?'Starting over counts as a rated loss.':'This will replace your current game.'
  }
  $('actions').append(button('Start game',()=>{
    const side=modal.querySelector('[name=side]:checked').value
    const rated=modal.querySelector('[name=kind]:checked').value==='rated'
    modal.close()
    if(game.rated&&game.canUndo)game.finish(0)
    game.reset(side,rated,Number(strength.value))
    repaint()
  },'primary wide'))
}
$('settings').onclick=()=>{
  openDialog('settings','Settings','preferences')
  for(const [id,[label,light,dark]] of Object.entries(themes)){
    const tile=document.createElement('label')
    tile.setAttribute('title',id==='green'?'Chess.com green':label)
    tile.innerHTML='<input type="radio" name="style" value="'+id+'"><span class="sample" style="--light:'+light+';--dark:'+dark+'">'+glyph('check')+'</span>'+label
    const radio=tile.querySelector('input')
    radio.checked=id===game.style
    radio.onchange=()=>{game.style=id;theme();save()}
    modal.querySelector('.styles').append(tile)
  }
  $('coords').checked=game.coordinates
  $('coords').onchange=e=>{game.coordinates=e.target.checked;theme();save()}
  $('automatic').checked=game.automatic
  $('automatic').onchange=e=>{
    game.automatic=e.target.checked
    save()
    if(!game.automatic)dismissHint()
    else if(!visible)showHint()
  }
  $('ratedStats').textContent=game.n+' rated game'+(game.n===1?'':'s')+' · '+(game.n<5?'Provisional Elo':'Estimated Elo')
  $('actions').append(button('Done',()=>modal.close(),'primary wide'))
}
theme()
repaint()
if(game.invalidSave)warn('The previous position couldn’t be restored. Your rating is unchanged.')
