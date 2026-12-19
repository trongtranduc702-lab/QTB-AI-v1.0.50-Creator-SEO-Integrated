'use strict';
function clamp(n,min,max,fallback){n=Number(n);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback}
function build(scene,w,h){
  const t=scene?.sourceTransform&&typeof scene.sourceTransform==='object'?scene.sourceTransform:{};
  const fit=['fit','fill'].includes(String(t.fit||'fill'))?String(t.fit):'fill';
  const zoom=clamp(t.zoom,0.8,1.6,1),ax=clamp(t.anchorX??scene?.anchorX,0,1,0.5),ay=clamp(t.anchorY??scene?.anchorY,0,1,0.5);
  let filter;
  if(fit==='fit'){
    const tw=Math.max(2,Math.round(w*zoom)),th=Math.max(2,Math.round(h*zoom));
    filter=`scale=${tw}:${th}:force_original_aspect_ratio=decrease,crop='min(iw,${w})':'min(ih,${h})':(iw-ow)*${ax.toFixed(3)}:(ih-oh)*${ay.toFixed(3)},pad=${w}:${h}:(ow-iw)*${ax.toFixed(3)}:(oh-ih)*${ay.toFixed(3)}:color=black,setsar=1`;
  }else{
    const tw=Math.max(w,Math.round(w*zoom)),th=Math.max(h,Math.round(h*zoom));
    filter=`scale=${tw}:${th}:force_original_aspect_ratio=increase,crop=${w}:${h}:(iw-${w})*${ax.toFixed(3)}:(ih-${h})*${ay.toFixed(3)},setsar=1`;
  }
  return{filter,fit,zoom,ax,ay};
}
module.exports={build,_test:{clamp}};
