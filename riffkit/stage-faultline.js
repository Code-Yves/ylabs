import {dropD} from './stage-chart.js?v=29'

// The chart is a set of targets for the recorded takes. It never triggers
// sounds. Times are quarter notes relative to a section or a performance.
const guitar=[],melody=[]
const hit=(bar,beat,len,fret,muted=false,dyad=false)=>{
  const notes=dyad?[{s:0,f:fret},{s:1,f:fret}]:[{s:0,f:fret}]
  guitar.push({at:bar*4+beat,len,notes,muted})
}
function stopTime(bar){
  // Pick the low D. The very short sympathetic string noises between
  // attacks aren't new strums.
  for(const step of [0,1,3,5,6,7])hit(bar,step/4,.2,0,true)
}
function verse(bar){
  for(const [t,fret] of [[0,0],[.5,0],[1,3],[1.5,5],[2,3],[2.5,3],[3,0],[3.5,5]])
    hit(bar,t,t===3.5?.91:.41,fret,t<1||t===3)
  hit(bar+1,.5,.41,5)
  // The higher D and C pair can be played on the A string.
  for(const [t,s,f] of [[1,1,5],[1.5,1,3],[2,0,5],[2.5,1,3],[3,1,5],[3.5,1,3]])
    guitar.push({at:(bar+1)*4+t,len:.42,notes:[{s,f}]})
}
for(const start of [0,12,16])for(let i=0;i<4;i++)stopTime(start+i)
stopTime(30)
for(const [bar,fret] of [[1,3],[13,5],[16,3],[17,5],[18,3]])hit(bar,2,1.83,fret,false,true)
for(const bar of [3,19])hit(bar,3,.92,3,false,true)
for(const start of [4,6,28])verse(start)
for(const start of [8,20,24]){
  for(const [i,fret] of [0,3,5].entries())hit(start+i,0,3.89,fret,false,true)
  guitar.push({at:(start+3)*4,len:3.86,notes:[{s:1,f:3},{s:2,f:5}]})
}
hit(31,0,3.61,0,false,true)
guitar.sort((a,b)=>a.at-b.at)

// Bends show the starting fret. Accept the starting note or the
// destination when the player gets there before the analysis window.
function line(bar,notes){
  for(const [offset,len,s,f,bend] of notes)
    melody.push({at:bar*4+offset,len,notes:[{s,f}],bend})
}
const answer=[[.12,.37,3,7],[.5,.5,4,6],[1,.48,4,8],[1.48,.58,4,6],
 [2.06,.98,4,5],[3.04,.96,3,7],[4,.95,3,5],[4.98,.42,3,5],[5.45,6.6,3,7]]
line(2,[...answer.slice(0,-1),[5.45,2.36,3,7]])
const hook=[[.13,2.92,5,15,2],[3.13,.94,5,15],[4.13,3.73,5,13],
 [8,1.54,5,15],[9.6,1.43,5,13],[11.13,.92,4,13],[12.08,3.7,4,15]]
line(8,hook)
line(16,[[.18,.82,3,7],[1,.96,4,6],[1.96,1,4,6],[2.96,.98,4,8],
 [3.94,.93,5,5],[4.98,1.03,3,7],[6.03,4.9,3,7]])
line(20,[[.19,.86,3,7],[1.06,.96,4,6],[2.04,.9,4,8],[2.98,.94,4,8,2],
 [3.98,.98,5,5],[5,1,3,7],[6,.5,3,7],[6.51,.44,4,6],[7.02,7.93,4,8,2]])
line(24,hook)
line(28,answer)
export const faultline={
  id:'faultline',title:'Faultline',genre:'Groove metal',colour:'#ff834f',bpm:112,bars:32,
  part:'Rhythm guitar',tuning:dropD,events:guitar,
  sections:[['Intro',0],['Verse',4],['Chorus',8],['Breakdown',12],['Solo',16],['Final chorus',24],['Outro',28]],
  rig:{amp:'chug',style:'Groove',beat:0,kitTone:'metal',drive:73,depth:70,compression:33,reverb:14,double:0,drumPunch:50,drumReverb:25},
  lead:{events:melody,voice:{amp:'studio',drive:57,depth:49,compression:47,reverb:34}}
}

