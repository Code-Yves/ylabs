// The centre detent reproduces the original amp response. Below it,
// progressively replace input levelling with a constant trim. Above it,
// retain the amp response and bring in the output compressor.
export const ampDefault=50
export const studioCompression=56
const clamp=x=>Math.max(0,Math.min(100,x))
export function dynamics(amount=ampDefault){
  const setting=clamp(amount)
  return {amp:Math.min(1,setting/ampDefault),post:Math.max(0,(setting-ampDefault)*2)}
}

// Versions 1–8 stored the extra compressor alone. Never rewrite IndexedDB
// on open. Convert both switch positions once, then save on explicit Save.
export function upgradeCompression(settings={}){
  if(settings.compressionScale===2)return settings
  const convert=s=>({...s,compression:ampDefault+clamp(s.compression??0)/2})
  const next={...convert(settings),compressionScale:2}
  for(const key of ['normalPreset','studioPreset']){
    if(settings[key])next[key]=convert(settings[key])
  }
  return next
}
