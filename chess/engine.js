import {searchPlan,Variations,selectLine} from './strength.js'

// Only one search can own a turn. Reuse an idle Stockfish instance, but
// terminate a search on undo, restart or manual dismissal of an unfinished hint.
export class Engine {
  cancel(){
    if(this.job) this.discard()
  }
  discard(){
    clearTimeout(this.job?.timer)
    this.worker?.terminate()
    this.worker=null
    this.job=null
  }
  analyse(game,hint,ready,failed){
    this.cancel()
    const valid=game.chess.moves({verbose:true})
    const settings=searchPlan(game,hint)
    const lines=new Variations(Math.min(settings.count,valid.length))
    const job=this.job={}
    const fail=()=>{
      if(this.job!==job) return
      this.discard()
      failed()
    }
    const pick=(best,ponder)=>{
      if(this.job!==job) return
      const line=selectLine(best,lines.complete,valid,settings,game.moves.length)
      const move=valid.find(m=>m.lan===line.move)
      if(!move) return fail()
      clearTimeout(job.timer)
      this.job=null
      // Sometimes Stockfish only returns the reply as a ponder move.
      const pv=hint&&line.pv.length===1&&ponder?[best,ponder]:line.pv
      ready(move,pv)
    }
    try{
      const cold=!this.worker
      const w=this.worker ||= new Worker(new URL('stockfish-17.1-lite-single-03e3232.js',import.meta.url))
      const launch=()=>{
        w.postMessage('setoption name MultiPV value '+lines.count)
        w.postMessage('position startpos'+(game.moves.length?' moves '+game.moves.map(m=>m.lan).join(' '):''))
        w.postMessage('go depth '+settings.depth+' movetime '+(hint?1700:1100))
      }
      w.onerror=fail
      w.onmessageerror=fail
      w.onmessage=({data})=>{
        if(this.job!==job||typeof data!=='string') return
        if(data==='uciok'){launch();return}
        if(data.startsWith('info depth '))lines.add(data)
        if(data.startsWith('bestmove ')){
          const [,best,tag,ponder]=data.trim().split(/\s+/)
          pick(best,tag==='ponder'?ponder:null)
        }
      }
      job.timer=setTimeout(fail,15000)
      if(cold) w.postMessage('uci')
      else launch()
    }catch{fail()}
  }
}
