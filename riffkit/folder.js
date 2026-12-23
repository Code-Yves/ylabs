import {packProject,unpackOne} from './backup.js?v=27'

// The handle exists only for this open page. Never scan a user's directory.
// Write separate versions, never reuse an unrelated or older backup file.
export async function writeVersion(folder,project){
  const {blob,hash}=await packProject(project)
  const name=project.name.replace(/[\\/:*?"<>|\x00-\x1F]/g,'-').replace(/^[.\s]+/,'').slice(0,48)||'Untitled'
  const date=new Date(project.date).toISOString().slice(0,19).replace(/[T:]/g,'-')
  const base=(project.song?'Song':'Riff')+' · '+name+' · '+date+' · '+hash.slice(0,16)
  let file=base+'.riffkit'
  try{
    const existing=await folder.getFileHandle(file)
    const saved=await existing.getFile()
    if(saved.size===blob.size){
      try{if((await unpackOne(saved)).hash===hash)return false}catch{}
    }
    file=base+'-'+crypto.randomUUID()+'.riffkit'
  }catch(e){if(e.name!=='NotFoundError')throw e}
  const target=await folder.getFileHandle(file,{create:true})
  const out=await target.createWritable()
  try{await out.write(blob);await out.close()}
  catch(e){try{await out.abort()}catch{}throw e}
  return true
}
export function folderQueue({store,canSync,update}){
  let folder=null,writing=false,timer,error=false
  const queue=new Set()
  const schedule=delay=>{clearTimeout(timer);timer=setTimeout(next,delay)}
  async function next(){
    if(!folder||writing||error||!queue.size)return
    if(!canSync()){schedule(1800);return}
    writing=true
    const id=queue.values().next().value
    queue.delete(id)
    update('Saving to folder…','busy')
    try{
      const p=await store.packed(id)
      if(p)await writeVersion(folder,p)
    }catch{
      queue.add(id);error=true
    }finally{writing=false}
    if(error)update('Folder backup failed. Check write access and available space.','error')
    else if(queue.size)schedule(10)
    else update('Folder backup complete','ok')
  }
  function add(ids){
    if(!folder)return
    ids.forEach(id=>queue.add(id))
    if(!error&&!writing&&queue.size){update('Folder backup pending','pending');schedule(450)}
  }
  return {
    get name(){return folder?.name},
    get busy(){return writing},
    get failed(){return error},
    connect(handle){folder=handle;error=false;update('Folder backup on','neutral')},
    disconnect(){if(writing)return;folder=null;error=false;queue.clear();clearTimeout(timer);update('Local only','neutral')},
    add,retry(){error=false;add([])}
  }
}
