// Retain the native range for keyboard and assistive technology. Relative
// motion keeps the setting steady on touch-down anywhere on the dial.
export function verticalDial(input,defaultValue,snap=0,travel=135){
  const dial=input.parentElement
  const cell=dial.closest('.rk-cell')
  const precise=!snap&&+input.step===.1
  const read=cell.querySelector?.('.rk-reading')
  let drag,lastTap,timer,hint
  const change=()=>input.dispatchEvent(new Event('change',{bubbles:true}))
  function set(value){
    const before=input.value
    input.value=snap?Math.round(value/snap)*snap:+value.toFixed(5)
    if(before!==input.value)input.dispatchEvent(new Event('input',{bubbles:true}))
  }
  const editable=read&&!read.hidden
  if(editable){
    // Edit the number in place. Keep an uncommitted value out of the
    // real-time graph, and run one offline render when the edit commits.
    read.setAttribute('role','button');read.tabIndex=0
    read.setAttribute('aria-label','Edit '+input.getAttribute('aria-label').toLowerCase()+' · '+read.textContent)
    read.title='Tap to type a value'
    const edit=()=>{
      if(input.disabled||drag||cell.querySelector('.rk-entry'))return
      const field=document.createElement('input')
      Object.assign(field,{className:'rk-entry',type:'text',inputMode:+input.min<0?'text':precise?'decimal':'numeric',value:input.value,maxLength:7})
      field.setAttribute('aria-label',input.getAttribute('aria-label')+' value')
      let cancel=false
      field.enterKeyHint='done'
      field.onkeydown=e=>{
        e.stopPropagation()
        if(e.key==='Escape'||e.key==='Enter'){
          e.preventDefault();cancel=e.key==='Escape';field.returnFocus=true;field.blur()
        }
      }
      field.onblur=()=>{
        const before=input.value,text=field.value.trim().replace(',','.')
        field.remove()
        if(field.returnFocus)read.focus({preventScroll:true})
        if(cancel||input.disabled||!/^[-+]?([0-9]+\.?[0-9]*|\.[0-9]+)$/.test(text))return
        const value=+text
        set(Math.max(+input.min,Math.min(+input.max,value)))
        if(before!==input.value)change()
      }
      cell.append(field);field.focus();field.select()
    }
    read.addEventListener('click',e=>{e.preventDefault();edit()})
    read.addEventListener('keydown',e=>{
      if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();edit()}
    })
  }
  input.addEventListener?.('keydown',e=>{
    if(e.key==='Escape'&&drag){
      e.preventDefault();e.stopPropagation()
      const {id,initial}=drag
      set(initial)
      end({type:'cancel',pointerId:id})
      if(dial.hasPointerCapture?.(id))dial.releasePointerCapture(id)
      return
    }
    if(!snap&&!precise)return
    const up=e.key==='ArrowUp'||e.key==='ArrowRight'
    if(!up&&e.key!=='ArrowDown'&&e.key!=='ArrowLeft')return
    e.preventDefault()
    const before=input.value,n=+before/(snap||1)
    set(snap?snap*(up?Math.floor(n)+1:Math.ceil(n)-1):n+(up?1:-1)*(e.shiftKey?.1:1))
    if(before!==input.value)change()
  })
  dial.title='Drag vertically · Shift for fine control · Double-click to reset · Esc to cancel'
  input.setAttribute?.('aria-description',precise?'Drag vertically. Hold for fine control, or tap the value to type. Shift and arrows change by a tenth.':'Drag vertically. Hold for fine control. Double-tap to reset.')
  function show(){
    if(!hint)return
    hint.textContent=(drag.fine?'Fine · ':'')+(input.getAttribute('aria-valuetext')||input.value).split(',')[0]
  }
  function fine(){
    if(!drag||drag.fine)return
    drag.fine=true
    drag.moved=true
    drag.value=+input.value
    cell.classList.add('rk-fine')
    show()
  }
  dial.addEventListener('pointerdown',e=>{
    if(input.disabled||drag||!e.isPrimary||e.button!==0)return
    e.preventDefault()
    input.focus({preventScroll:true})
    drag={id:e.pointerId,y:e.clientY,x:e.clientX,value:+input.value,initial:+input.value,moved:false}
    dial.setPointerCapture(e.pointerId)
    cell.classList.add('rk-dragging')
    if(dial.ownerDocument){
      const rect=dial.getBoundingClientRect()
      hint=document.createElement('span')
      hint.className='rk-hint';hint.setAttribute('aria-hidden','true')
      hint.style.left=Math.min(window.innerWidth-57,Math.max(57,rect.left+rect.width/2))+'px'
      hint.style.top=(rect.top<39?rect.bottom+8:rect.top-35)+'px'
      ;(dial.closest('dialog')||document.body).append(hint)
      show()
    }
    if(e.shiftKey)fine()
    else if(travel===135||e.pointerType!=='mouse')timer=setTimeout(fine,350)
  })
  dial.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id)return
    const diff=drag.y-e.clientY
    if(e.shiftKey||Math.abs(e.clientX-drag.x)>32)fine()
    if(!drag.moved&&Math.abs(diff)<2)return
    clearTimeout(timer)
    drag.moved=true
    drag.y=e.clientY
    // Integrate motion so changing speeds and reversing at an end stop
    // never cause a jump. Keep sub-step motion until it adds to a tick.
    const min=+input.min||0,max=+input.max||100,range=max-min
    const distance=drag.fine?(precise?2000:500):travel
    drag.value=Math.max(min,Math.min(max,drag.value+diff*range/distance))
    const before=input.value
    set(precise&&!drag.fine?Math.round(drag.value):drag.value)
    if(before!==input.value)show()
  })
  const end=e=>{
    if(e.pointerId!==drag?.id)return
    clearTimeout(timer);hint?.remove();hint=null
    const initial=drag.initial
    const tap=e.type==='pointerup'&&!drag.moved&&Math.abs(drag.x-e.clientX)<12
    if(tap&&lastTap&&e.timeStamp-lastTap<340){
      set(defaultValue());lastTap=null
    }else lastTap=tap?e.timeStamp:null
    drag=null
    cell.classList.remove('rk-dragging','rk-fine')
    if(+input.value!==initial)change()
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])dial.addEventListener(event,end)
  dial.addEventListener('click',e=>e.preventDefault())
  dial.addEventListener('contextmenu',e=>e.preventDefault())
}

// Every continuous control shares the amp's gesture and scale. Native
// range input remains available to the keyboard and screen readers.
export function knob(slot,id,title,start,{min=0,max=100,step=1,snap=0,unit='%',reset=start,off=false,number=false,compact=false,travel=135}={}){
  const host=document.getElementById(slot)
  const label=document.createElement('div')
  label.className='rk-cell'+(compact?' compact':'')
  label.innerHTML='<span class="rk-key"></span><span class="rk-dial" title="Drag vertically. Double-tap to reset.">'+
    '<span class="rk-ticks"></span><span class="rk-sweep"></span><span class="rk-pot"></span><span class="rk-pointer"></span>'+
    '<input type="range" aria-orientation="vertical"></span><output class="rk-reading"></output>'
  const input=label.querySelector('input'),display=label.querySelector('output')
  label.firstElementChild.textContent=title
  input.setAttribute('aria-label',title)
  Object.assign(input,{id,min,max,step,value:start})
  display.setAttribute('for',id)
  host.replaceChildren(label)
  let field
  if(number){
    display.hidden=true
    const line=document.createElement('span')
    line.className='numericRead'
    field=document.createElement('input')
    Object.assign(field,{type:'number',min,max,step,inputMode:step<1?'decimal':'numeric',id:number})
    field.setAttribute('aria-label',title+' in BPM')
    line.append(field,' BPM');host.append(line)
    field.onfocus=()=>field.select()
    field.onkeydown=e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();field.value=input.value;field.blur()}
      else if(e.key==='Enter')field.blur()
    }
    field.onchange=()=>{
      if(field.value!=='')input.value=field.value
      field.value=input.value
      for(const type of ['input','change'])input.dispatchEvent(new Event(type,{bubbles:true}))
    }
    field.onblur=()=>{field.value=input.value}
  }
  input.repaint=()=>{
    const v=+input.value
    label.style.setProperty('--rk-angle',276*(v-min)/(max-min)+'deg')
    const text=off&&!v?'Off':(min<0&&v>0?'+':'')+v+unit
    display.textContent=text
    if(display.hasAttribute('role'))display.setAttribute('aria-label','Edit '+input.getAttribute('aria-label').toLowerCase()+' · '+text)
    if(field)field.value=input.value
    input.setAttribute('aria-valuetext',text)
  }
  input.addEventListener('input',input.repaint)
  input.repaint()
  verticalDial(input,()=>typeof reset==='function'?reset():reset,snap,travel)
  return input
}
