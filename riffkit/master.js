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
// Include a midpoint estimate between samples. This is a crest check
// before the safety shaper, not a standards-certified true peak meter.
function crest(a,b,c,d){
  return Math.max(Math.abs(c),Math.abs((9*(b+c)-a-d)*.0625))
}
export function masterTrim(guitar,drums,bass,rate,studio=1,lead=null){
  const bassWeight=.65*studio**.65
  const l=new Weight(rate),r=new Weight(rate)
  const step=Math.round(rate/10),blocks=[],recent=[0,0,0,0]
  const [left,right=left]=guitar,[dl,dr]=drums
  let index=0,sum=0,peak=0,l0=0,l1=0,l2=0,r0=0,r1=0,r2=0
  for(let a=0;a<left.length;a+=step){
    const end=Math.min(left.length,a+step)
    let power=0
    for(let i=a;i<end;i++){
      const centre=(bass?.[i]||0)*bassWeight+(lead?.[i]||0)*.75
      const x=.84*left[i]+.86*(dl[i]||0)+centre
      const y=.84*right[i]+.86*(dr[i]||0)+centre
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
  peak=Math.max(peak,Math.abs(l2),Math.abs(r2))
  const target=10**(Math.min(3,Math.max(-6,db))/20)
  // Allow occasional stick attacks to touch the soft knee, while
  // limiting the effect of a single anomalous peak on a whole song.
  return Math.min(target,Math.max(target*.77,.92/peak))
}
