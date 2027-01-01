// Permissions and available outputs vary by browser and audio session.
// Always keep the system route available, even when labels are hidden.
export async function outputChoices(ctx,api=globalThis.navigator?.mediaDevices){
  const canRoute=typeof ctx?.setSinkId==='function'
  let devices=[]
  if(canRoute&&api?.enumerateDevices){
    try{devices=await api.enumerateDevices()}catch{}
  }
  const options=[{id:'',label:'System default'}]
  const outputs=devices.filter(d=>d.kind==='audiooutput')
  const used=new Set(['','default','communications'])
  const primary=outputs.find(d=>d.deviceId==='default')
  const label=d=>(d?.label||'').replace(/^default\s*[-–—·:]?\s*/i,'').trim()
  const same=(a,b)=>a?.groupId&&b?.groupId?a.groupId===b.groupId:
    !!label(a)&&label(a).toLowerCase()===label(b).toLowerCase()
  // The default alias and the active hardware often describe the same
  // endpoint. Collapse only that alias, never two distinct USB devices.
  // If pinned to a physical output keep its row checked and offer the
  // generic system route, without repeating its name.
  const pinned=outputs.find(d=>d.deviceId===ctx?.sinkId&&d.deviceId&&!used.has(d.deviceId))
  const matches=outputs.filter(d=>d.deviceId&&!used.has(d.deviceId)&&same(d,primary))
  const mirror=matches.length===1?matches[0]:null
  if(label(primary)&&!matches.includes(pinned))options[0].label='System · '+label(primary)
  for(const d of outputs){
    if(!d.deviceId||used.has(d.deviceId))continue
    used.add(d.deviceId)
    if(d===mirror&&d!==pinned)continue
    options.push({id:d.deviceId,label:d.label||'Output '+options.length})
  }
  if(typeof ctx?.sinkId==='string'&&ctx.sinkId&&!used.has(ctx.sinkId))options.push({id:ctx.sinkId,label:'Selected output'})
  return {canRoute,options}
}
export async function route(ctx,id){
  if(typeof ctx?.setSinkId!=='function')throw Error('Choose your speakers in the system sound settings.')
  try{
    await ctx.setSinkId(id)
    if(ctx.state==='suspended')await ctx.resume()
  }catch(e){
    if(e.name==='NotAllowedError')throw Error('Output access blocked. Allow audio access or change your system output.')
    throw Error('Output unavailable. Reconnect your speakers or choose the system default.')
  }
}
