export function tapes(action,key,value){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('riffkit-tapeout',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('songs',{keyPath:'id'})
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>{
   const db=req.result
   try{
    const tx=db.transaction('songs',action==='getAll'?'readonly':'readwrite')
    const store=tx.objectStore('songs')
    const op=action==='getAll'?store.getAll():action==='delete'?store.delete(key):store.put(value)
    tx.oncomplete=()=>resolve(op.result)
    tx.onabort=()=>reject(tx.error)
   }catch(e){reject(e)}
   finally{db.close()}
  }
 })
}
