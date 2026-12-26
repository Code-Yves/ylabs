import {Filter} from './filters.js'

// The drums and bass have their own returns. No lookahead in the
// monitor, no added playback latency and no guitar bleed into a soloed kit.
const knee=x=>Math.abs(x)<.67?x:Math.sign(x)*(.67+.24*Math.tanh((Math.abs(x)-.67)/.24))
export function pocket([l,r],bass,rate,blues){
  const bottom=new Filter(rate,'hp',28,.76),kick=new Filter(rate,'peak',blues?76:64,1.18,1.65)
  const wood=new Filter(rate,'peak',blues?237:199,1.68,blues?-.94:.76)
  const box=new Filter(rate,'peak',455,.9,-1.92),bite=new Filter(rate,'peak',2910,1.12,-1.45)
  const top=new Filter(rate,'peak',8800,.71,1.05),width=new Filter(rate,'hp',155)
  const deboom=new Filter(rate,'peak',127,1.05,-1.36),clank=new Filter(rate,'peak',1220,.98,blues?-2.1:-.45)
  const cone=new Filter(rate,'lp',blues?2520:3860),harmonics=new Filter(rate,'band',488,.62)
  const root=new Filter(rate,'hp',28,.69)
  let env=0,envBass=0,lo=0
  const open=1-Math.exp(-1/(rate*.0028)),shut=1-Math.exp(-1/(rate*.091))
  const bassOpen=1-Math.exp(-1/(rate*.016)),bassShut=1-Math.exp(-1/(rate*.123))
  const detector=1-Math.exp(-2*Math.PI*102/rate)
  for(let i=-Math.min(l.length,Math.round(.32*rate));i<l.length;i++){
    const j=i<0?l.length+i:i
    const x=.5*(l[j]+r[j]),side=width.tick(.5*(l[j]-r[j]))*1.06
    const clean=top.tick(bite.tick(box.tick(wood.tick(kick.tick(bottom.tick(x))))))
    lo+=detector*(clean-lo)
    const s=Math.abs(clean-.63*lo)+.38*Math.abs(side)
    env+=(s-env)*(s>env?open:shut)
    const squash=Math.min(1.52,.51/Math.sqrt(.026+env))
    const m=(.835+.17*squash)*clean
    const v=cone.tick(clank.tick(deboom.tick(root.tick(bass[j]))))
    envBass+=(v*v-envBass)*(v*v>envBass?bassOpen:bassShut)
    const gain=Math.min(1.15,Math.pow(.023/(envBass+.007),.23))
    const low=v*gain
    const growl=harmonics.tick(Math.tanh(3.7*low))
    if(i>=0){
      l[j]=knee(m+side);r[j]=knee(m-side)
      bass[j]=knee(.92*low+(blues?.054:.083)*growl)
    }
  }
}

export const defaultMix={drums:64,bass:49,rhythm:53,lead:48}

