// Streaming WaveNet for the three-channel 48 kHz submodels in profiles.js.
// Weights use Neural Amp Modeler's conv/bias/condition/residual order.
// No fetches, eval or per-sample allocation in the input worklet.
const dilations=[1,3,7,17,41,101,239,1,3,7,17,41,101,239,1,13,1,3,7,17,41,101,239]
const prepared=new Map()
function prepare(data){
  if(prepared.has(data))return prepared.get(data)
  let cursor=3,total=0
  const weights=new Float64Array(1871),steps=new Int32Array(23),sizes=new Int32Array(23)
  for(let i=0;i<23;i++){
    const size=i===14||i===15?15:6
    // Pack the output channels of each matrix next to one another.
    let pos=cursor
    for(let d=0;d<size;d++)for(let j=0;j<3;j++)for(let k=0;k<3;k++)
      weights[pos++]=data[cursor+(3*k+j)*size+size-1-d]
    cursor=pos+18
    steps[i]=3*dilations[i]
    sizes[i]=3+(size-1)*steps[i]
    total+=sizes[i]
    for(;pos<cursor;pos++)weights[pos]=data[pos]
  }
  const table={weights,steps,sizes,total}
  prepared.set(data,table)
  return table
}
class WaveNet {
  constructor(data){
    this.data=data;this.params=prepare(data)
    this.pos=new Uint32Array(23)
    this.line=new Float64Array(this.params.total)
    this.head=new Float64Array(48)
    this.at=0;this.dc=0
    // Set each delay line directly to its exact zero-input steady state.
    // This prevents a loud startup transient when switching presets.
    this.dc=this.tick(0,true)
  }
  tick(x,warm=false){
    const {line,pos,head,data,params}=this
    const {steps,sizes,weights:w}=params
    let a=data[0]*x,b=data[1]*x,c=data[2]*x,sa=0,sb=0,sc=0,base=0,j=3
    for(let i=0;i<23;i++){
      const step=steps[i],n=sizes[i],end=base+n
      let q=pos[i]
      if(warm)for(let p=base;p<end;p+=3){line[p]=a;line[p+1]=b;line[p+2]=c}
      line[base+q]=a;line[base+q+1]=b;line[base+q+2]=c
      pos[i]=q+3===n?0:q+3
      let r=0,s=0,t=0
      const until=j+(i===14||i===15?135:54)
      while(j<until){
        const p=base+q,l=line[p],m=line[p+1],o=line[p+2]
        r+=w[j]*l+w[j+3]*m+w[j+6]*o
        s+=w[j+1]*l+w[j+4]*m+w[j+7]*o
        t+=w[j+2]*l+w[j+5]*m+w[j+8]*o
        j+=9;q-=step;if(q<0)q+=n
      }
      r+=w[j]+w[j+3]*x;s+=w[j+1]+w[j+4]*x;t+=w[j+2]+w[j+5]*x
      if(r<0)r*=.01
      if(s<0)s*=.01
      if(t<0)t*=.01
      sa+=r;sb+=s;sc+=t
      a+=w[j+6]*r+w[j+7]*s+w[j+8]*t+w[j+15]
      b+=w[j+9]*r+w[j+10]*s+w[j+11]*t+w[j+16]
      c+=w[j+12]*r+w[j+13]*s+w[j+14]*t+w[j+17]
      j+=18;base=end
    }
    const at=this.at
    if(warm)for(let i=0;i<48;i+=3){head[i]=sa;head[i+1]=sb;head[i+2]=sc}
    head[at]=sa;head[at+1]=sb;head[at+2]=sc
    this.at=at===45?0:at+3
    let y=data[j+48]
    for(let p=this.at,k=0;k<16;k++){
      y+=head[p]*data[j+k]+head[p+1]*data[j+k+16]+head[p+2]*data[j+k+32]
      p+=3;if(p===48)p=0
    }
    return y*data[j+49]-this.dc
  }
}
// Linear rate conversion around the neural core. The front end has a
// pickup bandwidth limit, and the cabinet suppresses ultrasonic images.
export class Profile {
  constructor(rate,data){
    this.net=new WaveNet(data)
    this.ratio=48000/rate
    this.frac=0;this.x=0;this.a=0;this.b=0
  }
  tick(x){
    if(this.ratio===1)return this.net.tick(x)
    this.frac+=this.ratio
    while(this.frac>=1){
      this.frac--
      this.a=this.b
      this.b=this.net.tick(x+(this.x-x)*this.frac/this.ratio)
    }
    this.x=x
    return this.a+(this.b-this.a)*this.frac
  }
}
