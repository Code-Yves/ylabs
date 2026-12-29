import {pitchName,mod} from './stage-chart.js?v=29'
const C=['#ff8158','#ffcb62','#79e1b5','#76c8ff','#ba9cfa','#fa96b9']
const orange='#ff6a32',cream='#fff2d3'

// AudioContext.currentTime advances in blocks. Move continuously between
// blocks using the display timestamp, gently locking the phase to the audio.
// This clock is visual only. Picking and playback use the original clock.
export class MotionClock{
  position(player,stamp){
    if(!player.playing||player.ctx.state!=='running'){
      this.last=null
      return player.position()
    }
    const {request,period,zero}=player
    if(stamp==null)return this.last!=null&&this.request===request?this.beat:player.position()
    const raw=player.ctx.currentTime-(player.delay||0)
    const elapsed=(stamp-this.last)/1000
    const fresh=this.last==null||this.request!==request
    let next=raw
    if(fresh){
      // Hold the selected cue while the audio hardware starts up.
      this.floor=player.waitCount?-Infinity:player.frozen
      this.previous=null
    }else if(elapsed>=0&&elapsed<.16){
      // A tempo change is queued ahead of the audible playhead. Both
      // timelines meet at the beat where the new sources start.
      if(this.period!==period){
        const pivot=(zero-this.zero)/(this.period-period)
        this.previous={zero:this.zero,period:this.period,until:zero+pivot*period}
      }
      const predicted=this.phase+elapsed
      const error=raw-predicted
      if(Math.abs(error)<.095){
        const limit=elapsed*.045
        next=predicted+Math.max(-limit,Math.min(limit,error*elapsed/.20))
      }
    }
    this.request=request
    this.last=stamp
    this.phase=next
    this.zero=zero
    this.period=period
    if(this.previous&&next>=this.previous.until)this.previous=null
    const active=this.previous||this
    this.beat=Math.max(this.floor,(next-active.zero)/active.period)
    return this.beat
  }
}

// Each view is a different projection of exactly the same beat coordinate.
// Cache the stationary strings and rails at display resolution.
export class Board{
  constructor(canvas){
    this.canvas=canvas;this.base=document.createElement('canvas')
    this.base.setAttribute('aria-hidden','true')
    this.base.style.pointerEvents='none'
    canvas.before(this.base)
    canvas.style.willChange='transform'
    this.ctx=canvas.getContext('2d');this.static=this.base.getContext('2d')
  }
  resize(tab,tuning){
    const box=this.canvas.getBoundingClientRect()
    this.w=box.width;this.h=box.height;this.tab=tab
    this.focus=document.body.classList.contains("focusMode")
    if(!this.w||!this.h)return
    const w=this.w,h=this.h
    this.scale=Math.min(1.68,w/1440,h/508)
    this.pixel=Math.min(devicePixelRatio||1,2,Math.sqrt(4900000/(w*h)))
    this.labels=tuning.map(pitchName)
    if(this.labels[5]===this.labels[0]||this.labels[5]==='E')this.labels[5]=this.labels[5].toLowerCase()
    this.layer(this.static,this.pixel)
    this.layer(this.ctx,Math.min(this.pixel,Math.sqrt(2400000/(w*h))))
    this.g=this.static
    if(tab)this.table();else this.stage()
    this.g=this.ctx
  }
  layer(ctx,pixel){
    const {w,h}=this
    ctx.canvas.width=Math.round(w*pixel)
    ctx.canvas.height=Math.round(h*pixel)
    ctx.setTransform(ctx.canvas.width/w,0,0,ctx.canvas.height/h,0,0)
    ctx.textAlign='center';ctx.textBaseline='middle'
  }
  line(x,y,u,v,col,weight=1){
    const g=this.g
    g.strokeStyle=col;g.lineWidth=weight;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke()
  }
  rect(x,y,w,h,r,c,b,l=1){
    const g=this.g
    g.beginPath()
    if(g.roundRect)g.roundRect(x,y,w,h,r);else g.rect(x,y,w,h)
    if(c){g.fillStyle=c;g.fill()}
    if(b){g.strokeStyle=b;g.lineWidth=l;g.stroke()}
  }
  fill(points,c){
    const g=this.g;g.fillStyle=c;g.beginPath()
    for(const [x,y] of points)g.lineTo(x,y)
    g.closePath();g.fill()
  }
  text(s,x,y,size,c){
    const g=this.g
    g.font='700 '+size+'px Space, DM, sans-serif'
    g.fillStyle=c;g.fillText(s,x,y)
  }
  glow(x,y,w,h,c){
    const g=this.g;g.save();g.translate(x,y);g.scale(w,h)
    const r=g.createRadialGradient(0,0,0,0,0,1)
    r.addColorStop(0,c);r.addColorStop(1,c.slice(0,7)+'00')
    g.fillStyle=r;g.fillRect(-1,-1,2,2);g.restore()
  }
  // A fixed vanishing point keeps the active note over its string at
  // every aspect ratio, including tall MacBook and ultrawide displays.
  lane(s,y){return this.w*(.5+(s-2.5)*(.042+.080*y/this.h))}
  level(offset){return this.h*(.785-.51*offset/(1+.30*offset))}
  stage(){
    const {w,h,g,scale:k}=this
    this.hit=this.level(0)
    const lane=(s,y)=>this.lane(s,y)
    const path=(a,b,y=0,end=h)=>[[lane(a,y),y],[lane(b,y),y],[lane(b,end),end],[lane(a,end),end]]
    const ramp=g.createLinearGradient(0,0,0,h)
    ramp.addColorStop(0,'#100e0d');ramp.addColorStop(.69,'#211c1a');ramp.addColorStop(1,'#0b0a0a')
    this.fill(path(-.5,5.5),ramp)
    for(let s=0;s<6;s++){
      this.fill(path(s-.5,s+.5),s%2?'#ffffff05':'#0000001c')
      if(s<5)this.line(lane(s+.5,0),0,lane(s+.5,h),h,'#84736246',1.4*k)
    }
    this.fill(path(-.5,5.5,this.hit),'#0a0909ed')
    for(const n of [-.5,5.5]){
      const sign=n<0?-1:1
      for(const [offset,c,b] of [[5,'#0c0b0a',13],[5,'#9d897c',2.4],[2,'#231c17',3],[0,orange,2]]){
        this.line(lane(n,0)+sign*offset*k,0,lane(n,h)+sign*offset*k,h,c,b*k)
      }
    }
    for(let s=0;s<6;s++){
      const thickness=3.5-s*.48,x=lane(s,this.hit)
      for(const [col,weight] of [['#050504',thickness+3],['#afa89a99',thickness],['#ece4dcb0',.7]])
        this.line(lane(s,0),0,x,this.hit,col,weight*k)
      this.line(lane(s,this.hit-53*k),this.hit-53*k,x,this.hit,C[s],1.8*k)
      this.text(this.labels[s],x,this.hit+(h-this.hit)*(this.focus?.34:.64),31*k,C[s])
    }
    this.glow(w*.5,this.hit,w*.36,h*.071,'#ff692772')
    const a=lane(-.5,this.hit),b=lane(5.5,this.hit)
    this.line(a,this.hit,b,this.hit,'#ff540abe',9*k)
    this.line(a,this.hit,b,this.hit,cream,3.2*k)
    for(let i=0;i<6;i++){
      const x=lane(i,this.hit)
      this.rect(x-37*k,this.hit-13*k,74*k,26*k,13*k,'#161413',C[i],2*k)
      this.rect(x-25*k,this.hit-2*k,50*k,4*k,2*k,C[i])
    }
  }
  table(){
    const {w,h,scale:k}=this
    const x=.137*w,y=.077*h
    this.hit=.323*w
    this.dx=.145*w
    this.rect(x-8*k,y-8*k,w-x*2+16*k,h-2*y+16*k,24*k,'#0c0b0b','#55483f',1.4)
    this.rect(x,y,w-2*x,h-2*y,18*k,'#171514','#343231',1.4)
    for(let i=0;i<6;i++){
      const row=this.row(i),weight=(3.6-i*.49)*k
      this.rect(x+.05*w,row-h*.045,.666*w,h*.09,0,C[i]+'08')
      this.line(x+.05*w,row+1.5,w-x-12*k,row+1.5,'#060605',weight+2)
      this.line(x+.05*w,row,w-x-12*k,row,'#a09994',weight)
      this.text(this.labels[i],x+w*.024,row,k*30,C[i])
    }
    this.rect(.187*w,y+30*k,this.hit-.187*w,h-2*y-60*k,0,'#08080760')
    this.line(.182*w,y+25*k,.182*w,h-y-25*k,'#595452',1.6)
    const grad=this.g.createLinearGradient(this.hit-70*k,0,this.hit+70*k,0)
    grad.addColorStop(0,'#ff6a2f00');grad.addColorStop(.5,'#ff6a2f4d');grad.addColorStop(1,'#ff6a2f00')
    this.rect(this.hit-k*70,y,140*k,h-2*y,0,grad)
    const t=y+.078*h
    for(const sign of [1,-1]){
      const top=sign===1?t:h-t
      this.fill([[this.hit-11*k,top],[this.hit+11*k,top],[this.hit,top+sign*14*k]],orange)
    }
    this.line(this.hit,t+5*k,this.hit,h-t-5*k,'#ff642daa',8*k)
    this.line(this.hit,t+5*k,this.hit,h-t-5*k,cream,3*k)
  }
  row(s){return this.h*(.805-.116*s)}
  grid(beat,segment){
    const {h,w,tab,scale:k,dx,hit}=this
    const lines=[]
    if(segment.grid?.length){
      const grid=segment.grid,cycle=segment.beats
      for(let lap=Math.max(0,Math.floor((beat-1)/cycle));lap<=Math.floor((beat+4)/cycle);lap++){
        const from=beat-lap*cycle
        let lo=0,hi=grid.length
        while(lo<hi){const mid=(lo+hi)>>1;if(grid[mid].at<from-2)lo=mid+1;else hi=mid}
        for(let j=lo;j<grid.length&&grid[j].at<from+4;j++){
          const {at,count}=grid[j]
          lines.push([count*2,at-from])
          if(grid[j+1]&&grid[j+1].at-at<1.6)lines.push([count*2+1,(at+grid[j+1].at)/2-from])
        }
      }
    }else for(let i=Math.floor(beat*2)-2;i<=beat*2+9;i++)lines.push([i,i/2-beat])
    for(const [i,diff] of lines){
      if(tab){
        const x=hit+diff*dx
        if(x<=.187*w||x>=w*.852)continue
        this.line(x,h*.155,x,h*.845,i%2?'#fff4de1a':'#fff4de42',i%8?1.25*k:2.4*k)
        if(!(i%2))this.text(mod(i/2,4)+1,x,.115*h,19*k,Math.abs(diff)<.18?'#ffa875':'#c3b9ae')
      }else if(diff>0&&diff<3.1){
        const y=this.level(diff)
        const left=this.lane(-.5,y),right=w-left
        this.line(left,y,right,y,i%2?'#fff6dd23':'#fff6dd49',(i%2?1.3:2.7)*k)
        if(!(i%2))for(const x of [left,right])this.rect(x-5*k,y-5*k,10*k,10*k,5*k,'#eddfc9','#111',k)
      }
    }
  }
  tile(s,f,delta,len,muted,bend,slide,vibrato){
    const {g,tab,hit,scale:k}=this,c=C[s]
    const y=tab?this.row(s):this.level(delta),x=tab?hit+this.dx*delta:this.lane(s,y)
    const factor=tab?1:.553+.59*(y/hit)
    const a=k*factor
    if(tab&&(x<=.19*this.w||x>=.85*this.w))return
    // Ease the approach and release so rapid notes do not flicker on the line.
    const opacity=tab?Math.min(1,.32+Math.max(0,delta+.17)*6,(x/this.w-.19)*31,(.85-x/this.w)*31)
      :Math.min(1,y/(33*k),1+(delta+.075)*6)
    if(opacity<=0)return
    g.save()
    g.globalAlpha=opacity
    if(len>.57){
      if(tab){
        const to=Math.min(x+(len-.11)*this.dx,this.w*.847)
        this.rect(x,y-6*k,to-x,12*k,5*k,c+'55')
        this.line(x,y,to,y,c,2*k)
      }else{
        const top=Math.max(0,this.level(delta+len-.08)),tx=this.lane(s,top)
        this.fill([[x-a*11,y],[x+a*11,y],[tx+7*a,top],[tx-7*a,top]],c+'43')
        this.line(x,y,tx,top,c+'bd',2*a)
      }
    }
    // Keep the type at a fixed point size. Transform the whole tile as one
    // unit instead of creating a new font at every depth on the highway.
    g.translate(x,y)
    g.scale(a,a)
    const half=(tab?(muted?19:25.5):42),t=tab?21.5:26,radius=tab?10:13
    const light=Math.min(1,(.15-Math.abs(delta))*10)
    if(light>0){
      g.globalAlpha=opacity*light
      this.glow(0,0,half*2.82,t*3.04,c+'ad')
      this.rect(-half-5,-t-5,2*half+10,2*t+10,radius+5,null,c,2.3)
      g.globalAlpha=opacity
    }
    this.rect(-half-2,-t,2*half+4,2*t+5,radius+2,'#040403')
    this.rect(-half,-t,2*half,2*t,radius,c,'#100e0e',1.9)
    if(light>0){
      g.globalAlpha=opacity*light
      this.rect(-half,-t,2*half,2*t,radius,null,'#fffdf3',1.9)
      g.globalAlpha=opacity
    }
    this.rect(-half+2,-t+2,2*half-4,2*t-5,radius-2,null,'#ffffff78',1)
    const label=slide?slide+f:String(f)
    const size=slide?Math.min(tab?25:32,(tab?66:110)/label.length):tab?(muted?24:f>9?27:30):36
    this.text(label,0,1.4,size,'#120e0b')
    if(muted||bend||vibrato){
      const mx=tab?0:half+16,my=tab?-t-9:0
      this.rect(mx-19,my-11,38,22,5,'#181614',c,1.3)
      this.text(bend?'B'+bend:vibrato?'~':'PM',mx,my+.45,vibrato?21:15,c)
    }
    g.restore()
  }
  draw(segment,beat,flash){
    const {g,w,h,tab,scale:k}=this
    if(!g||!w||!h)return
    // Only the transparent overlay changes. A full board blit also used to
    // accumulate trails in the translucent areas outside the strings.
    g.clearRect(0,0,w,h)
    this.grid(beat,segment)
    const loop=segment.beats,first=Math.max(0,Math.floor((beat-(tab?1.1:.26))/loop)),last=Math.floor((beat+(tab?4.2:3))/loop)
    for(let cycle=last;cycle>=first;cycle--){
      const rel=beat-loop*cycle
      let lo=0,hi=segment.events.length
      while(lo<hi){
        const mid=(lo+hi)>>1
        if(segment.events[mid].at<=rel+(tab?4.15:3))lo=mid+1
        else hi=mid
      }
      for(let i=lo-1;i>=0;i--){
        const e=segment.events[i],delta=e.at-rel
        if(delta<(tab?-1.05:-.255))break
        if(delta>(tab?4.15:3))continue
        for(const n of e.notes)this.tile(n.s,n.f,delta,e.len,e.muted,e.bend,e.slide,e.vibrato)
      }
    }
    if(flash){
      const t=(performance.now()-flash.time)/525
      if(t<1){
        g.globalAlpha=Math.max(0,1-t*t)
        const x=tab?this.hit:w*.5,y=h*(tab?(this.focus?.135:.045):(this.focus?.85:.926))-8*t*k
        this.rect(x-k*78,y-18*k,156*k,36*k,12*k,'#0a0909d9')
        this.text(flash.word,x,y+1*k,23*k,flash.ok?'#8af4ba':'#ff805a')
        g.globalAlpha=1
      }
    }
  }
}

