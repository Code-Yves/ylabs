// Only traverse a directory explicitly selected for restore. Never request
// write access, retain the handle, or send a file off this device.
import {inspectBackup,restoreBackup} from './backup.js?v=27'
const accepts=name=>!name.startsWith('._')&&/\.riffkit$/i.test(name)
export async function collectBackups(directory,signal){
  const files=[],errors=[],dirs=[directory]
  while(dirs.length&&!signal?.aborted){
    const current=dirs.pop()
    try{
      for await(const handle of current.values()){
        if(signal?.aborted)break
        if(handle.kind==='directory'){
          if(!handle.name.startsWith('.'))dirs.push(handle)
        }else if(accepts(handle.name)){
          try{files.push(await handle.getFile())}catch{errors.push(handle.name)}
        }
      }
    }catch{errors.push(current.name+'/')}
  }
  return {files,errors}
}

export async function loadFolder({files,errors=[]},store,progress=()=>{},signal){
  // Open the latest save first. An older edit will receive its own ID.
  // Only a single file is validated and inserted at once, even if the
  // folder also contains full-library backups and nested folders.
  const batch=Array.from(files).filter(f=>accepts(f.name)).sort((a,b)=>b.lastModified-a.lastModified)
  const result={riffs:0,songs:0,skipped:0,copies:0,errors:[...errors],total:batch.length,stopped:false,full:false}
  const copies=(await store.list()).filter(d=>d.restoredFrom)
  const local={
    list:()=>copies,packed:store.packed,
    async insert(p,from){
      const entry=await store.insert(p,from)
      if(from){copies.push(entry);result.copies++}
      if(p.song)result.songs++
      else result.riffs++
      return entry
    }
  }
  for(const [i,file] of batch.entries()){
    if(signal?.aborted){result.stopped=true;break}
    progress(i,batch.length,result)
    try{
      await inspectBackup(file)
      if(signal?.aborted){result.stopped=true;break}
      const saved=await restoreBackup(file,local)
      result.skipped+=saved.skipped
    }catch(e){
      result.errors.push(file.name)
      if(e.name==='QuotaExceededError'){result.full=true;break}
    }
    progress(i+1,batch.length,result)
  }
  if(signal?.aborted)result.stopped=true
  return result
}
