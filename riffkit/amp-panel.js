// Keep the native picker for iPhone and keyboard access. Retired saved
// sounds are display-only, so they must not add phantom lights or stops.
const choices=select=>Array.from(select.options).filter(o=>!o.disabled&&!o.hidden)
export function presetPosition(select){
  const options=choices(select)
  return {count:options.length,position:options.findIndex(o=>o.selected)+1}
}
export function stepPreset(select,delta){
  if(select.disabled)return false
  const options=choices(select)
  if(options.length<2)return false
  const index=options.findIndex(o=>o.selected)
  const next=index<0?(delta<0?options.length-1:0):(index+delta+options.length)%options.length
  select.value=options[next].value
  select.dispatchEvent(new Event('input',{bubbles:true}))
  select.dispatchEvent(new Event('change',{bubbles:true}))
  return true
}
export function showLamps(strip,count,position){
  if(strip.childElementCount!==count){
    strip.replaceChildren(...Array.from({length:count},()=>document.createElement('i')))
  }
  for(let i=0;i<count;i++)strip.children[i].classList.toggle('lit',i+1===position)
}
export function installPresetKeys(selects){
  const refresh=[],status=document.createElement('div')
  status.className='presetAnnouncement'
  status.setAttribute('role','status')
  document.body.append(status)
  for(const select of selects){
    const name=select.getAttribute('aria-label')
    select.parentElement.classList.add('ampPreset')
    const strip=document.createElement('span'),keys=[]
    strip.className='ampLamps presetLamps'
    strip.setAttribute('aria-hidden','true')
    select.parentElement.append(strip)
    function paint(){
      const {count,position}=presetPosition(select)
      showLamps(strip,count,position)
      for(const key of keys)key.disabled=select.disabled||count<2
    }
    select.addEventListener('input',paint)
    select.addEventListener('change',paint)
    for(const delta of [-1,1]){
      const key=document.createElement('button')
      key.type='button'
      key.className='presetKey'
      key.title=(delta<0?'Previous ':'Next ')+name.toLowerCase()
      key.setAttribute('aria-label',key.title)
      key.setAttribute('aria-controls',select.id)
      key.onclick=()=>{
        if(!stepPreset(select,delta))return
        const {position,count}=presetPosition(select)
        status.textContent=name+', '+select.selectedOptions[0].textContent+', '+position+' of '+count
      }
      if(delta<0)select.before(key)
      else select.after(key)
      keys.push(key)
    }
    refresh.push(paint)
  }
  return ()=>refresh.forEach(fn=>fn())
}
