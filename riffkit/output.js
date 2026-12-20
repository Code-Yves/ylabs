// Permissions and available outputs vary by browser and audio session.
// Always keep the system route available, even when labels are hidden.
export async function outputChoices(ctx,api=globalThis.navigator?.mediaDevices){
  const canRoute=typeof ctx?.setSinkId==='function'
  let devices=[]
  if(canRoute&&api?.enumerateDevices){
    try{devices=await api.enumerateDevices()}catch{}
  }
  const options=[{id:'',label:'System default'}]
  const used=new Set(['','default','communications'])
  for(const d of devices){
    if(d.kind!=='audiooutput')continue
    if(d.deviceId==='default'&&d.label)options[0].label='System · '+d.label.replace(/^default\s*[-·:]?\s*/i,'')
    if(!d.deviceId||used.has(d.deviceId))continue
    options.push({id:d.deviceId,label:d.label||'Output '+options.length})
    used.add(d.deviceId)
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
