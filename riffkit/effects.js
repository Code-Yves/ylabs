// A soft knee RMS leveler with smoothed changes and no lookahead.
const portion=x=>Math.max(0,Math.min(100,+x||0))*.01
export class Compressor {
  constructor(rate,value){
    const c=t=>1-Math.exp(-1/(rate*t))
    this.coefficient=c;this.detect=c(.0025);this.bypass=c(.003)
    this.sense=1-Math.exp(-2*Math.PI*106/rate)
    this.power=this.slow=this.low=0;this.average=c(.061)
    this.gain=this.target=1
    this.set(value)
  }
  set(value){
    const t=portion(value)
    if(t===this.setting)return
    this.setting=t;this.enabled=t>0
    if(!this.enabled){this.low=this.slow=this.power=0;this.target=1}
    // A soft 10 dB knee and a progressive slope make the first part of
    // the dial usable. Short picks recover sooner than sustained chords.
    this.attack=this.coefficient(.014-.0105*t)
    this.release=this.coefficient(.042+.018*t)
    this.long=this.coefficient(.106+.042*t)
    this.threshold=-17-10*t
    this.slope=1-1/(1+2.8*t+2.6*t*t)
    this.makeup=5.15*t
    this.count=0
  }
  tick(x){
    if(!this.enabled){
      if(this.gain===1)return x
      this.gain+=this.bypass*(1-this.gain)
      if(Math.abs(this.gain-1)<1e-6)this.gain=1
    }else{
      // Shelve the detector only. Preserve the weight of low strings
      // without letting an open low D flatten the notes above it.
      this.low+=this.sense*(x-this.low)
      const p=(x-.60*this.low)**2
      this.power+=this.detect*(p-this.power)
      this.slow+=this.average*(p-this.slow)
      if(this.count--===0){
        this.count=7
        const db=10*Math.log10(this.power+1e-12)-this.threshold
        const reduction=db<=-5?0:db>=5?db:(db+5)**2/20
        this.recover=this.release+(this.long-this.release)*Math.min(1,75*this.slow)
        this.target=10**((this.makeup-this.slope*reduction)/20)
      }
      this.gain+=(this.target-this.gain)*(this.target<this.gain?this.attack:this.recover)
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
    this.early=new Delay(rate,9.37)
    this.scatter=new Delay(rate,5.47)
    this.reset();this.set(value);this.wet=this.target;this.f=this.decay
  }
  reset(){
    this.a=this.b=this.c=this.d=this.low=this.shade=0
    this.early.buf.fill(0);this.scatter.buf.fill(0)
    for(const d of this.lines)d.buf.fill(0)
  }
  set(value){
    const amt=portion(value)
    if(this.amount===amt)return
    this.amount=amt
    this.target=amt*(.39+.19*amt)
    this.decay=.5*10**(-.106/(.44+1.10*amt))
  }
  tick(x){
    if(!this.wet&&!this.target)return x
    this.wet+=this.slew*(this.target-this.wet)
    this.f+=this.slew*(this.decay-this.f)
    if(!this.target&&this.wet<.00001){this.wet=0;this.reset();return x}
    const {lines,a,b,c,d,f,lp}=this
    this.low+=this.hp*(x-this.low)
    // Pre-delay keeps the attack dry. Feed the tank with a softened
    // return and staggered reflections instead of a single bright copy.
    this.shade+=lp*(x-this.low-this.shade)
    const first=lines[0].push(this.shade),second=this.early.push(first)
    let u=.92*first-.32*second
    for(let j=1;j<=4;j++)u=lines[j].scatter(u)
    this.a+=lp*(lines[5].push(u+f*(a+b+c+d))-a)
    this.b+=lp*(lines[6].push(-u+f*(a-b+c-d))-b)
    this.c+=lp*(lines[7].push(u+f*(a+b-c-d))-c)
    this.d+=lp*(lines[8].push(u+f*(a-b-c+d))-d)
    // Use a different output vector from the injection vector. Diffuse
    // the late field one more time to suppress individual flutter echoes.
    const tail=this.scatter.scatter(.39*a-.32*b+.36*c-.41*d)
    return x+this.wet*(.21*first-.15*second+.30*u+tail)
  }
}
