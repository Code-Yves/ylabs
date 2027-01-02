// Full-length, sample-aligned studio stems. All speeds are derived from
// the originals. The live guitar never passes through the time stretcher.
import {clickBar} from './song.js?v=56'
const rate=48000
const tracks={drums:'drums',bass:'bass',guide:'rhythm',lead:'lead'}
let loaded,decoder
function sources(record){
  if(loaded?.id===record.id)return loaded.promise
  const Ctx=window.OfflineAudioContext||window.webkitOfflineAudioContext
  decoder??=new Ctx(2,1,rate)
  const frames=Math.round(record.bars*240*rate/record.tempo)
  const files=Object.entries(tracks).map(async([key,file])=>{
    const url=new URL('./stage-audio/'+record.id+'/'+file+'.mp3?v=33',import.meta.url)
    const res=await fetch(url)
    if(!res.ok)throw Error('Missing '+file)
    const b=await decoder.decodeAudioData(await res.arrayBuffer())
    if(b.length<frames-2||b.length>frames+4096)throw Error('Incomplete '+file)
    // LAME gapless metadata is honoured by most decoders. Compensate for
    // MP3 priming on engines that return whole encoded frames.
    const extra=b.length-frames
    const trim=extra>=2800?2257:extra>=1105?1105:0
    return [key,{buffer:b,trim}]
  })
  const promise=Promise.all(files).then(Object.fromEntries).catch(()=>{
    if(loaded?.promise===promise)loaded=null
    throw Error('Could not load all four tracks. Check the connection and press Play to retry.')
  })
  loaded={id:record.id,promise}
  return promise
}

const idle=()=>globalThis.scheduler?.yield?.()??new Promise(resolve=>setTimeout(resolve,0))
// Overlap-add using one alignment for both channels, so the two sides of
// a guitar take can't drift. Anchor every search to absolute source time.
// Shorter windows on the kit reduce repeated snare and kick attacks.
export async function stretchStereo(src,out,key,keep=()=>true){
  const m=out[0].length,n=src[0].length,ratio=n/m
  if(m===n){out.forEach((x,i)=>x.set(src[i]));return}
  const drum=key==='drums',bass=key==='bass'
  const hop=drum?790:bass?1712:1224
  const radius=drum?318:bass?831:555
  const fade=Float32Array.from({length:hop},(_,i)=>.5-.5*Math.cos(Math.PI*i/hop))
  const [L,R]=src,[A,C]=out
  out.forEach((x,i)=>x.set(src[i].subarray(0,2*hop)))
  let yielded=performance.now()
  for(let dest=hop;dest<m;dest+=hop){
    if(dest%(64*hop)===0&&performance.now()-yielded>9){
      await idle()
      if(!keep())return
      yielded=performance.now()
    }
    // Align each frame at its centre of energy. Anchoring its left
    // edge makes slowed pick and snare transients land ahead of the tab.
    // Ease the correction in and out to protect the first and last hits.
    // The correlation search favours the previous frame. Allow a
    // small bias in the other direction, bounded by the search radius.
    const center=Math.min(hop+Math.min(.72*hop,.46*radius/Math.abs(1-ratio)),dest/3,(m-dest)/3)
    const nominal=Math.round(dest*ratio+center*(ratio-1))
    const count=Math.min(hop,m-dest,n-nominal)
    if(count<=0)break
    let best=nominal,match=-Infinity
    const test=(start,stride)=>{
      if(start<0||start+count>n)return
      let power=0,cross=0
      for(let j=0;j<count;j+=stride){
        const x=L[start+j],y=A[dest+j]
        power+=x*x+y*y;cross+=x*y
        if(R){
          const r=R[start+j],c=C[dest+j]
          power+=r*r+c*c;cross+=r*c
        }
      }
      const score=2*cross/(power+1e-10)-(drum?.14:.041)*Math.abs(start-nominal)/radius
      if(score>match){match=score;best=start}
    }
    for(let d=-radius;d<=radius;d+=12)test(nominal+d,19)
    const near=best
    match=-Infinity
    for(let d=-12;d<=12;d++)test(near+d,7)
    const len=Math.min(2*hop,m-dest,n-best)
    for(let c=0;c<src.length;c++){
      const x=src[c],y=out[c]
      for(let j=0;j<Math.min(hop,len);j++)y[dest+j]+=(x[best+j]-y[dest+j])*fade[j]
      if(len>hop)y.set(x.subarray(best+hop,best+len),dest+hop)
    }
  }
}
export async function recordBuffers({record,segment,bpm},keep){
  const rate=record.tracks?.drums.sampleRate||48000
  const originals=record.tracks
    ?Object.fromEntries(Object.entries(record.tracks).filter(([,b])=>b).map(([k,buffer])=>[k,{buffer,trim:0}]))
    :await sources(record)
  decoder??=new (window.OfflineAudioContext||window.webkitOfflineAudioContext)(2,1,rate)
  if(!keep())return
  const start=Math.round(segment.start*240*rate/record.tempo)
  const n=Math.round(segment.beats*60*rate/record.tempo)
  const m=Math.round(segment.beats*60*rate/bpm)
  const buffers={}
  for(const [key,{buffer,trim}] of Object.entries(originals)){
    if(!start&&m===n&&n===buffer.length&&!trim){buffers[key]=buffer;continue}
    const count=buffer.numberOfChannels
    const chunk=decoder.createBuffer(count,m,rate)
    const src=Array.from({length:count},(_,i)=>buffer.getChannelData(i).subarray(trim+start,trim+start+n))
    const dest=src.map((_,i)=>chunk.getChannelData(i))
    await stretchStereo(src,dest,key,keep)
    if(!keep())return
    for(const a of dest){
      for(let j=0;j<90;j++)a[j]*=j/90
      for(let j=0;j<370;j++)a[m-j-1]*=j/370
    }
    buffers[key]=chunk
  }
  buffers.click=decoder.createBuffer(1,Math.round(240*rate/bpm),rate)
  buffers.click.copyToChannel(clickBar(rate,bpm),0)
  return {stems:buffers}
}

