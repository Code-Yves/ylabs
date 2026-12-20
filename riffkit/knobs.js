// Retain the native range for keyboard and assistive technology. Relative
// motion keeps the setting steady on touch-down anywhere on the dial.
export function verticalDial(input,defaultValue,snap=0){
  const dial=input.parentElement
  const cell=dial.closest('label')
  let drag,lastTap
  function set(value){
    const before=input.value
    input.value=snap?Math.round(value/snap)*snap:value
    if(before!==input.value)input.dispatchEvent(new Event('input',{bubbles:true}))
  }
  if(snap)input.addEventListener('keydown',e=>{
    const up=e.key==='ArrowUp'||e.key==='ArrowRight'
    if(!up&&e.key!=='ArrowDown'&&e.key!=='ArrowLeft')return
    e.preventDefault()
    const before=input.value,n=+before/snap
    set(snap*(up?Math.floor(n)+1:Math.ceil(n)-1))
    if(before!==input.value)input.dispatchEvent(new Event('change',{bubbles:true}))
  })
  dial.addEventListener('pointerdown',e=>{
    if(input.disabled||drag||!e.isPrimary||e.button!==0)return
    e.preventDefault()
    input.focus({preventScroll:true})
    drag={id:e.pointerId,y:e.clientY,x:e.clientX,value:+input.value,fine:e.shiftKey,moved:false}
    dial.setPointerCapture(e.pointerId)
    cell.classList.add('rk-dragging')
  })
  dial.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id)return
    const diff=drag.y-e.clientY
    if(!drag.moved&&Math.abs(diff)<2)return
    drag.moved=true
    set(drag.value+diff*((+input.max- +input.min)||100)/(drag.fine?500:135))
  })
  const end=e=>{
    if(e.pointerId!==drag?.id)return
    const initial=drag.value
    const tap=e.type==='pointerup'&&!drag.moved&&Math.abs(drag.x-e.clientX)<12
    if(tap&&lastTap&&e.timeStamp-lastTap<340){
      set(defaultValue());lastTap=null
    }else lastTap=tap?e.timeStamp:null
    drag=null
    cell.classList.remove('rk-dragging')
    if(+input.value!==initial)input.dispatchEvent(new Event('change',{bubbles:true}))
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])dial.addEventListener(event,end)
  dial.addEventListener('click',e=>e.preventDefault())
  dial.addEventListener('contextmenu',e=>e.preventDefault())
}

// Every continuous control shares the amp's gesture and scale. Native
// range input remains available to the keyboard and screen readers.
export function knob(slot,id,title,start,{min=0,max=100,step=1,snap=0,unit='%',reset=start,off=false,number=false,compact=false}={}){
  const host=document.getElementById(slot)
  const label=document.createElement('label')
  label.className='rk-cell'+(compact?' compact':'')
  label.htmlFor=id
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
    field.onkeydown=e=>{if(e.key==='Enter')field.blur()}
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
    if(field)field.value=input.value
    input.setAttribute('aria-valuetext',text)
  }
  input.addEventListener('input',input.repaint)
  input.repaint()
  verticalDial(input,()=>typeof reset==='function'?reset():reset,snap)
  return input
}
