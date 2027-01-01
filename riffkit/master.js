// K-weighted stereo measurement. Measure at reference fader positions so
// changing a fader or soloing an instrument never triggers gain chasing.
class Weight {
  constructor(rate){
    const k=Math.tan(Math.PI*1681.97445/rate),v=10**(3.99984385/20)
    const q=.70717524,d=1+k/q+k*k,b=v**.49966677
    this.b0=(v+b*k/q+k*k)/d
    this.b1=2*(k*k-v)/d
    this.b2=(v-b*k/q+k*k)/d
    this.a1=2*(k*k-1)/d
    this.a2=(1-k/q+k*k)/d
    const w=Math.tan(Math.PI*38.13547/rate),u=w/.50032704
    this.c1=2*(w*w-1)/(1+u+w*w)
    this.c2=(1-u+w*w)/(1+u+w*w)
    this.p=this.q=this.r=this.s=0
  }
  tick(x){
    const y=this.b0*x+this.p
    this.p=this.b1*x-this.a1*y+this.q
    this.q=this.b2*x-this.a2*y
    const z=y+this.r
    this.r=-2*y-this.c1*z+this.s
    this.s=y-this.c2*z
    return z*z
  }
}
export const headroom=.82
// Check the three quarter-sample positions by cubic interpolation. This
// catches short asymmetric attacks between frames without allocating an
// oversampled mix. It is a crest estimate, not a certified true peak meter.
function crest(a,b,c,d){
  const nearB=(105*b+35*c-7*a-5*d)/128,nearC=(35*b+105*c-5*a-7*d)/128
  return Math.max(Math.abs(c),Math.abs(nearB),Math.abs(nearC),Math.abs((9*(b+c)-a-d)*.0625))
}
export function masterTrim(guitar,drums,bass,rate,studio=1,lead=null,balance=unity,leadRight=null){
  const bassWeight=.65*studio**.65*balance.b,g=.84*balance.g,dGain=.86*balance.d
  const l=new Weight(rate),r=new Weight(rate)
  const step=Math.round(rate/10),blocks=[],recent=[0,0,0,0]
  const [left,right=left]=guitar,[dl,dr]=drums
  let index=0,sum=0,peak=0,l0=0,l1=0,l2=0,r0=0,r1=0,r2=0
  for(let a=0;a<left.length;a+=step){
    const end=Math.min(left.length,a+step)
    let power=0
    for(let i=a;i<end;i++){
      const centre=(bass?.[i]||0)*bassWeight
      const x=g*left[i]+dGain*(dl[i]||0)+centre+(lead?.[i]||0)*.75
      const y=g*right[i]+dGain*(dr[i]||0)+centre+((leadRight||lead)?.[i]||0)*.75
      power+=l.tick(x)+r.tick(y)
      peak=Math.max(peak,crest(l0,l1,l2,x),crest(r0,r1,r2,y))
      l0=l1;l1=l2;l2=x;r0=r1;r1=r2;r2=y
    }
    const next=power/(end-a),k=index%4
    sum+=next-recent[k];recent[k]=next
    if(++index>=4)blocks.push(sum/4)
  }
  if(!blocks.length)blocks.push(sum/Math.max(1,index))
  const mean=gate=>{
    let total=0,count=0
    for(const e of blocks)if(e>=gate){total+=e;count++}
    return total/Math.max(1,count)
  }
  const floor=10**((-70+.691)/10)
  const energy=mean(Math.max(floor,.1*mean(floor)))
  if(!energy)return 1
  const lu=-.691+10*Math.log10(energy)
  // Make one linked stereo decision. Check the loud sections separately
  // so a quiet introduction cannot force the chorus into heavy clipping.
  const hot=blocks.filter(e=>e>=energy*.10).sort((a,b)=>a-b)
  const loud=-.691+10*Math.log10(hot[Math.floor(.95*hot.length)]||energy)
  const db=Math.min(-13-lu,-9.5-loud)-20*Math.log10(headroom)
  peak=Math.max(peak,crest(l0,l1,l2,0),crest(r0,r1,r2,0))
  const target=10**(Math.min(3,Math.max(-6,db))/20)
  // Allow occasional stick attacks to touch the soft knee, while
  // limiting the effect of a single anomalous peak on a whole song.
  return Math.min(target,Math.max(target*.77,.92/peak))
}

// One static balance per song. The upper quartile of active 200 ms windows
// sees musical phrases, not isolated clicks or edits padded with silence.
// Use the same gain for both channels. Keep the user's fader downstream.
function stemTrim(left,right,rate,target,studio){
  if(!left?.length)return 1
  const step=Math.round(rate*.2),blocks=[]
  let max=0
  for(let i=0;i<left.length;i+=step){
    const end=Math.min(i+step,left.length)
    if(end-i<step*.5)break
    let p=0
    if(right){
      for(let j=i;j<end;j++)p+=left[j]*left[j]+right[j]*right[j]
      p*=.5
    }else for(let j=i;j<end;j++)p+=left[j]*left[j]
    p/=(end-i)
    max=Math.max(max,p)
    blocks.push(p)
  }
  const active=blocks.filter(p=>p>Math.max(.0001,max*.025)).sort((a,b)=>a-b)
  if(active.length<3)return 1
  const body=active[Math.floor(.75*(active.length-1))]
  const db=10*Math.log10(target*target/body)
  const adjust=Math.sign(db)*Math.min(2.2,.58*Math.max(0,Math.abs(db)-.32))
  return 10**(studio*adjust/20)
}
export const unity=Object.freeze({g:1,d:1,b:1,scale:1})
export function studioBalance(guitar,drums,bass,rate,studio,lead,leadRight=null){
  if(!studio)return unity
  const g=stemTrim(guitar[0],guitar[1],rate,.15,studio)
  const d=stemTrim(drums[0],drums[1],rate,.19,studio)
  const b=stemTrim(bass,null,rate,.16,studio)
  const scale=masterTrim(guitar,drums,bass,rate,studio,lead,{g,d,b},leadRight)**studio
  return {g:g*scale,d:d*scale,b:b*scale,scale}
}
export function mixGains(s,trim,studio,hasBass,hasLead){
  return [
    s.muteG?0:s.guitar*.01*trim.g,
    s.muteD?0:s.drums*.01*trim.d,
    s.autoBass&&hasBass?s.bass*.01*trim.b*(s.studioMix?studio**.65:1):0,
    hasLead&&!s.muteLead?(s.leadLevel??75)*.01*trim.scale:0
  ]
}
