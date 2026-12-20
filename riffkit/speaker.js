import {v30,dv77} from './cabinets.js'

// Uniform 64-sample FFT partitions follow a direct FIR head. We compute
// the first 64 taps immediately, giving the FFT a block to prepare the
// tail without adding a block of latency to the player's signal.
const H=64,N=2*H,B=H+1
const cos=new Float64Array(H),sin=cos.slice()
const reverse=new Uint8Array(N)
for(let i=0;i<N;i++){
  reverse[i]=(reverse[i>>1]>>1)|((i&1)*H)
  if(i<H){
    cos[i]=Math.cos(2*Math.PI*i/N)
    sin[i]=Math.sin(2*Math.PI*i/N)
  }
}
function fft(x,y,direction){
  for(let i=0;i<N;i++){
    const j=reverse[i]
    if(i<j){
      const a=x[i],b=y[i]
      x[i]=x[j];y[i]=y[j];x[j]=a;y[j]=b
    }
  }
  for(let s=1;s<N;s*=2){
    const stride=H/s
    for(let a=0;a<N;a+=2*s){
      for(let j=a,t=0;j<a+s;j++,t+=stride){
        const k=j+s,c=cos[t],d=direction*sin[t]
        const re=c*x[k]-d*y[k],im=c*y[k]+d*x[k]
        x[k]=x[j]-re;y[k]=y[j]-im;x[j]+=re;y[j]+=im
      }
    }
  }
}
const prepared=new Map()
const sinc=x=>x===0?1:Math.sin(Math.PI*x)/(Math.PI*x)
function prepare(rate,blend){
  const key=rate+'-'+blend
  if(prepared.has(key))return prepared.get(key)
  const scale=rate/48000,band=Math.min(1,scale)
  const h=new Float64Array(Math.ceil(scale*v30.length))
  for(let j=0;j<h.length;j++){
    const t=j/scale
    for(let k=Math.max(0,Math.ceil(t-12));k<=Math.min(v30.length-1,t+12);k++){
      const u=t-k
      h[j]+=((1-blend)*v30[k]+blend*dv77[k])*sinc(band*u)*sinc(u/12)*band/scale
    }
    h[j]/=7.1
  }
  const parts=Math.ceil(h.length/H)-1
  const real=new Float32Array(parts*B),imag=real.slice()
  const x=new Float64Array(N),y=x.slice()
  for(let block=0;block<parts;block++){
    x.fill(0);y.fill(0)
    x.set(h.subarray(H*(block+1),H*(block+2)))
    fft(x,y,-1)
    real.set(x.subarray(0,B),block*B)
    imag.set(y.subarray(0,B),block*B)
  }
  const bank={head:h.slice(0,H).reverse(),real,imag,parts}
  prepared.set(key,bank)
  return bank
}

export class Speaker {
  constructor(rate,blend){
    this.bank=prepare(rate,blend)
    this.a=new Float32Array(this.bank.real.length)
    this.b=this.a.slice()
    this.buf=new Float32Array(N)
    this.x=new Float64Array(N);this.y=this.x.slice()
    this.tail=new Float32Array(H);this.carry=this.tail.slice()
    this.i=0;this.slot=0
  }
  block(){
    const {x,y,buf,a,b,tail,carry,bank}=this
    const {real,imag,parts}=bank
    x.set(buf);x.fill(0,H);y.fill(0);fft(x,y,-1)
    let pos=this.slot*B
    for(let k=0;k<B;k++){a[pos+k]=x[k];b[pos+k]=y[k]}
    x.fill(0);y.fill(0)
    for(let p=0;p<real.length;p+=B){
      for(let k=0;k<B;k++){
        const u=a[pos+k],v=b[pos+k],l=real[p+k],r=imag[p+k]
        x[k]+=u*l-v*r;y[k]+=v*l+u*r
      }
      pos=pos===0?real.length-B:pos-B
    }
    if(++this.slot===parts)this.slot=0
    for(let k=1;k<H;k++){x[N-k]=x[k];y[N-k]=-y[k]}
    fft(x,y,1)
    for(let k=0;k<H;k++){
      tail[k]=carry[k]+x[k]/N
      carry[k]=x[H+k]/N
    }
  }
  tick(input){
    const {buf,bank,i}=this,h=bank.head
    buf[i]=buf[i+H]=input
    let y=this.tail[i]
    for(let k=0,j=i+1;k<H;k+=4,j+=4)
      y+=h[k]*buf[j]+h[k+1]*buf[j+1]+h[k+2]*buf[j+2]+h[k+3]*buf[j+3]
    if(++this.i===H){this.i=0;this.block()}
    return y
  }
}
