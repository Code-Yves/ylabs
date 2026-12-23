import {letter,includedRiffs,toggleRiff} from './song.js?v=27'
import {reamp} from './reamp.js?v=26'

export const tints=['#ff774e','#ebc75e','#86d4af','#d2a3eb','#ed8e9c','#9ebdfb']
let player=null,revision=0,resetButton=null
export function stopRiff(){
  revision++
  if(player){
    player.onended=null
    try{player.stop()}catch{}
    player.disconnect()
    player=null
  }
  resetButton?.()
  resetButton=null
}
function wave(el,clip){
  const peaks=[]
  let max=.001
  for(let j=0;j<96;j++){
    const end=Math.floor((j+1)*clip.length/96)
    let peak=0
    for(let n=Math.floor(j*clip.length/96);n<end;n++)peak=Math.max(peak,Math.abs(clip[n]))
    max=Math.max(max,peak)
    peaks.push(peak)
  }
  const path=peaks.map((v,i)=>{
    const h=Math.max(1,Math.round(18*Math.sqrt(v/max)))
    return 'M'+(i*3+1)+' '+(20-h)+'v'+2*h
  }).join('')
  el.innerHTML='<svg viewBox="0 0 288 40" preserveAspectRatio="none"><path d="'+path+'" stroke="currentColor" stroke-width="2"/></svg>'
}

export function renderRiffs(host,{song,rate,settings},sound,icon,clock,changed=()=>{}){
  stopRiff()
  host.innerHTML='<div class="riffCount" role="status"></div><div class="riffList"></div><p class="riffError" role="alert" hidden></p>'
  const [info,list,error]=host.children,controls=[]
  const update=()=>{
    const n=includedRiffs(song).length
    info.textContent=n+' of '+song.groups.length+' included'+(n===1?' · Keep at least one riff':'')
    controls.forEach(({row,remove,g,title})=>{
      row.classList.toggle('removed',!!g.excluded)
      remove.disabled=!g.excluded&&n===1
      remove.innerHTML=g.excluded?icon('RotateCcw')+'Restore':icon('Trash2')+'Remove'
      remove.setAttribute('aria-label',(g.excluded?'Restore ':'Remove ')+title)
      remove.title=remove.disabled?'Keep at least one riff':g.excluded?'Restore to song':'Remove from song'
    })
  }
  song.groups.forEach((g,i)=>{
    const row=document.createElement('article'),title='Riff '+letter(i)
    row.className='riffRow'
    row.setAttribute('aria-label',title)
    row.style.setProperty('--tint',tints[i%tints.length])
    row.innerHTML='<button class="riffPlay" aria-pressed="false" aria-label="Play '+title+'">'+
      '<span class="riffIcon">'+icon('Play')+'</span><span class="riffName"><b>'+title+'</b><small>'+g.bars+(g.bars===1?' bar':' bars')+' · '+g.takes.length+(g.takes.length===1?' take':' takes')+'</small></span>'+
      '<span class="riffWave" aria-hidden="true"></span></button>'+
      '<span class="select"><select aria-label="'+title+' take"></select>'+icon('ChevronDown')+'</span><button class="plain removeRiff"></button>'
    const select=row.querySelector('select'),play=row.querySelector('.riffPlay')
    if(g.name)row.querySelector('.riffName b').textContent=title+' · '+g.name
    const image=row.querySelector('.riffWave'),symbol=row.querySelector('.riffIcon'),remove=row.querySelector('.removeRiff')
    g.takes.forEach((t,j)=>select.add(new Option('Take '+(j+1)+' · '+clock(t.start)+(j===g.best&&g.takes.length>1?' · Auto pick':''),j)))
    select.value=g.choice
    if(g.takes.length===1){
      const label=document.createElement('span')
      label.className='oneTake'
      label.textContent=g.name?Math.round(g.originalBpm)+' BPM original':'Recorded at '+clock(g.takes[0].start)
      select.parentNode.replaceWith(label)
    }
    const clip=()=>{
      const first=Math.max(0,Math.round(g.takes[g.choice].start*rate))
      return song.source.subarray(first,first+Math.round(g.bars*240/song.bpm*rate))
    }
    select.onchange=()=>{stopRiff();g.choice=+select.value;wave(image,clip());changed()}
    play.onclick=async()=>{
      const same=play.getAttribute('aria-pressed')==='true'
      stopRiff()
      error.hidden=true
      if(same)return
      const request=revision
      play.setAttribute('aria-pressed',true)
      play.setAttribute('aria-label','Stop '+title)
      symbol.innerHTML=icon('Square')
      resetButton=()=>{
        play.setAttribute('aria-pressed',false)
        play.setAttribute('aria-label','Play '+title)
        symbol.innerHTML=icon('Play')
        image.classList.remove('sounding')
      }
      try{
        const ctx=await sound.wake(),t=g.takes[g.choice]
        if(request!==revision)return
        const gain=Math.min(.82/Math.max(t.peak,.0001),.16/(t.rms+.0001))
        const {amp,drive,depth,body,clarity,compression,reverb}=settings
        const rows=await reamp({raw:clip().slice(),rate,gain,amp,drive,depth,body,clarity,compression,reverb})
        if(request!==revision||!row.isConnected)return
        player=ctx.createBufferSource()
        player.buffer=sound.buffer(rows,rate);player.loop=true
        player.connect(sound.out)
        player.onended=stopRiff
        image.style.setProperty('--duration',player.buffer.duration+'s')
        image.classList.add('sounding')
        player.start()
      }catch{
        if(request!==revision)return
        stopRiff()
        error.textContent='Could not play this take. Choose another take or try again.'
        error.hidden=false
      }
    }
    remove.onclick=()=>{stopRiff();if(toggleRiff(song,i)){update();changed()}}
    wave(image,clip())
    controls.push({row,remove,g,title})
    list.append(row)
  })
  update()
}
