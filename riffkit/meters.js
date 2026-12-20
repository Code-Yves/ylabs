// Scale markings and the needle use the same pivot in SVG coordinates.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const point=(angle,r)=>{
  const a=angle*Math.PI/180
  return [(110+r*Math.sin(a)).toFixed(2),(117-r*Math.cos(a)).toFixed(2)]
}
// The face is calibrated in cents, with the centre band at ±3 cents.
export function gauge(el){
  const ticks=[]
  for(let n=-20;n<=20;n++){
    const angle=n*2.55,[x,y]=point(angle,105),[a,b]=point(angle,n%5?99:93)
    ticks.push('<line x1="'+x+'" y1="'+y+'" x2="'+a+'" y2="'+b+'" stroke-width="'+(n%5?.9:1.8)+'"/>')
    if(n%10===0){
      // Keep the endpoints clear of the note window on narrow screens.
      const [u,v]=Math.abs(n)===20?[n<0?24:196,63]:point(angle,82)
      ticks.push('<text x="'+u+'" y="'+v+'">'+(n>0?'+':'')+(n*2.5)+'</text>')
    }
  }
  const arc=(angle,r)=>'M'+point(-angle,r)+' A'+r+' '+r+' 0 0 1 '+point(angle,r)
  el.innerHTML='<svg viewBox="0 0 220 96" aria-hidden="true" focusable="false">'+
    '<defs><radialGradient id="ivory" cx="50%" cy="57%" r="68%">'+
    '<stop stop-color="#fff4d2"/><stop offset=".71" stop-color="#f1d299"/><stop offset="1" stop-color="#b09167"/></radialGradient></defs>'+
    '<rect width="220" height="96" rx="6" fill="url(#ivory)"/>'+
    '<path d="'+arc(51,109)+'" fill="none" stroke="#aa4b32" stroke-width="4"/>'+
    '<path d="'+arc(3.06,109)+'" fill="none" stroke="#258046" stroke-width="6"/>'+
    '<g stroke="#342c21" fill="#352713">'+ticks.join('')+
    '<text class="legend" x="24" y="79">FLAT</text><text class="legend" x="196" y="79">SHARP</text></g>'+
    '<g class="pointer"><path d="M113 118 L111 118 L111.3 8 L112.5 8 Z" fill="#37190244"/>'+
    '<path d="M111.4 118 L108.6 118 L109.35 6 L110.65 6 Z" fill="#b22314"/></g>'+
    '<circle cx="110" cy="118" r="33" fill="#382e24" stroke="#99734c"/>'+
    '<circle cx="110" cy="118" r="29" fill="#211d1a"/></svg>'
}
export function pointGauge(el,ratio){
  const pointer=el.querySelector('.pointer')
  pointer.style.transform='rotate('+(clamp(ratio||0,-1,1)*51)+'deg)'
  pointer.style.opacity=ratio==null?'.28':'1'
}

export function loopPosition(seconds,beat,bars){
  const n=bars*4
  const position=Math.max(0,seconds/beat)%n
  return {index:Math.floor(position),bar:1+Math.floor(position/4),beat:1+Math.floor(position%4),fraction:position/n}
}
export class LoopRail{
  constructor(root,title,readout){
    this.root=root;this.title=title;this.readout=readout
  }
  show(seconds,beat,bars=4,state='loop'){
    const {root}=this,n=bars*4
    if(this.bars!==bars){
      this.bars=bars;this.current=null
      root.replaceChildren(...Array.from({length:n},()=>document.createElement('i')))
    }
    const duration=(n*beat).toFixed(1).replace(/\.0$/,'')
    const label=state==='count'?'Count-in':state==='free'?'Free take':bars+'-bar loop'
    const title=label+(state==='free'?'':' · '+duration+' s')
    if(this.title.textContent!==title)this.title.textContent=title
    const pos=loopPosition(seconds??0,beat,bars),current=seconds==null?-1:pos.index
    const text=state==='free'?'Free time':state==='count'?(current<0?'':(current+1)+' of 4'):
      current<0?'':(bars>1?'Bar '+pos.bar+'/'+bars+' · ':'')+'Beat '+pos.beat+'/4'
    if(this.readout.textContent!==text)this.readout.textContent=text
    root.hidden=state==='free'
    if(root.hidden)return
    if(this.text!==text){root.setAttribute('aria-valuetext',text);this.text=text}
    const percent=Math.round(pos.fraction*100)
    if(percent!==this.percent){root.setAttribute('aria-valuenow',percent);this.percent=percent}
    // A single bright lens follows the audio clock. Change state only
    // on beat boundaries so the glow never depends on frame rate.
    if(this.current===current)return
    this.current=current
    for(let i=0;i<n;i++){
      const led=root.children[i],cls=i<current?'past':i===current?'lit':''
      if(led.className!==cls)led.className=cls
    }
  }
}

// An output timestamp measures the distance from audio rendering to
// presentation. It already includes device buffering. Never add it twice.
export function estimatedDelay(ctx,track,now=performance.now()){
  const reported=track?.getSettings?.().latency||0
  let output=(ctx.baseLatency||0)+(ctx.outputLatency||0)
  try{
    const stamp=ctx.getOutputTimestamp?.()
    if(stamp?.contextTime>0&&stamp.performanceTime>0&&Math.abs(now-stamp.performanceTime)<150){
      const lag=ctx.currentTime-stamp.contextTime-(now-stamp.performanceTime)/1000
      if(lag>=.001&&lag<.36)output=lag
    }
  }catch{}
  return clamp(output+reported,0,.4)
}

// Grade only attacks on the timing grid. Pitch has no effect on the lights.
export function timingLight(stat){
  if(!stat?.count)return {level:0,label:'Waiting for notes'}
  const ratio=stat.hits/stat.count
  const level=ratio>=.9?5:ratio>=.75?4:ratio>=.55?3:ratio>=.35?2:1
  return {level,label:['','Loose','Getting closer','Steady','Tight','Locked in'][level]}
}
