// Original Rook pieces. The same silhouettes are used on the board and in the player rows.
const base = (inset=0) => `
  <g transform="translate(32 0) scale(${1-inset/25} 1) translate(-32 0)">
    <path d="M14 46Q9 50 9 55v1q0 2 2 2h42q2 0 2-2v-1q0-5-5-9Z"/>
    <path class="shade" d="M9 54h38q2-3-1-8h3q6 5 5 11H10Z"/>
    <path class="rim" d="M11 54h42"/>
  </g>`
const forms = {
  p: `
    <path d="M17 49q9-10 9-18a10.5 10.5 0 1 1 12 0q0 8 9 18Z"/>
    <path class="shade" d="M36 13a10 10 0 0 1 1 17q0 9 8 17h-8q-5-9-5-18c7-3 8-10 4-16"/>
    <path class="band" d="M23 34q-1-3 2-4h14q3 1 2 4l-1 1H24Z"/>
    ${base(5)}`,
  r: `
    <path d="M12 10h9v7h6v-7h10v7h6v-7h9v13l-6 6v14l4 4H14l4-4V29l-6-6Z"/>
    <path class="shade" d="M46 11h5v12l-6 6v15l3 2h-9V28l5-5h2Z"/>
    <path class="rim" d="M14 23h36M18 28h28M19 42h26"/>
    ${base(1)}`,
  b: `
    <circle cx="32" cy="9" r="4"/>
    <path d="M15 48q9-6 9-11c-14-10-4-19 8-26q5 3 8 6l-10 12 13-9q9 10-3 17 0 5 9 11Z"/>
    <path class="shade" d="M42 22q7 8-3 15 0 6 7 10h-9l-3-12q7-5 8-13Z"/>
    <rect x="20" y="36" width="24" height="5.5" rx="2.75"/>
    ${base(1.5)}`,
  n: `
    <path d="M14 48c1-7 11-10 14-19l-11 8q-3 2-6-1l-3-4q-2-3 1-6l12-13 1-7 8 5q21 0 23 36Z"/>
    <path class="shade" d="M29 12q18 1 21 34H39q5-20-10-34Z"/>
    <path class="rim" d="M29 12q15 8 14 32"/>
    <path class="detail" d="m19 21 7-3q-2 6-7 3m-8 9 3-3q2 3-3 3"/>
    <path class="rim" d="m11 35 4-2M25 31q5-3 5-6"/>
    ${base()}`,
  q: `
    <path d="m9 20 14 11-3-18 8 14 4-18 5 18 8-14-3 18 13-11-8 20 2 7H15l2-7Z"/>
    <path class="shade" d="m40 35 12-11-6 16 2 6h-9Z"/>
    <path class="rim" d="M17 40q15-4 30 0m-31 4q16-3 32 0"/>
    <circle cx="9" cy="19" r="3.4"/><circle cx="20" cy="12" r="3.4"/>
    <circle cx="32" cy="8" r="3.6"/><circle cx="44" cy="12" r="3.4"/><circle cx="55" cy="19" r="3.4"/>
    ${base()}`,
  k: `
    <path stroke-width="4" d="M32 4v13M26 9h12"/>
    <path d="M32 39C24 32 18 16 32 16s8 16 0 23Z"/>
    <path d="M14 47l2-7C2 29 12 13 25 23q5 4 7 13 2-9 7-13c13-10 23 6 9 17l2 7Z"/>
    <path class="shade" d="M45 22q8 11-6 16v8h10l-2-6q14-15-2-18Z"/>
    <path class="rim" d="M16 40q16-6 32 0m-33 4q17-5 34 0"/>
    ${base()}`
}
const strokes = {
  plus:'M12 5v14M5 12h14',
  settings:'M9.45 3.6 10 2h4l.55 1.6a2.4 2.4 0 0 0 3.16 1.32l1.54-.7 2 3.5-1.32 1.1a2.4 2.4 0 0 0 0 3.6l1.32 1.1-2 3.5-1.54-.7a2.4 2.4 0 0 0-3.16 1.32L14 19.3h-4l-.55-1.66a2.4 2.4 0 0 0-3.16-1.32l-1.54.7-2-3.5 1.32-1.1a2.4 2.4 0 0 0 0-3.6l-1.32-1.1 2-3.5 1.54.7A2.4 2.4 0 0 0 9.45 3.6Z M15.3 10.65a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 1 1 6.6 0',
  undo:'M8.5 4 3 9.5 8.5 15 M3.5 9.5H15a5.2 5.2 0 0 1 0 10.4h-4',
  hint:'M9 17c0-4-3.6-4-3.6-8.3a6.6 6.6 0 0 1 13.2 0C18.6 13 15 13 15 17Z M10 20.5h4',
  history:'M3 4.5v5h5M3.4 9A9 9 0 1 1 4 16M12 7.5V12l3.5 2.3',
  flag:'M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0',
  close:'m6 6 12 12M6 18 18 6',
  check:'m5 12 4.5 4.5L19 7'
}
export function glyph(name) {
  return `<svg class="glyph" aria-hidden="true" viewBox="0 0 24 24"><path ${name==='settings'?'transform="translate(0 1.35)"':''} d="${strokes[name]}"/></svg>`
}
export function piece(color, type) {
  return `<svg class="piece ${color}" viewBox="0 0 64 64" aria-hidden="true">${forms[type]}</svg>`
}
