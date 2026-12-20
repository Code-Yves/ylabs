// The links and wordmark are static. Only decorative elements use JavaScript.
(() => {
'use strict';
const svg = (box, classes, inside) => '<svg viewBox="'+box+'" class="'+classes+'" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+inside+'</svg>';
const star = (x,y,r=3) => '<path d="M0 -10Q.8 -.8 10 0Q.8 .8 0 10Q-.8 .8-10 0Q-.8 -.8 0-10Z" transform="translate('+x+' '+y+') scale('+r/10+')" fill="currentColor" stroke="none"/>';
const dot = (x,y,r=1)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" stroke="none" fill="currentColor"/>';
const backdrop = document.querySelector('.atmosphere');
const pathNum = v=>Number(v.toFixed(2));

function makeStars(){
  let state = 300;
  const rand = ()=> {state = (1664525 * state + 1013904223)>>>0;return state/4294967296;};
  let stars='';
  for(let i=0;i<163;i++){
    const x=pathNum(rand()*1600),y=pathNum(rand()*1000),r=pathNum(.38+rand()*.91);
    const op=(.09+.46*rand()).toFixed(2);
    stars+='<g opacity="'+op+'">'+(i%28===0 ? star(x,y,2.4):dot(x,y,r))+'</g>';
  }
  document.querySelector('.dust').innerHTML=svg('0 0 1600 1000','stars',stars).replace('viewBox','preserveAspectRatio="xMidYMid slice" viewBox');
}

function halo(){
  let lines='<defs><linearGradient id="light" x1=".12" y1=".07" x2=".78" y2=".95"><stop stop-color="#81c2fb"/><stop offset=".4" stop-color="#bcadff"/><stop offset=".69" stop-color="#6f67fc"/><stop offset="1" stop-color="#eaa6dc"/></linearGradient></defs>';
  for(let n=0;n<30;n++){
    let path='';
    const f=n/29;
    for(let a=0;a<361;a+=1.5){
      const t=a*Math.PI/180;
      const r=143+f*31+Math.sin(t*3+f*4)*21+Math.sin(t*2-f*2)*9+Math.cos(t-f*6)*7;
      path+=(a===0?'M':'L')+pathNum(Math.cos(t)*r)+' '+pathNum(Math.sin(t)*r);
    }
    lines+='<path d="'+path+'Z" stroke="url(#light)" stroke-width=".8" opacity="'+(.28+.48*f)+'"/>';
  }
  return svg('-220 -220 440 440','halo',lines);
}

makeStars();
document.querySelector('.signature').insertAdjacentHTML('afterbegin',halo());
const media = matchMedia('(prefers-reduced-motion: reduce)');
if (matchMedia('(hover: hover)').matches){
  let raf;
  window.addEventListener('pointermove',e=>{
    if(media.matches || raf) return;
    raf=requestAnimationFrame(()=>{
      backdrop.style.setProperty('--dx', (e.clientX/innerWidth-.5)*22+'px');
      backdrop.style.setProperty('--dy', (e.clientY/innerHeight-.5)*16+'px');
      raf=null;
    });
  });
}

})();
