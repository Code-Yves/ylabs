// RBJ biquads. All coefficients and delay storage are set up outside the
// sample loop. Peak filters approximate pickup loading and speaker breakup.
export class Filter{
  constructor(rate,type,f,q=.707,db=0){
    const w=2*Math.PI*Math.min(f/rate,.45),c=Math.cos(w),alpha=Math.sin(w)/(2*q)
    const A=10**(db/40),p=type==='peak',h=type==='hp'
    const d=1/(1+(p?alpha/A:alpha))
    this.a1=-2*c*d;this.a2=(1-(p?alpha/A:alpha))*d
    this.b0=(p?1+alpha*A:h?(1+c)/2:(1-c)/2)*d
    this.b1=p?-2*c*d:(h?-2:2)*this.b0
    this.b2=p?(1-alpha*A)*d:this.b0
    if(type==='band'){this.b0=alpha*d;this.b1=0;this.b2=-alpha*d}
    this.z1=0;this.z2=0
  }
  tick(x){
    const y=x*this.b0+this.z1
    this.z1=this.z2+x*this.b1-this.a1*y
    this.z2=x*this.b2-this.a2*y
    return y
  }
}
