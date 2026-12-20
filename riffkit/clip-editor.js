import {barRange,barLabel} from './bar-cut.js?v=22'
const $=id=>document.getElementById(id)
const seconds=(n,rate)=>Number((n/rate).toFixed(2))+' s'
const round=(x,a,b)=>Math.max(a,Math.min(b,Math.round(x)))

// Both ranges address the original clean source. No destructive edits.
export function trimRange(t,grid){
  const rate=t.rate,n=(t.fullRiff||t).raw.length,bar=240*rate/grid.bpm
  const first=t.barCut?round((t.barCut.start-grid.start)/bar,0,grid.bars-1):0
  const whole=[first,t.barCut?Math.min(grid.bars,first+t.barCut.bars):grid.bars]
  const free=t.timeCut?[t.timeCut.start,t.timeCut.start+t.timeCut.frames]:[0,n]
  let snapped=t.snapBars!==false
  let sync=!!(t.barCut||t.timeCut)
  return {
    get snap(){return snapped},
    set snap(on){
      if(on===snapped)return
      // Carry a selected passage across to the other ruler, but don't
      // round away free edits just because the user toggled twice.
      if(sync&&on){
        whole[0]=round((free[0]-grid.start)/bar,0,grid.bars-1)
        whole[1]=round((free[1]-grid.start)/bar,whole[0]+1,grid.bars)
      }else if(sync){
        const cut=this.cut,min=Math.min(n,Math.round(.1*rate))
        free[0]=round(cut.start,0,n-min)
        free[1]=round(cut.start+cut.frames,free[0]+min,n)
      }
      snapped=on;sync=false
    },
    get edges(){return this.snap?whole:free},
    get step(){return this.snap?1:Math.round(rate*.05)},
    get min(){return this.snap?1:Math.min(n,Math.round(.1*rate))},
    get max(){return this.snap?grid.bars:n},
    get cut(){
      if(this.snap)return barRange(grid,rate,...whole)
      return free[0]===0&&free[1]===n?null:{start:free[0],frames:free[1]-free[0]}
    },
    move(i,value){
      const pair=this.edges
      const edge=i?round(value,pair[0]+this.min,this.max):round(value,0,pair[1]-this.min)
      if(edge!==pair[i])sync=true
      pair[i]=edge
    },
    full(){
      snapped=sync=false
      whole[0]=free[0]=0;whole[1]=grid.bars;free[1]=n
    }
  }
}

const handles=['start','end'].map((name,i)=>
  '<div class="clipEdge" id="edge'+i+'" role="slider" tabindex="0" aria-label="Clip '+name+'"></div>').join('')
export const clipMarkup=
  '<div id="clipTools">'+
  '<div id="clipWave"><canvas aria-hidden="true"></canvas><div class="clipSpan"></div>'+handles+'</div>'+
  '<div class="trimBar">'+
  '<button type="button" class="driveSwitch" id="barSnap" role="switch" aria-checked="true" aria-label="Snap to bars" aria-describedby="snapInfo"><span>Snap<span class="snapLong"> to bars</span></span></button>'+
  '<small id="snapInfo"></small>'+
  '<button class="plain" id="fullRiff" type="button" aria-label="Restore full riff" title="Full riff"><span>Full<span class="snapLong"> riff</span></span></button></div></div>'

function draw(wave,raw,grid,snap){
  const cv=wave.querySelector('canvas'),ctx=cv.getContext('2d')
  const width=wave.clientWidth,height=wave.clientHeight,scale=Math.min(3,window.devicePixelRatio||1)
  cv.width=Math.round(width*scale);cv.height=Math.round(height*scale)
  ctx.scale(scale,scale)
  const a=snap?grid.start:0,n=snap?grid.frames:raw.length
  let peak=.00001
  const values=[]
  for(let x=0;x<width;x+=2){
    const start=Math.max(0,a+Math.floor(x*n/width)),end=Math.min(a+Math.floor((x+2)*n/width),raw.length)
    let v=0
    for(let j=start;j<end;j+=Math.max(1,Math.floor((end-start)/480)))v=Math.max(v,Math.abs(raw[j]))
    values.push(v);peak=Math.max(peak,v)
  }
  ctx.fillStyle='#ff8046'
  values.forEach((v,i)=>{
    const h=Math.max(.7,Math.sqrt(v/peak)*height*.41)
    ctx.fillRect(i*2,height/2-h,1.35,h*2)
  })
  if(snap){
    ctx.fillStyle='#fff8'
    for(let k=1;k<grid.bars;k++)ctx.fillRect(k*width/grid.bars,0,1,height)
  }
}

export function clipEditor(take,grid,change){
  const range=trimRange(take,grid),raw=(take.fullRiff||take).raw,rate=take.rate
  if(!take.barCut&&!take.timeCut)range.full()
  const wave=$('clipWave'),snap=$('barSnap'),handles=[$('edge0'),$('edge1')]
  wave.querySelector('.clipSpan').before($('seek'))
  let drag
  function redraw(){draw(wave,raw,grid,range.snap)}
  function paint(redrawWave=false){
    const {snap:on,cut,edges,max,min}=range
    snap.setAttribute('aria-checked',on)
    $('snapInfo').textContent=(!cut?'Full riff':on?barLabel(cut.bars):'Free trim')+' · '+seconds(cut?.frames||raw.length,rate)
    if(redrawWave)redraw()
    handles.forEach((h,i)=>{
      const value=edges[i],lo=i?edges[0]+min:0,hi=i?max:edges[1]-min
      const label=on?'Bar '+(value+(i?0:1)):seconds(value,rate)
      wave.style.setProperty(i?'--right':'--left',100*value/max+'%')
      h.setAttribute('aria-valuetext',label)
      for(const [key,val] of [['min',lo],['max',hi],['now',value]]){
        h.setAttribute('aria-value'+key,on?val+(i?0:1):Number((val/rate).toFixed(3)))
      }
    })
  }
  function move(i,value){
    const old=range.edges[i]
    range.move(i,value)
    if(old!==range.edges[i])paint()
  }
  handles.forEach((h,i)=>{
    const nudge=delta=>move(i,range.edges[i]+delta*range.step)
    h.onkeydown=e=>{
      const delta={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key]
      if(!delta&&e.key!=='Home'&&e.key!=='End')return
      e.preventDefault()
      if(delta)nudge(delta)
      else move(i,e.key==='Home'?0:range.max)
      change(range.cut)
    }
  })
  wave.onpointerdown=e=>{
    const i=handles.indexOf(e.target)
    if(i<0||drag||!e.isPrimary||e.button!==0)return
    e.preventDefault()
    drag={pointer:e.pointerId,i,x:e.clientX,value:range.edges[i],width:wave.clientWidth}
    wave.classList.add('dragging')
    wave.setPointerCapture(e.pointerId)
    handles[i].focus({preventScroll:true})
  }
  wave.onpointermove=e=>{
    if(drag?.pointer===e.pointerId)move(drag.i,drag.value+(e.clientX-drag.x)*range.max/drag.width)
  }
  wave.onlostpointercapture=wave.onpointercancel=wave.onpointerup=e=>{
    if(drag?.pointer!==e.pointerId)return
    drag=null
    wave.classList.remove('dragging')
    change(range.cut)
  }
  snap.onclick=()=>{range.snap=!range.snap;paint(true);change(range.cut)}
  $('fullRiff').onclick=()=>{range.full();paint(true);change(range.cut)}
  window.addEventListener('resize',redraw)
  paint(true)
  return {close(){window.removeEventListener('resize',redraw)}}
}
