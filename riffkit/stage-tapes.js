import {tapes} from './tape-store.js'
const picker=document.getElementById('songPicker')
const pane=document.createElement('section')
pane.id='recordings'
pane.innerHTML='<div><strong>My recordings</strong><button id="recordTape" title="Open Tapeout to record and trim a song">+ Add song</button></div><small>Audio only · Saved in this browser</small><div id="tapeRows"></div>'
picker.prepend(pane)
const list=pane.querySelector('#tapeRows'),parts=document.getElementById('parts')
let playing,source
function quiet(){
 if(playing){playing.pause();playing.removeAttribute('src');playing.load();playing=null}
 if(source)URL.revokeObjectURL(source)
 source=null
}
parts.addEventListener('close',quiet)
parts.addEventListener('click',e=>{if(!pane.contains(e.target))quietAndReset()},true)
function quietAndReset(){
 quiet()
 for(const node of list.querySelectorAll('details'))node.open=false
}
pane.querySelector('button').onclick=()=>{
 quiet()
 const dest=new URL('tapeout.html',location.href)
 dest.search=location.search
 location.assign(dest)
}
async function refresh(){
 try{
  const songs=await tapes('getAll')
  quiet();list.replaceChildren()
  for(const song of songs.sort((a,b)=>b.created-a.created)){
   const row=document.createElement('details')
   row.innerHTML='<summary><b></b><span></span></summary><audio controls preload="none"></audio><div><label><input type="checkbox"> Loop</label><button>Save WAV</button><button>Delete</button></div>'
   row.querySelector('b').textContent=song.title
   const seconds=Math.round(song.duration)
   row.querySelector('span').textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' · Play'
   const audio=row.querySelector('audio')
   row.ontoggle=()=>{
    if(!row.open){if(playing===audio)quiet();return}
    for(const other of list.querySelectorAll("details"))if(other!==row)other.open=false
    quiet();playing=audio;source=URL.createObjectURL(song.wav);audio.src=source
   }
   audio.onplay=()=>parts.dispatchEvent(new Event('tapeplay'))
   row.querySelector('input').onchange=e=>audio.loop=e.target.checked
   const [save,remove]=row.querySelectorAll('button')
   save.onclick=()=>{const a=document.createElement('a');a.download=song.title+'.wav';a.href=audio.src;a.click()}
   remove.onclick=async()=>{
    if(!confirm('Delete “'+song.title+'” from this browser?'))return
    try{await tapes('delete',song.id);await refresh()}catch{alert('Could not delete the recording.')}
   }
   const entry=document.createElement('article')
   entry.style.cssText='display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:start'
   remove.style.cssText='color:#ffac94;margin-top:8px'
   remove.setAttribute('aria-label','Delete '+song.title)
   entry.append(row,remove)
   list.append(entry)
  }
 }catch{list.textContent='Browser storage unavailable. You can still record and download WAV files.'}
}
refresh()
window.addEventListener('pageshow',e=>{if(e.persisted)refresh()})
