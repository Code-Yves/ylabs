import {MAX_SONG,duration,includedRiffs,letter} from './song.js?v=56'

const partNames=['Intro','Verse','Chorus','Bridge','Breakdown','Interlude','Solo','Outro']
function widthFor(song,part,id){
  const bars=song.groups[id].bars
  return ['Intro','Outro'].includes(part)?Math.min(2,bars):bars
}
export function allowedLoops(song,index){
  const s=song.sections[index]
  const remaining=(MAX_SONG-duration(song))*song.bpm/240
  return Math.max(1,Math.min(256,s.loops+Math.floor((remaining+.00001)/s.width)))
}

// Immutable edit lists keep undo small. The source audio and takes are shared.
export function editSections(song,action){
  const {type,index,value}=action
  const sections=song.sections.map(s=>({...s}))
  const item=sections[index]
  if(type==='move'&&item&&sections[value]){
    sections.splice(index,1)
    sections.splice(value,0,item)
  }else if(type==='duplicate'&&item){
    sections.splice(index+1,0,{...item})
  }else if(type==='append'&&includedRiffs(song).includes(value)){
    sections.push({part:'Verse',riff:value,width:song.groups[value].bars,loops:1})
  }else if(type==='drop'&&item&&sections.length>1){
    sections.splice(index,1)
  }else if(type==='loops'&&item&&Number.isInteger(value)&&value>=1&&value<=allowedLoops(song,index)){
    item.loops=value
  }else if(type==='riff'&&item&&includedRiffs(song).includes(value)){
    item.riff=value
    item.width=widthFor(song,item.part,value)
  }else if(type==='add'&&partNames.includes(value)){
    const riff=sections.at(-1).riff
    sections.push({part:value,riff,width:widthFor(song,value,riff),loops:1})
  }else throw Error('Keep at least one section and stay within three minutes.')
  // Preserve the slots of hidden sections without letting old order fields
  // override the visible order on the next riff exclusion or restoration.
  const ordered=sections.slice()
  const hiddenParts=(song.hiddenParts||[]).map(s=>({...s})).sort((a,b)=>a.order-b.order)
  for(const item of hiddenParts)ordered.splice(item.order??ordered.length,0,item)
  ordered.forEach((s,i)=>s.order=i)
  const updated={...song,sections,hiddenParts}
  if(duration(updated)>MAX_SONG+.00001)throw Error('Over three minutes. Reduce the number of repeats first.')
  return updated
}

function sameArrangement(a,b){
  // Slot numbers are rebuilt after edits. Only the musical order matters.
  return a.groups.length===b.groups.length&&(a.transitions||'smooth')===(b.transitions||'smooth')&&
    a.sections.length===b.sections.length&&a.sections.every((s,i)=>{
      const t=b.sections[i]
      return s.part===t.part&&s.riff===t.riff&&s.width===t.width&&s.loops===t.loops
    })
}

// Keep uncommitted cards separate from playback. Never put PCM in the undo stack.
// Added library clips extend the source, so undo only needs its previous length.
export class ArrangementDraft{
  constructor(){this.reset()}
  reset(){this.history=[];this.commit()}
  commit(){this.pending=null;this.checkpoint=null}
  cancel(){
    if(this.checkpoint)this.history=this.checkpoint
    this.commit()
  }
  edit(base,action){
    const old=this.pending||base,undo=action.type==='undo'
    let next
    if(undo){
      const last=this.history.at(-1)
      if(!last)return
      const {sections,hiddenParts,transitions,sourceEnd,groupCount,barCount}=last
      next={...old,sections,hiddenParts,transitions}
      if(sourceEnd!=null){
        next.source=old.source.slice(0,sourceEnd)
        next.groups=old.groups.slice(0,groupCount)
        next.barCount=barCount
      }
    }else{
      next=action.type==='transitions'?{...old,transitions:action.value}:action.updated||editSections(old,action)
      if(sameArrangement(old,next))return
    }
    this.checkpoint??=this.history.slice()
    if(undo)this.history.pop()
    else{
      const entry={sections:old.sections,hiddenParts:old.hiddenParts,transitions:old.transitions}
      if(next.source!==old.source)Object.assign(entry,{sourceEnd:old.source.length,groupCount:old.groups.length,barCount:old.barCount})
      this.history.push(entry)
      if(this.history.length>25)this.history.shift()
    }
    if(sameArrangement(base,next))this.cancel()
    else this.pending=next
  }
}

function picker(title,entries,chosen){
  const box=document.createElement('label'),label=document.createElement('span')
  const select=document.createElement('select')
  box.className='sectionPick'
  select.setAttribute('aria-label',title)
  for(const [id,name] of entries)select.add(new Option(name,id))
  select.value=chosen
  label.textContent=select.selectedOptions[0]?.textContent
  label.setAttribute('aria-hidden','true')
  box.append(label,select)
  return box
}

// Attach to the title only. Pickers and the remove button own their touches.
// Movement starts immediately with a mouse or after a short hold on touch.
function bindDrag(button,card,index,root,edit,play){
  let drag,held=false,frame
  const start=()=>{
    if(!drag||drag.scroll||drag.copy)return
    held=true
    const r=card.getBoundingClientRect()
    const copy=drag.copy=card.cloneNode(true)
    copy.classList.add('sectionGhost')
    copy.setAttribute('aria-hidden','true')
    copy.inert=true
    Object.assign(copy.style,{width:r.width+'px',height:r.height+'px'})
    drag.offsetX=drag.x0-r.left;drag.offsetY=drag.y0-r.top
    document.body.append(copy)
    card.classList.add('moving')
    draw()
  }
  function draw(){
    const d=drag
    if(!d?.copy)return
    if(!card.isConnected||root.inert){end({pointerId:d.id});return}
    const y=d.y
    if(y<54||y>innerHeight-54)window.scrollBy(0,y<54?-8:8)
    d.copy.style.transform='translate3d('+(d.x-d.offsetX)+'px,'+(y-d.offsetY)+'px,0) rotate(-2deg)'
    let best=Infinity,target=-1
    const area=root.getBoundingClientRect()
    if(d.x>=area.left-16&&d.x<=area.right+16&&y>=area.top-22&&y<=area.bottom+22){
      Array.from(root.children).forEach((el,i)=>{
        const r=el.getBoundingClientRect(),score=(r.left+r.width/2-d.x)**2+(r.top+r.height/2-y)**2
        if(score<best){target=i;best=score}
      })
    }
    if(d.target!==target){
      root.children[d.target]?.classList.remove('dropLeft','dropRight')
      d.target=target
      if(target!==index)root.children[target]?.classList.add(target<index?'dropLeft':'dropRight')
    }
    frame=requestAnimationFrame(draw)
  }
  function end(event){
    if(!drag||event.pointerId!==drag.id)return
    const d=drag
    if(event.type==='pointerup'&&d.copy){
      d.x=event.clientX;d.y=event.clientY
      cancelAnimationFrame(frame);draw()
    }
    drag=null;clearTimeout(d.timer);cancelAnimationFrame(frame)
    d.copy?.remove()
    card.classList.remove('moving')
    root.children[d.target]?.classList.remove('dropLeft','dropRight')
    if(event.type==='pointerup'&&d.copy&&d.target>=0&&d.target!==index)edit({type:'move',index,value:d.target})
    if(button.hasPointerCapture(d.id))button.releasePointerCapture(d.id)
  }
  button.oncontextmenu=e=>e.preventDefault()
  button.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||drag)return
    held=false
    button.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x0:e.clientX,y0:e.clientY,x:e.clientX,y:e.clientY,target:index,scrollY:window.scrollY}
    drag.timer=setTimeout(start,260)
  }
  button.onpointermove=e=>{
    if(e.pointerId!==drag?.id)return
    const d=drag
    d.x=e.clientX;d.y=e.clientY
    if(!d.copy&&Math.hypot(d.x-d.x0,d.y-d.y0)>7){
      if(e.pointerType==='touch'&&Math.abs(d.y-d.y0)>Math.abs(d.x-d.x0)){
        held=d.scroll=true;clearTimeout(d.timer)
      }else start()
    }
    if(d.scroll)window.scrollTo(0,d.scrollY+d.y0-d.y)
  }
  button.onpointerup=button.onpointercancel=button.onlostpointercapture=end
  button.onclick=e=>{if(!held||!e.detail)play(index);held=false}
  button.onkeydown=e=>{
    if(e.key==='Escape'&&drag){end({pointerId:drag.id});return}
    if(!e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key))return
    e.preventDefault()
    const value=index+(e.key==='ArrowLeft'?-1:1)
    if(root.children[value])edit({type:'move',index,value})
  }
}

export function drawArrangement(root,song,{edit,play,tints,icon,pending=false}){
  const label=i=>song.groups[i].name||'Riff '+letter(i)
  const riffs=includedRiffs(song).map(i=>[i,label(i)])
  const add=document.getElementById('addSection')
  add.replaceChildren(new Option('Add section',''),...partNames.map(s=>new Option(s,s)))
  add.options[0].disabled=true
  add.onchange=()=>{const value=add.value;add.value='';if(value)edit({type:'add',value})}
  song.sections.forEach((s,i)=>{
    const card=document.createElement('div'),title=document.createElement('button')
    const remove=document.createElement('button'),bottom=document.createElement('div')
    const name=s.part+' '+(i+1)
    card.className='part';card.style.setProperty('--tint',tints[s.riff%tints.length])
    title.className='sectionTitle'
    const riff=document.createElement('span')
    riff.className='sectionRiff';riff.textContent=label(s.riff)
    title.type='button';title.append(s.part,riff)
    title.title=label(s.riff)+(pending?' · Apply to play':' · Play section')+' · Drag to move'
    title.setAttribute('aria-label',(pending?'Pending ':'Play ')+name+', '+label(s.riff)+', × '+s.loops)
    title.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight')
    bindDrag(title,card,i,root,edit,play)
    remove.className='removeSection';remove.type='button';remove.innerHTML=icon('X')
    remove.setAttribute('aria-label','Remove '+name);remove.hidden=song.sections.length===1
    remove.onclick=()=>edit({type:'drop',index:i})
    const first=picker('Riff for '+name,riffs,s.riff)
    const count=picker('Repeats for '+name,Array.from({length:Math.min(allowedLoops(song,i),Math.max(8,s.loops))},(_,j)=>[j+1,'× '+(j+1)]),s.loops)
    first.onchange=e=>edit({type:'riff',index:i,value:+e.target.value})
    count.onchange=e=>edit({type:'loops',index:i,value:+e.target.value})
    bottom.className='sectionChoices'
    first.querySelector('span').textContent='Riff '+letter(s.riff)
    first.title='Change riff · '+label(s.riff)
    const copy=document.createElement('button')
    copy.type='button';copy.className='duplicateSection';copy.title='Duplicate section'
    copy.setAttribute('aria-label','Duplicate '+name)
    copy.innerHTML='<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1"/></svg>'
    copy.onclick=()=>edit({type:'duplicate',index:i})
    bottom.append(first,count,copy,remove)
    card.append(title,bottom)
    root.append(card)
  })
}
