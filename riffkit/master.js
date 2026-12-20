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
export function masterTrim(guitar,drums,bass,rate,studio=1){
  const bassWeight=.65*studio**.65
  const l=new Weight(rate),r=new Weight(rate)
  const step=Math.round(rate/10),blocks=[],recent=[0,0,0,0]
  const [left,right=left]=guitar,[dl,dr]=drums
  let index=0,sum=0
  for(let a=0;a<left.length;a+=step){
    const end=Math.min(left.length,a+step)
    let power=0
    for(let i=a;i<end;i++){
      const b=bass?.[i]*bassWeight||0
      power+=l.tick(.84*left[i]+.86*dl[i]+b)+r.tick(.84*right[i]+.86*dr[i]+b)
    }
    const next=power/step,k=index%4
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
  const db=-13-lu-20*Math.log10(headroom)
  return 10**(Math.min(3,Math.max(-6,db))/20)
}
