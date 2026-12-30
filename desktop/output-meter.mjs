// Per-generation estimate, sampled before network buffering. No text is retained.
const cjk=/[\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\u{20000}-\u{2fa1f}\uac00-\ud7af]/u

export function outputMeter(publish,now=()=>performance.now()){
 let start=null,last=0,units=0,base=0,pending='',visible=false
 let total=0,weighted=0,measuredMs=0,end=0
 function totals(){
  const ms=start===null?0:end-start
  const duration=measuredMs+(ms>=500?ms:0)
  const observed=weighted+(ms>=500?units-base:0)
  return {estimatedTokens:total+units?Math.ceil((total+units)/4):null,
   avgTps:duration>0&&observed>0?Math.round(observed*2500/duration)/10:null}
 }
 function reset(){
  total+=units
  if(start!==null&&end-start>=500){
   weighted+=units-base
   measuredMs+=end-start
  }
  if(visible)publish({tokens:0,tps:0})
  start=null;last=units=base=0;pending='';visible=false
 }
 function add(delta){
  if(typeof delta!=='string'||!delta)return
  const t=now()
  let text=pending+delta
  pending=''
  if(/[\uD800-\uDBFF]$/.test(text)){
   pending=text.slice(-1);text=text.slice(0,-1)
  }
  if(!text)return
  for(const ch of text)units+=cjk.test(ch)?4:1
  // First chunk establishes a baseline, not an instantaneous burst.
  end=t
  if(start===null){start=last=t;base=units;return}
  if(t-start<500||t-last<300)return
  last=t
  const tps=Math.round((units-base)*2500/(t-start))/10
  if(tps>0){
   publish({tokens:Math.round(units/4),tps})
   visible=true
  }
 }
 return {add,reset,totals}
}
