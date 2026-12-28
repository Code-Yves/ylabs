// Runs only on audio the user has recorded locally. No song data is sent out.
const rate=44100, names=['drums','bass','other','vocals','guitar','piano']
function pitchGuide(L,R,channel,tuning){
 const out=[],data=new Float32Array(Math.floor(L.length/6))
 let previous=0
 for(let i=0;i<data.length;i++){
  let x=0
  for(let j=i*6;j<i*6+6;j++)x+=channel==='left'?L[j]:channel==='right'?R[j]:channel==='sides'?(L[j]-R[j])/2:(L[j]+R[j])/2
  x/=6
  data[i]=x-previous;previous+=.045*(x-previous)
 }
 // Normalized autocorrelation. Prefer the earliest strong peak to avoid suboctaves.
 const f=rate/6,W=360,H=147,ac=new Float32Array(111)
 let last=null,pos=4
 for(let i=0;i+W<data.length;i+=H){
  let energy=0
  for(let j=0;j<W;j++)energy+=data[i+j]**2
  if(energy/W<.000002){last=null;continue}
  let a=energy,b=energy
  for(let k=1;k<=110;k++){
   a-=data[i+W-k]**2;b-=data[i+k-1]**2
   let v=0
   for(let j=0;j<W-k;j++)v+=data[i+j]*data[i+j+k]
   ac[k]=2*v/(a+b+1e-12)
  }
  let peak=.64,lag=0
  for(let k=6;k<110;k++)if(ac[k]>peak&&ac[k]>=ac[k-1]&&ac[k]>ac[k+1])peak=ac[k]
  for(let k=6;k<110;k++)if(ac[k]>=Math.max(.64,peak*.92)&&ac[k]>=ac[k-1]&&ac[k]>ac[k+1]){
   lag=k+.5*(ac[k-1]-ac[k+1])/(ac[k-1]-2*ac[k]+ac[k+1]);break
  }
  if(!lag){last=null;continue}
  const key=Math.round(69+12*Math.log2(f/lag/440))
  if(last&&last.key===key){last.seconds+=H/f;continue}
  const options=tuning.map((v,s)=>({s,f:key-v})).filter(n=>n.f>=0&&n.f<=22)
  const cost=n=>Math.abs(n.f-pos)+n.f*.18
  const note=options.sort((a,b)=>cost(a)-cost(b))[0]
  if(!note){last=null;continue}
  if(note.f)pos=note.f
  last={key,start:i/f,seconds:H/f,notes:[note]}
  out.push(last)
 }
 return out.filter(e=>e.seconds>=.055)
}
async function separate(L,R,ort){
 const root='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/'
 if(!ort)ort=await import(root+'ort.wasm.min.mjs')
 ort.env.wasm.wasmPaths=root;ort.env.wasm.numThreads=1
 const url='https://huggingface.co/StemSplitio/htdemucs-6s-onnx/resolve/main/htdemucs_6s_fp16weights.onnx'
 const model=await ort.InferenceSession.create(url,{executionProviders:['wasm'],graphOptimizationLevel:'basic'})
 const N=343980,overlap=N/4,stride=N-overlap
 const chunks=names.map(()=>[])
 let tail
 for(let start=0;start<L.length;start+=stride){
  const n=Math.min(N,L.length-start),final=start+n===L.length,count=final?n:stride
  postMessage({status:'Separating instruments · '+Math.round(start/L.length*100)+'%'})
  const input=new Float32Array(N*2)
  input.set(L.subarray(start,start+n));input.set(R.subarray(start,start+n),N)
  const result=await model.run({[model.inputNames[0]]:new ort.Tensor('float32',input,[1,2,N])})
  const tensor=result[model.outputNames[0]],data=tensor.data
  if(data.length!==12*N||!Number.isFinite(data[0]))throw Error('Unexpected model output')
  const next=[]
  for(let s=0;s<6;s++){
   const block=new Int16Array(count*2)
   for(let c=0;c<2;c++){
    const row=s*2+c,offset=row*N
    for(let i=0;i<count;i++){
     const t=tail&&i<overlap?i/overlap:1
     const v=data[offset+i]*t+(t===1?0:tail[row][i]*(1-t))
     block[2*i+c]=Math.max(-32768,Math.min(32767,Math.round(v*32768)))
    }
    if(!final)next.push(data.slice(offset+stride,offset+N))
   }
   chunks[s].push(new Blob([block]))
  }
  tail=next;tensor.dispose?.()
  if(final)break
 }
 await model.release()
 return Object.fromEntries(names.map((k,i)=>[k,new Blob(chunks[i])]))
}
self.onmessage=async({data:{L,R,channel,tuning}})=>{
 try{
  if(channel==='split')postMessage({stems:await separate(L,R)})
  else postMessage({guide:pitchGuide(L,R,channel,tuning)})
 }catch(e){postMessage({error:e.message||'Processing failed'})}
}
