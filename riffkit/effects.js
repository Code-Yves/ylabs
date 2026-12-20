// A soft knee RMS leveler with smoothed changes and no lookahead.
const portion=x=>Math.max(0,Math.min(100,+x||0))*.01
export class Compressor {
  constructor(rate,value){
    const c=t=>1-Math.exp(-1/(rate*t))
    this.coefficient=c;this.detect=c(.0025);this.bypass=c(.003)
    this.power=0;this.gain=this.target=1
    this.set(value)
  }
  set(value){
    const t=portion(value)
    this.enabled=t>0
    if(!this.enabled){this.power=0;this.target=1}
    // A slower attack at modest settings lets the pick through. The top
    // of the dial holds peaks down and sustains quieter passages.
    this.attack=this.coefficient(.012-.009*t)
    this.release=this.coefficient(.070+.033*t)
    this.threshold=-16-11*t;this.slope=1-1/(1+6*t)
    this.makeup=Math.min(5.5,Math.max(0,-16-this.threshold)*this.slope)
    this.count=0
  }
  tick(x){
    if(!this.enabled){
      if(this.gain===1)return x
      this.gain+=this.bypass*(1-this.gain)
      if(Math.abs(this.gain-1)<1e-6)this.gain=1
    }else{
      this.power+=this.detect*(x*x-this.power)
      if(this.count--===0){
        this.count=7
        const db=10*Math.log10(this.power+1e-12)-this.threshold
        const reduction=db<=-4?0:db>=4?db:(db+4)**2/16
        this.target=10**((this.makeup-this.slope*reduction)/20)
      }
      this.gain+=(this.target-this.gain)*(this.target<this.gain?this.attack:this.release)
    }
    const y=x*this.gain
    if(this.gain<=1||Math.abs(y)<=.76)return y
    return Math.sign(x)*Math.max(Math.abs(x),.76+.15*Math.tanh((Math.abs(y)-.76)/.15))
  }
}

class Delay {
  constructor(rate,ms){this.buf=new Float32Array(Math.round(rate*ms*.001)|1);this.i=0}
  push(x){
    const v=this.buf[this.i]
    this.buf[this.i]=x
    if(++this.i===this.buf.length)this.i=0
    return v
  }
  scatter(x){const v=this.buf[this.i]-.6*x;this.push(x+.6*v);return v}
}

// Four input diffusers into a damped Hadamard feedback delay network.
// Keep the dry path immediate, and keep bass out of the reverb.
export class Reverb {
  constructor(rate,value){
    this.slew=1-Math.exp(-1/(rate*.012))
    this.hp=1-Math.exp(-2*Math.PI*185/rate);this.lp=1-Math.exp(-2*Math.PI*4700/rate)
    this.lines=[16,3.11,4.67,7.79,11.39,26.93,32.83,38.71,43.73].map(ms=>new Delay(rate,ms))
    this.reset();this.set(value);this.wet=this.target
  }
  reset(){
    this.a=this.b=this.c=this.d=this.low=0
    for(const d of this.lines)d.buf.fill(0)
  }
  set(value){
    const amt=portion(value)
    this.target=.58*amt
    this.f=.5*10**(-.106/(.38+1.18*amt))
  }
  tick(x){
    if(!this.wet&&!this.target)return x
    this.wet+=this.slew*(this.target-this.wet)
    if(!this.target&&this.wet<.00001){this.wet=0;this.reset();return x}
    const {lines,a,b,c,d,f,lp}=this
    this.low+=this.hp*(x-this.low)
    let u=lines[0].push(x-this.low)
    for(let j=1;j<=4;j++)u=lines[j].scatter(u)
    this.a+=lp*(lines[5].push(u+f*(a+b+c+d))-a)
    this.b+=lp*(lines[6].push(-u+f*(a-b+c-d))-b)
    this.c+=lp*(lines[7].push(u+f*(a+b-c-d))-c)
    this.d+=lp*(lines[8].push(u+f*(a-b-c+d))-d)
    return x+this.wet*(.29*u+.34*(a-b-c+d))
  }
}
