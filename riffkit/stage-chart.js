// A part is measured in quarter notes. String 0 is the lowest string.
// Rehearsal speed never changes pitches or fingering.
export const standard=[40,45,50,55,59,64]
export const dropD=[38,45,50,55,59,64]
export const mod=(n,m)=>(n%m+m)%m
export const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const validFret=f=>Number.isInteger(f)&&f>=0&&f<=24
export const pitchName=n=>['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][mod(n,12)]
// Original four-bar rhythm drill. Each shape is played once per column.
// The short single-string accents between chord hits are palm muted.
export function exercise(){
  const events=[]
  const shapes=[
    [[0,1,3],[.75,1,3,1],[1,0,3],[2,0,3,1],[2.5,0,3,1],[3,1,5]],
    [[0,1,5],[1,2,5],[1.75,1,5,1],[2.5,1,5,1],[3,0,6]],
    [[0,1,3],[.5,1,3,1],[1,0,3],[2,0,3,1],[2.75,0,3,1],[3,1,5]],
    [[0,1,5],[.75,1,5,1],[1.5,2,5],[2.5,1,5],[3,0,3]]
  ]
  for(const [bar,row] of shapes.entries())for(const [beat,s,f,muted] of row){
    const notes=[{s,f}]
    if(!muted)notes.push({s:s+1,f:f+2})
    events.push({at:bar*4+beat,len:muted?.21:.73,notes,muted:!!muted})
  }
  for(const [i,e] of events.entries())e.len=Math.min(e.len,(events[i+1]?.at??16)-e.at-.04)
  return {title:'Iron Pulse',part:'Rhythm guitar',bpm:120,bars:4,tuning:standard,events}
}

export function region(chart,start=0,count=4){
  const bars=Math.min(count,chart.bars-start)
  const events=chart.events.filter(e=>e.at>=start*4&&e.at<(start+bars)*4)
    .map(e=>({...e,at:e.at-start*4,len:Math.min(e.len,(start+bars)*4-e.at),pitches:e.notes.map(n=>chart.tuning[n.s]+n.f).sort((a,b)=>a-b)}))
  return {events,beats:bars*4,start,bars,tuning:chart.tuning}
}

// Prefer explicit MusicXML fingering. Otherwise keep chords on adjacent
// strings with a short reach and minimize movement from the previous shape.
export function finger(notes,tuning,position=4){
  notes=[...notes].sort((a,b)=>a.key-b.key)
  if(notes.length>6)return null
  let best=null,cost=Infinity
  function visit(i,prev,shape,lo,hi,sum){
    if(sum>=cost)return
    if(i===notes.length){cost=sum;best=shape;return}
    const item=notes[i]
    for(let s=prev+1;s<=6-(notes.length-i);s++){
      const f=item.key-tuning[s]
      if(!validFret(f)||(item.string!==undefined&&item.string!==s))continue
      const a=f?Math.min(lo,f):lo,b=f?Math.max(hi,f):hi
      const extra=(f?Math.abs(f-position)*.8+f*.18:.8)+(prev<0?0:(s-prev-1)*4)+Math.max(0,b-a-3)*4
      visit(i+1,s,shape.concat({s,f}),a,b,sum+extra)
    }
  }
  visit(0,-1,[],99,0,0)
  return best
}
export function mapTrack(track,tuning,title,bpm){
  const events=[]
  let position=4,unmapped=0
  for(const cluster of track.groups){
    const explicit=cluster.every(n=>Number.isInteger(n.string)&&validFret(n.fret)&&n.string>=0&&n.string<6)
    const shape=explicit?cluster.map(n=>({s:n.string,f:n.fret})):finger(cluster,tuning,position)
    if(!shape||new Set(shape.map(n=>n.s)).size!==shape.length){unmapped++;continue}
    const fretted=shape.filter(n=>n.f).map(n=>n.f)
    if(fretted.length)position=Math.min(...fretted)
    const at=cluster[0].at
    events.push({at,len:clamp(Math.max(...cluster.map(n=>n.len)),.06,8),notes:shape})
  }
  if(!events.length)throw Error('No playable notes on this track. Try a different part or tuning.')
  const bars=Math.floor(events.at(-1).at/4)+1
  if(!Number.isFinite(bars)||bars>2000)throw Error('Choose a shorter part, up to 2,000 bars.')
  // A new pick on a string ends its previous note, even for overlapping MIDI.
  const next=tuning.map(()=>Infinity)
  for(let i=events.length-1;i>=0;i--){
    const e=events[i]
    for(const n of e.notes){
      e.len=Math.min(e.len,next[n.s]-e.at)
      next[n.s]=e.at
    }
  }
  return {title,part:track.name,bars,tuning,bpm,events,unmapped}
}
function group(name,notes){
  const groups=[]
  for(const n of notes.sort((a,b)=>a.at-b.at)){
    const g=groups.at(-1)
    if(!g||n.at-g[0].at>.045)groups.push([n])
    else if(!g.some(v=>v.key===n.key&&v.string===n.string))g.push(n)
  }
  return {name,groups}
}
function done(tracks,bpm){
  tracks=tracks.filter(t=>t.groups.length)
  if(!tracks.length)throw Error('No pitched notes found. Choose a guitar part in 4/4.')
  return {tracks,bpm:clamp(Math.round(bpm||120),40,180)}
}
const bad=()=>{throw Error('This MIDI file is incomplete or unsupported. Use a standard type 0 or 1 file.')}
const meterError=()=>{throw Error('This version plays 4/4. Export a short section in 4/4 and try again.')}
export function parseMidi(buffer){
  const data=new DataView(buffer),decoder=new TextDecoder()
  let p=0,limit=buffer.byteLength,tempo=0,total=0
  const bytes=n=>{if(n<0||p+n>limit)bad();p+=n;return p-n}
  const byte=()=>data.getUint8(bytes(1)),short=()=>data.getUint16(bytes(2)),long=()=>data.getUint32(bytes(4))
  const string=n=>decoder.decode(new Uint8Array(buffer,bytes(n),n))
  function vlq(){
    let n=0
    for(let i=0;i<4;i++){const b=byte();n=n*128+(b&127);if(b<128)return n}
    bad()
  }
  if(string(4)!=='MThd')bad()
  const size=long(),type=short(),count=short(),ppq=short()
  if(size<6||type>1||count>256||!ppq||ppq>32767)bad()
  bytes(size-6)
  const tracks=[]
  for(let track=0;track<count;track++){
    if(string(4)!=='MTrk')bad()
    const length=long()
    limit=p+length
    if(limit>buffer.byteLength)bad()
    let tick=0,running=0,name=''
    const open=new Map(),parts=new Map()
    while(p<limit){
      tick+=vlq()
      let cmd=byte()
      if(cmd<128){if(!running)bad();p--;cmd=running}
      else if(cmd<240)running=cmd
      if(cmd===255){
        const meta=byte(),n=vlq()
        if(meta===3){name=string(n).trim().slice(0,60);continue}
        const at=bytes(n)
        if(meta===81&&n===3&&!tempo)tempo=60000000/(data.getUint16(at)*256+data.getUint8(at+2))
        if(meta===88&&n>=2&&(data.getUint8(at)!==4||data.getUint8(at+1)!==2))meterError()
        continue
      }
      if(cmd===240||cmd===247){bytes(vlq());running=0;continue}
      if(cmd>=240)bad()
      const kind=cmd>>4,ch=cmd&15,key=byte(),v=(kind===12||kind===13)?0:byte()
      if(key>127||v>127)bad()
      if(ch===9||![8,9].includes(kind))continue
      const id=ch*128+key,old=open.get(id),at=tick/ppq
      if(old){old.len=Math.max(.04,at-old.at);open.delete(id)}
      if(kind===9&&v){
        if(++total>32000)throw Error('Export just the guitar part or a shorter section.')
        const note={key,at,len:.4}
        if(!parts.has(ch))parts.set(ch,[])
        parts.get(ch).push(note);open.set(id,note)
      }
    }
    limit=buffer.byteLength
    for(const [channel,row] of parts)tracks.push(group((name||'Track '+(track+1))+(parts.size>1?' · Ch '+(channel+1):''),row))
  }
  return done(tracks,tempo)
}
export function parseXML(text){
  if(/<!ENTITY/i.test(text))throw Error('Re-export as uncompressed MusicXML without embedded entities.')
  const doc=new DOMParser().parseFromString(text,'application/xml')
  if(doc.documentElement.localName!=='score-partwise'||doc.querySelector('parsererror'))throw Error('Choose an uncompressed partwise MusicXML file.')
  const names=new Map([...doc.querySelectorAll('score-part')].map(x=>[x.getAttribute("id"),x.querySelector('part-name')?.textContent?.trim().slice(0,60)]))
  const tracks=[]
  for(const part of doc.querySelectorAll('score-partwise > part')){
    const notes=[]
    let bar=0,div=1
    for(const measure of part.querySelectorAll('measure')){
      let pos=0,last=0
      for(const n of measure.children){
        const val=s=>n.querySelector(s)?.textContent
        if(n.localName==='attributes'){
          if(val('divisions'))div=+val('divisions')
          if(!(div>0))throw Error('Missing time divisions.')
          if(val('time beats')&&(+val('time beats')!==4||+val('time beat-type')!==4))meterError()
        }
        const duration=Number(val('duration')||0)/div
        if(!Number.isFinite(duration)||duration<0)throw Error('Invalid duration.')
        if(n.localName==='backup')pos-=duration
        if(n.localName==='forward')pos+=duration
        if(n.localName!=='note'||n.querySelector('grace'))continue
        if(!n.querySelector('chord')){last=pos;pos+=duration}
        if(n.querySelector('rest,tie[type="stop"],tied[type="stop"]'))continue
        const f=val('technical fret'),s=val('technical string')
        const key=(+val('octave')+1)*12+({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[val('step')]+Number(val('alter')||0)
        if(!Number.isFinite(key)&&f===undefined)continue
        notes.push({key,at:bar*4+Math.max(0,last),len:duration,string:s!==undefined?6-Number(s):undefined,fret:f!==undefined?+f:undefined})
      }
      bar++
    }
    // Some exporters repeat all notes on a second tablature staff.
    const tab=notes.filter(n=>Number.isInteger(n.string)&&validFret(n.fret))
    const tabKeys=new Set(tab.map(n=>n.at+':'+n.key))
    const onlyTab=tab.length&&notes.every(n=>n.string!==undefined||tabKeys.has(n.at+':'+n.key))
    tracks.push(group(names.get(part.getAttribute("id"))||'Part '+(tracks.length+1),onlyTab?tab:notes))
  }
  return done(tracks,Number(doc.querySelector('sound[tempo]')?.getAttribute('tempo')||doc.querySelector('per-minute')?.textContent))
}

