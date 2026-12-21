// The same style + beat slot is used in practice and in the riff editor.
// Favourites are device preferences. Never change a saved mix to mark one.
const storageKey='riffkit-beat-favourites'
export function beatFavourites(){
  let marked=new Set()
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey))
    if(Array.isArray(saved))marked=new Set(saved.filter(v=>typeof v==='string'))
  }catch{}
  const key=(name,beat)=>name+'/'+beat
  return {
    has:(name,beat)=>marked.has(key(name,beat)),
    toggle(name,beat){
      const id=key(name,beat),on=!marked.has(id)
      if(on)marked.add(id)
      else marked.delete(id)
      try{localStorage.setItem(storageKey,JSON.stringify([...marked]))}
      catch{return {on,persistent:false}}
      return {on,persistent:true}
    }
  }
}

export const holdMs=700
export function bindBeatHold(button,playingBeat,toggle,select){
  let press=null,block=false
  function finish(cancelled){
    if(!press)return
    clearTimeout(press.timer)
    block=cancelled||press.done
    press=null
    button.classList.remove('holdingBeat')
  }
  function commit(){
    if(!press||press.done)return
    press.done=true
    button.classList.remove('holdingBeat')
    if(playingBeat()===press.beat)toggle(press.beat)
  }
  button.addEventListener('pointerdown',e=>{
    if(press||!e.isPrimary||e.button!==0)return
    block=false
    const beat=playingBeat()
    if(beat==null&&!select)return
    press={beat,id:e.pointerId,x:e.clientX,y:e.clientY,start:e.timeStamp,timer:beat==null?null:setTimeout(commit,holdMs)}
    if(beat!=null)button.classList.add('holdingBeat')
    try{button.setPointerCapture(e.pointerId)}catch{}
  })
  button.addEventListener('pointermove',e=>{
    if(e.pointerId===press?.id&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>14)finish(true)
  })
  button.addEventListener('pointerup',e=>{
    if(e.pointerId!==press?.id)return
    if(press.beat!=null&&e.timeStamp-press.start>=holdMs)commit()
    const tap=select&&!press.done
    finish(false)
    // Handle the release even if a touch browser withholds its compatibility
    // click after hover or pointer capture. Consume only the matching click.
    if(tap){block=true;select()}
  })
  for(const kind of ['pointercancel','lostpointercapture']){
    button.addEventListener(kind,e=>{if(e.pointerId===press?.id)finish(true)})
  }
  button.addEventListener('contextmenu',e=>{if(press||block||playingBeat()!=null)e.preventDefault()})
  button.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey)return
    if(e.key===' '||e.key==='Enter')block=false
    if(e.repeat||e.key.toLowerCase()!=='f')return
    const beat=playingBeat()
    if(beat!=null){e.preventDefault();toggle(beat)}
  })
  // Touch browsers may emit a click on release, even after a long hold.
  button.addEventListener('click',e=>{
    if(block&&e.detail!==0){block=false;e.preventDefault();e.stopImmediatePropagation();return}
    block=false;select?.()
  },true)
  const cancel=()=>finish(true)
  window.addEventListener('blur',cancel)
  document.addEventListener('visibilitychange',cancel)
  return cancel
}
