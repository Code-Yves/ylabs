import {drafts,Journal} from './recovery.js?v=56'

const $=id=>document.getElementById(id)
const when=date=>new Date(date).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
export function describeDraft(status){
  const el=$('draftState')
  el.textContent={pending:'Unsaved',protected:'Local draft',error:'Draft unavailable',saved:'Saved'}[status]
  el.dataset.state=status
  el.title={pending:'Saving a local recovery copy',protected:'Recoverable on this device. Save to keep it in your library.',
    error:'Could not store a recovery copy. Save or export now.',saved:'Saved to your library on this device.'}[status]
}
export function recoveryPanel({dialog,closeDialog,available,resume,pause,esc,icon}){
  const banner=$('draftBanner'),title=$('draftTitle'),button=$('draftReview')
  let sequence=0
  const kind=d=>d.recording?d.song?'Interrupted lead':'Interrupted riff':d.edits?'Pending arrangement':d.song?'Song':'Riff'
  async function refresh(){
    const n=++sequence
    try{
      const rows=await drafts()
      if(n!==sequence)return []
      banner.hidden=!rows.length
      if(rows.length){
        title.textContent=rows.length===1?rows[0].name:rows.length+' unfinished drafts'
        $('draftTime').textContent=rows.length===1?kind(rows[0])+' · '+when(rows[0].date):'Saved locally on this device'
        button.textContent=rows.length===1?'Resume':'Review drafts'
        $('draftDelete').hidden=rows.length!==1
        button.onclick=()=>rows.length===1?open(rows[0]):review(rows)
        $('draftDelete').onclick=()=>confirm(rows[0])
      }
      return rows
    }catch{banner.hidden=true;return []}
  }
  function open(row){
    if(!available())return
    closeDialog();pause();resume(row)
  }
  function confirm(row){
    if(!available())return
    pause()
    dialog('Discard draft?', '<p>This removes the unfinished copy of “'+esc(row.name)+'” on this device. Saved riffs and songs stay in your library.</p>'+
      '<div class="actions"><button class="outline" id="keepDraft">Keep draft</button><button class="outline danger" id="discardDraft">Discard draft</button></div>')
    $('keepDraft').onclick=closeDialog
    $('discardDraft').onclick=async e=>{
      const b=e.currentTarget;b.disabled=true
      try{
        const draft=new Journal(undefined,row)
        if(!await draft.access){await draft.close(false);throw Error('Draft in use.')}
        await draft.close()
        if(b.isConnected)closeDialog()
      }
      catch{if(b.isConnected)$('content').textContent='Could not discard this draft. It may have changed in another tab.'}
      await refresh()
    }
  }
  function review(rows){
    if(!available())return
    pause()
    dialog('Local drafts','<div class="draftRows"></div><p class="caption">Resume opens a copy. Save it to keep it in your library.</p>')
    const list=$('content').querySelector('.draftRows')
    for(const row of rows){
      const item=document.createElement('div')
      item.className='draftLine'
      item.innerHTML='<button class="plain resumeItem"><b>'+esc(row.name)+'</b><small>'+kind(row)+' · '+when(row.date)+'</small></button>'+
        '<button class="plain removeItem" aria-label="Discard draft '+esc(row.name)+'">'+icon('Trash2')+'</button>'
      item.firstElementChild.onclick=()=>open(row)
      item.lastElementChild.onclick=()=>confirm(row)
      list.append(item)
    }
  }
  window.addEventListener('pageshow',refresh)
  window.addEventListener('focus',()=>{if(available())refresh()})
  refresh()
  return refresh
}
