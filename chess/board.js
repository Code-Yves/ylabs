import {piece} from './art.js'
import {square,coords,names} from './game.js'

export class Board {
  constructor(game,play,promote){
    this.game=game
    this.play=play
    this.promote=promote
    this.el=document.getElementById('board')
    this.arrow=document.getElementById('arrow')
    this.cells=Array.from({length:64},(_,i)=>{
      const cell=document.createElement('button')
      cell.tabIndex=-1
      cell.addEventListener('click',e=>{
        if(e.detail===0 || (!cell.classList.contains('own') && !this.drag)) this.choose(cell.dataset.q)
      })
      this.el.append(cell)
      return cell
    })
    this.el.onkeydown=e=>this.key(e)
    this.el.onpointerdown=e=>this.start(e)
    this.el.onpointermove=e=>this.moveDrag(e)
    this.el.onpointerup=e=>this.release(e)
    this.el.onlostpointercapture=e=>{if(this.drag?.id===e.pointerId)this.cleanup()}
    this.el.onpointercancel=()=>this.cleanup()
    window.addEventListener('blur',()=>this.cleanup())
    this.el.oncontextmenu=e=>e.preventDefault()
  }
  reset(played,dragged=false){
    this.cleanup()
    this.selected=null
    this.legal=this.game.myTurn&&!this.game.end?this.game.chess.moves({verbose:true}):[]
    this.checked=this.game.chess.inCheck()
    this.el.classList.toggle('no-coords',!this.game.coordinates)
    this.cells.forEach((cell,i)=>{
      const q=square(i,this.game.side)
      const p=this.game.chess.get(q)
      const key=q+(p?p.color+p.type:'')
      if(cell.dataset.key!==key){
        cell.dataset.q=q
        cell.dataset.key=key
        cell.innerHTML=(i%8?'':'<span class="rank">'+q[1]+'</span>')+
          (i<56?'':'<span class="file">'+q[0]+'</span>')+(p?piece(p.color,p.type):'')
        cell.setAttribute('aria-label',q+(p?(p.color==='w'?' white ':' black ')+names[p.type]:''))
      }
      cell.tabIndex=i===52?0:-1
    })
    this.paint()
    if(played&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
      if(!dragged) this.animate(played.from,played.to)
      const rank=played.from[1]
      if(played.isKingsideCastle()) this.animate('h'+rank,'f'+rank)
      if(played.isQueensideCastle()) this.animate('a'+rank,'d'+rank)
    }
  }
  animate(from,to){
    const [x,y]=coords(from,this.game.side),[a,b]=coords(to,this.game.side)
    const node=this.cells[8*b+a].querySelector('svg')
    if(node?.animate) node.animate([
      {transform:'translate('+(x-a)/.0089+'%,'+(y-b)/.0089+'%)',zIndex:3},
      {transform:'none',zIndex:3}
    ],{duration:185,easing:'cubic-bezier(.22,.72,.27,1)'})
  }
  paint(){
    const {chess,side,moves,myTurn,end}=this.game
    const last=moves.at(-1)
    const targets=new Set(this.legal.filter(m=>m.from===this.selected).map(m=>m.to))
    this.el.classList.toggle('selecting',!!this.selected)
    this.cells.forEach((cell,i)=>{
      const q=cell.dataset.q,p=chess.get(q)
      const classes=['sq']
      if((i+Math.floor(i/8))%2)classes.push('dark')
      if(p)classes.push('occupied')
      if(!end && myTurn && p?.color===side)classes.push('own')
      if(q===last?.from||q===last?.to)classes.push('last')
      if(targets.has(q))classes.push('target')
      if(q===this.selected)classes.push('selected')
      if(this.checked&&p?.type==='k'&&p.color===chess.turn())classes.push('check')
      cell.className=classes.join(' ')
      cell.setAttribute('aria-pressed',String(q===this.selected))
    })
  }
  showArrow(move,reply=null){
    this.arrow.toggleAttribute('hidden',!move)
    const [them,us]=this.arrow.children
    them.toggleAttribute('hidden',!reply)
    if(!move)return
    const side=this.game.side
    const draw=(group,m,alt)=>{
      const [x,y]=coords(m.from,side),[a,b]=coords(m.to,side)
      const dx=a-x,dy=b-y,distance=Math.hypot(dx,dy)*100
      let offset=0, end=distance-4
      if(alt && m.to===alt.to){
        // A capture and recapture meet on one square. Stop each arrowhead
        // just outside the centre and split overlapping paths into two lanes.
        const [u,v]=coords(alt.from,side)
        const dot=dx*(a-u)+dy*(b-v)
        const cross=dx*(b-v)-dy*(a-u)
        if(dot>0 && Math.abs(cross)<dot*.7) offset=group===us?15:-15
        end-=dot>0?18:11
      }
      group.setAttribute('transform','translate('+(100*x+50)+' '+(100*y+50)+') rotate('+Math.atan2(dy,dx)*180/Math.PI+') translate(0 '+offset+')')
      const [shaft,head]=group.children
      const length=group===us?32:29
      const start=18, finish=end-length+3
      shaft.setAttribute('d','M'+start+' 0H'+finish)
      if(group===them){
        const dashes=Math.max(2,Math.round((finish-start)/31)+1)
        const pitch=(finish-start)/(dashes-.56)
        shaft.style.strokeDasharray=(pitch*.44)+' '+(pitch*.56)
      }
      head.setAttribute('d','M'+end+' 0l-'+length+' -19v38Z')
    }
    draw(us,move,reply)
    if(reply)draw(them,reply,move)
  }
  choose(q,dragged=false){
    if(!this.game.myTurn||this.game.end)return
    const moves=this.legal.filter(m=>m.from===this.selected && m.to===q)
    if(moves.length>1)return this.promote(moves)
    if(moves.length===1)return this.play(moves[0],dragged)
    this.selected=q&&this.game.chess.get(q)?.color===this.game.side&&q!==this.selected?q:null
    this.paint()
  }
  key(e){
    const i=this.cells.indexOf(e.target)
    const dir={ArrowLeft:-1,ArrowRight:1,ArrowUp:-8,ArrowDown:8}[e.key]
    if(e.key==='Escape'){this.selected=null;this.paint();return}
    if(!dir||i<0)return
    e.preventDefault()
    if((dir===1&&i%8===7)||(dir===-1&&i%8===0)||!this.cells[i+dir])return
    for(const c of this.cells)c.tabIndex=-1
    this.cells[i+dir].tabIndex=0
    this.cells[i+dir].focus({preventScroll:true})
  }
  start(e){
    const cell=e.target.closest('.own')
    if(!cell||!e.isPrimary||e.button!==0||this.drag)return
    this.drag={cell,id:e.pointerId,x:e.clientX,y:e.clientY,toggle:this.selected===cell.dataset.q}
    cell.setPointerCapture(e.pointerId)
    this.selected=cell.dataset.q
    this.paint()
  }
  moveDrag(e){
    const d=this.drag
    if(!d||d.id!==e.pointerId)return
    if(!d.ghost){
      if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<6)return
      d.ghost=d.cell.querySelector('svg').cloneNode(true)
      d.ghost.id='ghost'
      d.ghost.style.width=d.cell.offsetWidth*(e.pointerType==='touch'?1.15:.89)+'px'
      d.cell.classList.add('dragged')
      document.body.classList.add('dragging')
      document.body.append(d.ghost)
    }
    d.ghost.style.left=e.clientX+'px'
    d.ghost.style.top=e.clientY+'px'
  }
  release(e){
    const d=this.drag
    if(!d||d.id!==e.pointerId)return
    const box=this.el.getBoundingClientRect()
    const x=Math.floor(8*(e.clientX-box.left)/box.width)
    const y=Math.floor(8*(e.clientY-box.top)/box.height)
    this.cleanup()
    const q=x>=0 && x<8 && y>=0 && y<8?square(8*y+x,this.game.side):null
    if(q!==d.cell.dataset.q) this.choose(q,true)
    else if(d.toggle&&!d.ghost){this.selected=null;this.paint()}
  }
  cleanup(){
    if(!this.drag)return
    this.drag.ghost?.remove()
    this.drag.cell.classList.remove('dragged')
    this.drag=null
    document.body.classList.remove('dragging')
  }
}
