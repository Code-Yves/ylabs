// Encode the original Tapeout stereo PCM directly, before any mixer settings.
// FLAC fixed blocks and fixed predictors, with independent channels (RFC 9639).
// Work a few frames at a time so long recordings need no second full PCM buffer.
const BLOCK=4096
const text=s=>new TextEncoder().encode(s)
function makeCRC(bits,poly){
 const mask=(1<<bits)-1
 return Uint16Array.from({length:256},(_,i)=>{
  let n=i<<(bits-8)
  for(let j=0;j<8;j++)n=((n<<1)^((n>>(bits-1))&1?poly:0))&mask
  return n
 })
}
const crc8=makeCRC(8,7),crc16=makeCRC(16,0x8005)
function comments(tag){
 const vendor=text('RiffKit'),data=text('RIFFKIT='+tag)
 const n=12+vendor.length+data.length
 const out=new Uint8Array(n+4),v=new DataView(out.buffer)
 out.set([0x84,n>>16,n>>8,n])
 v.setUint32(4,vendor.length,true);out.set(vendor,8)
 v.setUint32(8+vendor.length,1,true);v.setUint32(12+vendor.length,data.length,true)
 out.set(data,16+vendor.length)
 return out
}
function meta(rate,bits,count){
 const a=new Uint8Array(42),v=new DataView(a.buffer)
 a.set(text('fLaC'));a[7]=34
 v.setUint16(8,BLOCK);v.setUint16(10,BLOCK)
 // Two channels. Frame sizes and stream MD5 are optional and left unspecified.
 v.setUint32(18,(rate<<12)|(1<<9)|((bits-1)<<4))
 v.setUint32(22,count)
 return a
}
function number(i){
 if(i<128)return [i]
 const tail=n=>128|((i>>n)&63)
 if(i<2048)return [192|(i>>6),tail(0)]
 if(i<65536)return [224|(i>>12),tail(6),tail(0)]
 return [240|(i>>18),tail(12),tail(6),tail(0)]
}
class Writer{
 constructor(){
  this.a=new Uint8Array(2*BLOCK*3+64)
  this.work=new Int32Array(BLOCK)
  this.residual=new Int32Array(BLOCK)
 }
 push(n,value){
  // n <= 25, and at most seven bits buffered.
  this.pending=(this.pending<<n)|(value&((1<<n)-1));this.bits+=n
  while(this.bits>=8){this.bits-=8;this.a[this.pos++]=this.pending>>>this.bits}
 }
 channel(x,n,depth){
  let constant=true
  for(let k=1;k<n;k++)if(x[k]!==x[0]){constant=false;break}
  if(constant){this.push(8,0);this.push(depth,x[0]);return}
  let best=n*depth,order=-1,rice=0
  const d=this.work
  d.set(x.subarray(0,n))
  for(let j=0;j<=4&&j<n;j++){
   let sum=0
   for(let k=j;k<n;k++)sum+=(d[k]<<1)^(d[k]>>31)
   const r=Math.min(25,Math.max(0,Math.floor(Math.log2(1+sum/(n-j))-.45)))
   let cost=depth*j+11+(n-j)*(1+r)
   for(let k=j;k<n;k++)cost+=((d[k]<<1)^(d[k]>>31))>>>r
   if(cost<best){
    order=j;rice=r;best=cost
    this.residual.set(d.subarray(0,n))
   }
   if(j<4)for(let k=n-1;k>j;k--)d[k]-=d[k-1]
  }
  if(order<0){
   this.push(8,2)
   for(let k=0;k<n;k++)this.push(depth,x[k])
   return
  }
  this.push(8,16+order*2)
  for(let k=0;k<order;k++)this.push(depth,x[k])
  // Rice2 coding, no subdivision of the block.
  this.push(6,16);this.push(5,rice)
  for(let k=order;k<n;k++){
   const value=this.residual[k],u=(value<<1)^(value>>31)
   let q=u>>>rice
   while(q>24){this.push(24,0);q-=24}
   this.push(q+1,1);this.push(rice,u)
  }
 }
 frame(left,right,n,index,depth,rate){
  const head=[255,248,0x70|(rate===48000?10:9),depth===24?0x1c:0x18,...number(index),(n-1)>>8,(n-1)&255]
  let crc=0
  for(const v of head)crc=crc8[crc^v]
  this.a.set(head);this.a[head.length]=crc
  this.bits=0;this.pending=0;this.pos=head.length+1
  this.channel(left,n,depth);this.channel(right,n,depth)
  if(this.bits)this.push(8-this.bits,0)
  crc=0
  for(let j=0;j<this.pos;j++)crc=crc16[(crc>>>8)^this.a[j]]^((crc<<8)&65535)
  this.a[this.pos++]=crc>>8;this.a[this.pos++]=crc
  if(this.pos>this.a.length)throw Error('Audio block too large.')
  return this.a.slice(0,this.pos)
 }
}
async function encode(blob,bits,rate,count,tag,read,progress){
 const chunks=[meta(rate,bits,count),comments(tag)],w=new Writer()
 const left=new Int32Array(BLOCK),right=new Int32Array(BLOCK)
 const group=BLOCK*32
 let index=0,last=0
 for(let pos=0;pos<count;pos+=group){
  const size=Math.min(group,count-pos)
  const load=await read(pos,size)
  const frames=[]
  for(let start=0;start<size;start+=BLOCK){
   const n=Math.min(BLOCK,size-start)
   load(left,right,start,n)
   frames.push(w.frame(left,right,n,index++,bits,rate))
  }
  chunks.push(new Blob(frames))
  if(performance.now()-last>90){
   progress(Math.floor(100*(pos+size)/count))
   await new Promise(resolve=>setTimeout(resolve,0));last=performance.now()
  }
 }
 return new Blob(chunks,{type:'audio/flac'})
}
async function retag(blob,tag){
 const first=new Uint8Array(await blob.slice(0,42).arrayBuffer())
 if((first[4]&127)!==0||first[5]||first[6]||first[7]!==34)throw Error('Invalid FLAC header.')
 let pos=42,done=first[4]&128,count=0
 while(!done){
  if(++count>128||pos>=blob.size)throw Error('Invalid FLAC metadata.')
  const m=new Uint8Array(await blob.slice(pos,pos+4).arrayBuffer())
  done=m[0]&128;pos+=4+(m[1]<<16)+(m[2]<<8)+m[3]
 }
 if(pos>=blob.size)throw Error('No FLAC audio found.')
 first[4]=0
 return new Blob([first,comments(tag),blob.slice(pos)],{type:'audio/flac'})
}
export async function saveFlac(blob,tag,progress=()=>{}){
 const v=new DataView(await blob.slice(0,44).arrayBuffer())
 if(v.getUint32(0)===0x664c6143)return retag(blob,tag)
 const bits=v.getUint16(34,true),rate=v.getUint32(24,true),step=bits/4
 if(v.getUint32(0)===0x52494646&&v.getUint32(36)===0x64617461&&v.getUint16(20,true)===1&&
    v.getUint16(22,true)===2&&[16,24].includes(bits)&&[44100,48000].includes(rate)){
  const count=v.getUint32(40,true)/step
  if(!Number.isInteger(count)||!count||count*step+44>blob.size)throw Error('Incomplete recording.')
  return encode(blob,bits,rate,count,tag,async(pos,size)=>{
   const b=new Uint8Array(await blob.slice(44+pos*step,44+(pos+size)*step).arrayBuffer())
   const view=new DataView(b.buffer)
   return (l,r,start,n)=>{
    for(let j=0,k=start*step;j<n;j++,k+=step){
     if(bits===24){
      l[j]=(b[k]|b[k+1]<<8|b[k+2]<<16)<<8>>8
      r[j]=(b[k+3]|b[k+4]<<8|b[k+5]<<16)<<8>>8
     }else{l[j]=view.getInt16(k,true);r[j]=view.getInt16(k+2,true)}
    }
   }
  },progress)
 }
 const audio=await new OfflineAudioContext(2,1,44100).decodeAudioData(await blob.arrayBuffer())
 const left=audio.getChannelData(0),right=audio.numberOfChannels>1?audio.getChannelData(1):left
 const pcm=x=>Math.max(-8388608,Math.min(8388607,Math.round(x*8388608)))
 return encode(blob,24,44100,audio.length,tag,async pos=>(l,r,start,n)=>{
  for(let j=0;j<n;j++){l[j]=pcm(left[pos+start+j]);r[j]=pcm(right[pos+start+j])}
 },progress)
}
