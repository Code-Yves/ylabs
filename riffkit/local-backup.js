import {folderQueue} from './folder.js?v=26'
import * as store from './library.js?v=26'
import {makeBackup,inspectBackup,restoreBackup} from './backup.js?v=26'
const $=id=>document.getElementById(id)
const showMessage=(id,msg='',error=false)=>{
  $(id).textContent=msg;$(id).hidden=!msg;$(id).dataset.error=String(error)
}
const count=(n,label)=>n+' '+label+(n===1?'':'s')
const totals=(r,s)=>count(r,'riff')+' · '+count(s,'song')
const failure=e=>e.name==='QuotaExceededError'?'This device is out of space. Free some space and try again.':
  e instanceof TypeError?'Could not read this recording. Try the original backup file.':e.message
export function installBackup(idle){
  const panel=$('backupPanel')
  let busy=false,file=null,restore=null,localCount=0
  const fileMsg=(msg,error)=>showMessage('fileMessage',msg,error)
  const folderHelp=$('folderInfo').textContent
  const folders=folderQueue({store,canSync:()=>idle()&&!busy,update(label,lamp){
    $('backupShort').textContent=lamp==='error'?'Backup failed':folders.name?'Folder on':'On this device'
    $('backupStatus').textContent=folders.name?label:''
    showMessage('folderMessage',folders.name?label:'',lamp==='error')
    controls()
  }})
  $('pickFolder').onclick=async()=>{
    try{
      const dir=await window.showDirectoryPicker({id:'riffkit',mode:'readwrite'})
      folders.connect(dir)
    }catch(e){if(e.name!=='AbortError')showMessage('folderMessage','Choose a folder you can write to and allow access.',true)}
  }
  $('saveFolder').onclick=async()=>{
    try{folders.add((await store.list()).map(d=>d.id))}
    catch(e){showMessage('folderMessage',failure(e),true)}
  }
  $('stopFolder').onclick=()=>folders.disconnect()
  $('retryFolder').onclick=()=>folders.retry()
  function controls(){
    $('folderSetup').hidden=!window.showDirectoryPicker
    $('folderInfo').textContent=folders.name?'Saving new versions to “'+folders.name+'” until you leave this page. Restore a version using Restore from file.':folderHelp
    $('pickFolder').hidden=!!folders.name
    $('stopFolder').hidden=$('saveFolder').hidden=!folders.name
    $('retryFolder').hidden=!folders.failed
    $('stopFolder').disabled=folders.busy
    $('saveFolder').disabled=folders.busy||!localCount||folders.failed
    $('makeFile').disabled=busy||!localCount
    $('restoreFile').disabled=busy
    $('closeBackup').disabled=busy
  }
  async function refresh(){
    try{
      const items=await store.list()
      localCount=items.length
      const songs=items.filter(d=>d.song).length
      $('backupCount').textContent=totals(localCount-songs,songs)+' on this device'
    }catch{$('backupCount').textContent='Device storage unavailable'}
    controls()
  }
  function resetFile(){
    if($('getFile').hasAttribute('href'))URL.revokeObjectURL($('getFile').href)
    $('getFile').removeAttribute('href')
    file=null;restore=null
    $('fileReady').hidden=true;$('fileActions').hidden=false
    fileMsg()
  }
  function readyFile(description,importing){
    $('fileDescription').textContent=description
    $('fileActions').hidden=true;$('fileReady').hidden=false
    $('getFile').hidden=importing
    $('applyFile').hidden=!importing
    $('fileCancel').textContent=importing?'Cancel':'Done'
    let share=false
    try{share=!importing&&navigator.canShare?.({files:[file]})&&!!navigator.share}catch{}
    $('shareFile').hidden=!share
    $('getFile').className=share?'outline':'primary'
    $('getFile').textContent=share?'Download':'Download backup'
    fileMsg()
  }
  async function fileJob(action){
    if(busy)return
    busy=true;controls()
    try{await action()}
    catch(e){resetFile();fileMsg(failure(e),true)}
    finally{busy=false;await refresh()}
  }
  $('makeFile').onclick=()=>fileJob(async()=>{
    fileMsg('Preparing your backup…')
    const list=await store.list()
    const skipped=[]
    const blob=await makeBackup(list,store.packed,(n,m)=>fileMsg('Preparing '+n+' of '+m+'…'),item=>skipped.push(item.name))
    file=new File([blob],'RiffKit-'+new Date().toISOString().slice(0,10)+'.riffkit',{type:blob.type})
    $('getFile').href=URL.createObjectURL(file)
    $('getFile').download=file.name
    readyFile(count(list.length-skipped.length,'recording')+' · '+(file.size/1048576).toFixed(1)+' MB. Save this file to finish your backup.',false)
    if(skipped.length)fileMsg('Could not include '+skipped.join(', ')+'. Open and save again, or export those recordings separately.',true)
  })
  $('shareFile').onclick=async()=>{
    try{await navigator.share({files:[file],title:'RiffKit backup'})}
    catch(e){if(e.name!=='AbortError')fileMsg('Sharing is unavailable. Download the backup and save it to your device.')}
  }
  $('fileCancel').onclick=resetFile
  // Leave the chooser unrestricted. iOS Files may grey out custom extensions.
  // Check the file header, project shape and checksum before offering restore.
  const chooser=document.createElement('input')
  chooser.type='file';chooser.hidden=true;chooser.setAttribute('aria-label','Choose a RiffKit backup')
  panel.append(chooser)
  $('restoreFile').onclick=()=>{chooser.value='';chooser.click()}
  chooser.onchange=()=>{
    const item=chooser.files[0]
    if(!item)return
    fileJob(async()=>{
      fileMsg('Checking the backup…')
      const {riffs,songs}=await inspectBackup(item)
      restore={item,total:riffs+songs}
      readyFile(totals(riffs,songs)+'. Matching recordings will be skipped. Different edits will be kept as separate copies.',true)
    })
  }
  $('applyFile').onclick=()=>fileJob(async()=>{
    const {item,total}=restore
    $('fileReady').hidden=true
    fileMsg('Restoring…')
    const result=await restoreBackup(item,store,n=>fileMsg('Restoring '+n+' of '+total+'…'))
    resetFile()
    fileMsg('Restored '+count(result.count,'recording')+' on this device. '+result.skipped+' already here.'+
      (result.copies?' '+count(result.copies,'alternate version')+' kept.':''))
  })
  store.watchEdits(({id,removed})=>{
    if(folders.name&&!removed)folders.add([id])
    if(panel.open)refresh()
  })
  $('backupSettings').onclick=()=>{
    $('preferences').close()
    panel.showModal();panel.scrollTop=0
    refresh()
  }
  panel.oncancel=e=>{if(busy)e.preventDefault()}
  panel.onclose=()=>{resetFile();chooser.value=''}
  $('closeBackup').onclick=()=>panel.close()
  controls()
}
