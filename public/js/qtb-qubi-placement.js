(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.QTBQubiPlacement=factory()})(typeof window==='undefined'?globalThis:window,()=>{
'use strict';
function overlap(a,b){return Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top))}
function choose({width,height,ox=0,oy=0,size=84,current,obstacles=[],moveThreshold=14,stickiness=2200}){
 const gap=12,half=Math.min(size/2,Math.max(1,(Math.min(width,height)-gap*2)/2));
 const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
 const bound=p=>({x:clamp(p.x,ox+half+gap,ox+width-half-gap),y:clamp(p.y,oy+half+gap,oy+height-half-gap)});
 const box=p=>({left:p.x-half-gap/2,right:p.x+half+gap/2,top:p.y-half-gap/2,bottom:p.y+half+gap/2});
 const coverage=p=>obstacles.reduce((sum,r)=>sum+overlap(box(p),r),0);
 const start=bound(current||{x:ox+width*.88,y:oy+height*.66}),startCovered=coverage(start);
 // Keep Qubi still when the current position is already clear. This prevents Safari chrome,
 // visualViewport and modal mutations from making the mascot jitter for no reason.
 if(startCovered===0)return {...start,score:0,covered:0,blocked:false,moved:false};
 const candidates=[start];
 const add=(x,y)=>candidates.push(bound({x,y}));
 // Search nearby first so Qubi feels free-roaming instead of snapping to a screen edge.
 const radii=[Math.max(size*.9,72),Math.max(size*1.55,118),Math.max(size*2.25,170)];
 for(const r of radii)for(let i=0;i<12;i++){const a=i*Math.PI/6;add(start.x+Math.cos(a)*r,start.y+Math.sin(a)*r)}
 // Then sample a viewport grid, including edges as a final safe fallback.
 for(const yf of [.12,.28,.44,.60,.76,.90])for(const xf of [.08,.25,.42,.58,.75,.92])add(ox+width*xf,oy+height*yf);
 let best=null;
 for(const p of candidates){
  const covered=coverage(p),distance=Math.hypot(p.x-start.x,p.y-start.y);
  // Prefer less overlap overwhelmingly, but retain a meaningful distance penalty so small
  // layout changes do not send Qubi across the viewport.
  const score=covered*100+distance+(distance>moveThreshold?stickiness:0);
  if(!best||score<best.score)best={...p,score,covered,distance};
 }
 const moved=best.distance>moveThreshold;
 return {...best,blocked:best.covered>0,moved};
}
return {choose,overlap};
});
