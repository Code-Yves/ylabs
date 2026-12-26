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
    rig:{amp:'chug',style:'Heavy metal',beat:0,kitTone:'metal',drive:82,depth:78,compression:50,reverb:16,double:15,drumPunch:52,drumReverb:32}},
  {id:'low-road',title:'Low Road',part:'Blues in E',colour:'#78cdfc',bpm:88,tuning:standard,
    rig:{amp:'clean',style:'Heavy metal',beat:0,kitTone:'arena',drive:0,depth:52,compression:36,reverb:38,double:0,drumPunch:32,drumReverb:29},
    ...score([
      [[6,6,0],[6],[6,6,3],[6,6,0],[12,5,0],[6,5,1],[6,5,2]],
      [[12,4,0],[6,5,0],[6,5,2],[6,5,1],[6,5,0],[6,6,3],[6]],
      [[6,6,0],[6,6,0],[12,6,3],[6,5,0],[6,6,3],[12,6,0]],
      [[12,5,2],[6,4,0],[6,5,2],[6,5,0],[6,5,1],[6,5,2],[6]]
    ])},
  {id:'porch-swing',title:'Porch Swing',part:'Shuffle in A',colour:'#ffcf6b',bpm:104,tuning:standard,
    rig:{amp:'clean',style:'Heavy metal',beat:2,kitTone:'arena',drive:0,depth:48,compression:41,reverb:29,double:0,drumPunch:33,drumReverb:25},
    ...score([
      [[8,5,0,4,2],[4,5,0],[8,4,4],[4,5,0,4,2],[8,4,4],[4,5,0],[12,5,0,4,2]],
      [[8,4,0,3,2],[4,4,0],[8,3,4],[4,4,0,3,2],[12,3,4],[8,4,0,3,2],[4,5,3]],
      [[8,5,0,4,2],[4,5,0],[8,4,4],[4,5,0],[8,4,5],[4,4,4],[12,5,0,4,2]],
      [[8,6,0,5,2],[4,6,0],[8,5,4],[4,6,0,5,2],[8,4,3],[4,4,2],[8,5,3],[4,6,0]]
    ])},
  {id:'blacktop',title:'Blacktop',part:'Heavy blues',colour:'#e4767e',bpm:112,tuning:dropD,
    rig:{amp:'chug',style:'Groove',beat:1,kitTone:'metal',drive:61,depth:66,compression:37,reverb:18,double:5,drumPunch:51,drumReverb:31},
    ...score([
      [[9,6,0],[3],[6,6,0],[6,6,0],[6,6,3,5,3],[6],[12,6,5,5,5]],
      [[6,6,0],[6],[6,6,0],[6,6,3],[6,6,5],[6,6,6],[6,6,7],[6]],
      [[9,6,0],[3],[6,6,0],[6,6,0],[6,6,5,5,5],[6],[12,6,3,5,3]],
      [[12,5,0,4,2],[6,5,3],[6,5,0],[6,6,6],[6,6,5],[6,6,3],[6]]
    ])},
  // Edvard Grieg, Peer Gynt Suite No. 1, op. 46, IV. G. Schirmer, New York, 1899, plate 14653, p. 14, Secondo, first four sounding bars. Guitar part one octave higher. https://urresearch.rochester.edu/institutionalPublicationPublicView.action?institutionalItemVersionId=17123
  {id:'mountain-king',title:'In the Hall of the Mountain King',shortTitle:'Mountain King',part:'Classical metal',colour:'#c79bff',bpm:138,tuning:standard,
    rig:{amp:'studio',style:'Heavy metal',beat:0,kitTone:'metal',drive:50,depth:54,compression:36,reverb:25,double:10,drumPunch:50,drumReverb:35},
    ...score([
      [[6,5,2],[6,5,4],[6,5,5],[6,4,2],[6,4,4],[6,5,5],[12,4,4]],
      [[6,4,3],[6,5,4],[12,4,3],[6,4,2],[6,5,3],[12,4,2]],
      [[6,5,2],[6,5,4],[6,5,5],[6,4,2],[6,4,4],[6,5,5],[6,4,4],[6,3,4]],
      [[6,3,2],[6,4,4],[6,5,5],[6,4,4],[24,3,2]]
    ])},
]

// Single-note response lines written for these rhythm charts. In each
// hand position, the held notes leave space to hear the next downbeat.
// [time in twelfths, string, fret, pick strength, expressive sustain].
const leads={
  'iron-pulse':[
    [[12,2,8,1.1,1],[6,2,11],[6,1,10],[6,2,11],[6,2,8,.8],[12,3,7,1,1]],
    [[6],[6,3,7,.75],[6,3,10],[6,2,8],[6,2,10],[6,2,8,.78],[12,2,11,1,1]],
    [[12,2,8,1,1],[6,2,11],[6,1,10],[6,1,13,1.05],[6,1,10],[12,2,10,.94,1]],
    [[6,1,10],[6,2,10,.84],[6,2,11],[6,2,8,.85],[6,3,10],[18,2,8,1,1]]
  ],
  'low-road':[
    [[6],[6,3,12,.84],[6,3,14],[6,2,12,.79],[12,2,15,1,1],[6,2,12],[6]],
    [[12,1,12,1,1],[6,2,15],[6,2,12,.74],[6,3,14],[6,3,12,.88],[12,4,14,1,1]],
    [[6],[6,3,12,.82],[6,3,14],[6,2,12],[18,1,12,1.04,1],[6,2,15,.77]],
    [[6,2,12],[6],[6,3,14,.95],[6,3,12,.74],[6,3,13,.81],[12,4,14,1,1],[6]]
  ],
  'porch-swing':[
    [[8,1,5,1,1],[4,2,8,.71],[8,2,5],[4,3,7,.75],[12,3,5,.94,1],[8,3,6,.88],[4,4,7]],
    [[8],[4,3,5,.83],[8,3,7],[4,2,7,.9],[8,2,5,.9],[4,3,7,.8],[12,3,5,.91,1]],
    [[8,1,5,1,1],[4,2,8,.8],[8,2,5],[4,3,7,.78],[8,2,5,.87],[4,2,8],[12,1,5,1,1]],
    [[12,2,5],[8,3,7],[4,3,5,.85],[8,3,4,.9],[4,3,5,.76],[8,4,7,1],[4,2,5,.82]]
  ],
  blacktop:[
    [[18,1,5,1.08,1],[6,2,8,.78],[6,2,6],[6,3,7,.85],[12,2,8,1,1]],
    [[6],[6,3,5,.8],[6,3,7],[6,2,6],[6,2,8,1],[6,2,9,.82],[12,1,5,1,1]],
    [[12,1,8,1.03,1],[6,1,5],[6,2,6,.77],[6,2,8,.96],[6,2,6,.87],[12,3,7,1,1]],
    [[6,1,5],[6,1,8,.92],[6,1,5],[6,2,8,.83],[6,2,6,.85],[18,3,7,1,1]]
  ],
  'mountain-king':[
    [[12,1,7,1.05,1],[6,2,7],[6,2,10],[6,1,9],[6,2,10,.84],[12,2,7,1,1]],
    [[6,2,6],[6,3,6,.87],[12,2,6,1],[6,2,5],[6,3,5,.85],[12,2,5,1]],
    [[6,2,7],[6,2,10,.85],[6,1,7],[6,1,9,.91],[6,1,10],[6,1,7,.84],[12,1,9,1,1]],
    [[6,1,5,.92],[6,2,7,.81],[6,2,10,.95],[6,1,9,.91],[18,1,5,1,1],[6,2,7,.78]]
  ]
}
const leadAmps={
  'iron-pulse':['industrial',66,42,43,23],
  'low-road':['industrial',24,33,36,25],
  'porch-swing':['clean',0,47,43,20],
  'blacktop':['studio',53,41,42,21],
  'mountain-king':['industrial',57,44,42,30]
}
export function phrase(song,role){
  if(role!=='lead'||!song.lead)return song
  return {...song,events:song.lead.events,role:'lead'}
}
for(const song of songs){
  const events=[]
  let tick=0
  for(const bar of leads[song.id]){
    for(const [duration,string,fret,velocity=.97,vibrato=0] of bar){
      if(string)events.push({at:tick/12,len:duration/12,notes:[{s:6-string,f:fret}],velocity,vibrato})
      tick+=duration
    }
    if(tick%48!==0)throw Error('Invalid bar for '+song.id)
  }
  const [amp,drive,depth,compression,reverb]=leadAmps[song.id]
  song.lead={events,voice:{amp,drive,depth,compression,reverb}}
}
