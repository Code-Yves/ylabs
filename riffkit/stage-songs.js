import {exercise,standard,dropD} from './stage-chart.js?v=29'

// Each row is one bar of the source MusicXML. Durations are in twelfths
// of a quarter note to retain the exact triplet feel of the shuffle.
// After the duration come string/fret pairs (6 = low E or D). Empty = rest.
function score(bars){
  let tick=0
  const events=[]
  for(const bar of bars)for(const [duration,...shape] of bar){
    const notes=[]
    for(let i=0;i<shape.length;i+=2)notes.push({s:6-shape[i],f:shape[i+1]})
    if(notes.length)events.push({at:tick/12,len:duration/12,notes})
    tick+=duration
  }
  return {bars:bars.length,events}
}

export const songs=[
  {id:'iron-pulse',...exercise(),genre:'Heavy metal',colour:'#ff7843',
    rig:{amp:'chug',style:'Heavy metal',beat:0,kitTone:'metal',drive:82,depth:78,compression:50,reverb:0,double:30,drumPunch:50,drumReverb:26}},
  {id:'low-road',title:'Low Road',part:'Blues in E',colour:'#78cdfc',bpm:88,tuning:standard,
    rig:{amp:'clean',style:'Heavy metal',beat:0,kitTone:'arena',drive:0,depth:52,compression:34,reverb:24,double:10,drumPunch:46,drumReverb:24},
    ...score([
      [[6,6,0],[6],[6,6,3],[6,6,0],[12,5,0],[6,5,1],[6,5,2]],
      [[12,4,0],[6,5,0],[6,5,2],[6,5,1],[6,5,0],[6,6,3],[6]],
      [[6,6,0],[6,6,0],[12,6,3],[6,5,0],[6,6,3],[12,6,0]],
      [[12,5,2],[6,4,0],[6,5,2],[6,5,0],[6,5,1],[6,5,2],[6]]
    ])},
  {id:'porch-swing',title:'Porch Swing',part:'Shuffle in A',colour:'#ffcf6b',bpm:104,tuning:standard,
    rig:{amp:'clean',style:'Heavy metal',beat:2,kitTone:'arena',drive:0,depth:48,compression:44,reverb:16,double:0,drumPunch:46,drumReverb:24},
    ...score([
      [[8,5,0,4,2],[4,5,0],[8,4,4],[4,5,0,4,2],[8,4,4],[4,5,0],[12,5,0,4,2]],
      [[8,4,0,3,2],[4,4,0],[8,3,4],[4,4,0,3,2],[12,3,4],[8,4,0,3,2],[4,5,3]],
      [[8,5,0,4,2],[4,5,0],[8,4,4],[4,5,0],[8,4,5],[4,4,4],[12,5,0,4,2]],
      [[8,6,0,5,2],[4,6,0],[8,5,4],[4,6,0,5,2],[8,4,3],[4,4,2],[8,5,3],[4,6,0]]
    ])},
  {id:'blacktop',title:'Blacktop',part:'Heavy blues',colour:'#e4767e',bpm:112,tuning:dropD,
    rig:{amp:'chug',style:'Groove',beat:1,kitTone:'metal',drive:61,depth:66,compression:36,reverb:10,double:10,drumPunch:46,drumReverb:24},
    ...score([
      [[9,6,0],[3],[6,6,0],[6,6,0],[6,6,3,5,3],[6],[12,6,5,5,5]],
      [[6,6,0],[6],[6,6,0],[6,6,3],[6,6,5],[6,6,6],[6,6,7],[6]],
      [[9,6,0],[3],[6,6,0],[6,6,0],[6,6,5,5,5],[6],[12,6,3,5,3]],
      [[12,5,0,4,2],[6,5,3],[6,5,0],[6,6,6],[6,6,5],[6,6,3],[6]]
    ])},
  // Edvard Grieg, Peer Gynt Suite No. 1, op. 46, IV. G. Schirmer, New York, 1899, plate 14653, p. 14, Secondo, first four sounding bars. Guitar part one octave higher. https://urresearch.rochester.edu/institutionalPublicationPublicView.action?institutionalItemVersionId=17123
  {id:'mountain-king',title:'In the Hall of the Mountain King',shortTitle:'Mountain King',part:'Classical metal',colour:'#c79bff',bpm:138,tuning:standard,
    rig:{amp:'studio',style:'Heavy metal',beat:0,kitTone:'metal',drive:50,depth:54,compression:36,reverb:18,double:10,drumPunch:46,drumReverb:24},
    ...score([
      [[6,5,2],[6,5,4],[6,5,5],[6,4,2],[6,4,4],[6,5,5],[12,4,4]],
      [[6,4,3],[6,5,4],[12,4,3],[6,4,2],[6,5,3],[12,4,2]],
      [[6,5,2],[6,5,4],[6,5,5],[6,4,2],[6,4,4],[6,5,5],[6,4,4],[6,3,4]],
      [[6,3,2],[6,4,4],[6,5,5],[6,4,4],[24,3,2]]
    ])},
]
