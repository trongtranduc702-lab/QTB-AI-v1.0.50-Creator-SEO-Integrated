'use strict';

const outputDirector = require('./output-director');

const AUTO_SOURCES = new Set(['auto-local','smart-local','query-only','smart','auto']);
const EFFECT_FOR_CAMERA = {
  push_in:'zoom_in', pull_out:'zoom_out', crash_zoom:'punch', pan_left:'pan', pan_right:'pan',
  tilt_up:'pan', tilt_down:'pan', tracking:'pan', parallax:'pan'
};

function clamp(n,min,max,fallback){ n=Number(n); return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback; }
function targetAspect(ratio){ return ratio==='16:9'?16/9:ratio==='1:1'?1:ratio==='4:5'?4/5:9/16; }
function durationOf(scene){ return Math.max(.8,Number(scene?.seconds)||((Number(scene?.end)||0)-(Number(scene?.start)||0))||.8); }
function sceneAsset(scene, byId, uploads){
  if(scene?.assetId && byId.has(String(scene.assetId))) return byId.get(String(scene.assetId));
  if(scene?.useMedia && Number.isInteger(scene?.assetIndex) && scene.assetIndex>=0) return uploads[scene.assetIndex]||null;
  return null;
}
function isAutoAsset(scene){
  if(scene?.assetLocked===true) return false;
  const source=String(scene?.assetMatchSource||'').toLowerCase();
  return AUTO_SOURCES.has(source) || source.startsWith('auto-') || source.startsWith('smart-');
}
function clearAutoAsset(scene){
  const copy={...scene};
  delete copy.assetId; delete copy.assetName; delete copy.assetTransform;
  copy.assetLocked=false; copy.useMedia=false; copy.assetIndex=-1; copy.assetMatchSource='quality-tuner-source-fallback';
  return copy;
}
function allowedMoves(plan){
  const rows=plan?.templateLock?.allowedCameraMoves;
  return Array.isArray(rows)&&rows.length?rows:['static','push_in','pull_out','pan_left','pan_right','tracking','parallax'];
}
function pickSoftMove(index, allowed){
  const order=index%2===0?['push_in','pan_right','tracking','pan_left','pull_out']:['pan_left','push_in','pan_right','tracking','pull_out'];
  return order.find(x=>allowed.includes(x)) || (allowed.includes('static')?'static':allowed[0]||'static');
}
function resolveSubtitlePosition(scenes, subtitles){
  const sub={...(subtitles||{})};
  if(sub.enabled===false || sub.customPosition===true || String(sub.position||'').toLowerCase()!=='auto') return {subtitles:sub,changed:false,reason:null};
  const anchors=scenes.map(s=>Number(s?.anchorY)).filter(Number.isFinite);
  const lower=anchors.filter(y=>y>=.62).length;
  const upper=anchors.filter(y=>y<=.38).length;
  // Subject low in frame -> captions go top. Otherwise bottom is the least intrusive default.
  const position=anchors.length && lower/anchors.length>=.42 ? 'top' : 'bottom';
  sub.position=position; sub.smartPosition=true; sub.smartPositionResolved=position;
  sub.marginV=clamp(sub.marginV,20,260,position==='top'?72:96);
  return {subtitles:sub,changed:true,reason:position==='top'?'chủ thể thường nằm thấp trong khung':'vùng dưới an toàn hơn cho phần lớn cảnh'};
}

function tune({plan={},assets=[],ratio='9:16',creatorSuite={},templateId='',pace='medium'}={}){
  const nextPlan={...plan,scenes:Array.isArray(plan.scenes)?plan.scenes.map(s=>({...s})):[]};
  const suite={...(creatorSuite||{}),subtitles:{...((creatorSuite||{}).subtitles||{})},voice:{...((creatorSuite||{}).voice||{})}};
  const assetRows=Array.isArray(assets)?assets:[];
  const byId=new Map(assetRows.filter(a=>a?.id).map(a=>[String(a.id),a]));
  const uploads=assetRows.filter(a=>Number.isInteger(a?.uploadIndex)).sort((a,b)=>a.uploadIndex-b.uploadIndex);
  const target=targetAspect(ratio);
  const profile=outputDirector.templateRhythm(templateId,pace);
  const allowed=allowedMoves(nextPlan);
  const changes=[]; let previousAssetId='';

  nextPlan.scenes=nextPlan.scenes.map((input,index)=>{
    let scene={...input}; const dur=durationOf(scene); const role=scene.sceneRole||(index===0?'hook':index===nextPlan.scenes.length-1?'ending':'body');
    const range=profile[role]||profile.body;

    // Long static scenes look unfinished. Add only a gentle move; locked scenes remain untouched.
    if(scene.locked!==true && !scene.cameraExplicit && !scene.cameraPath && !scene.customMotion && String(scene.cameraMove||'static')==='static' && dur>Math.max(4.6,Number(range?.[1]||5.2)*.92)){
      const move=pickSoftMove(index,allowed);
      if(move!=='static'){
        scene.cameraMove=move; scene.cameraIntensity=Math.min(.58,Math.max(.34,Number(scene.cameraIntensity)||.46)); scene.effect=EFFECT_FOR_CAMERA[move]||'none';
        changes.push({sceneIndex:index,code:'static_scene_motion',detail:`Cảnh ${index+1}: thêm ${move} nhẹ để tránh cảm giác đứng hình.`});
      }
    }

    let asset=sceneAsset(scene,byId,uploads);
    const auto=isAutoAsset(scene);
    const currentAssetId=String(scene.assetId||asset?.id||'');

    // Never keep a weak automatically-selected B-roll just to fill a slot.
    if(auto && (String(scene.assetMatchQuality||'').toLowerCase()==='weak' || (Number.isFinite(Number(scene.assetMatchScore)) && Number(scene.assetMatchScore)>0 && Number(scene.assetMatchScore)<34))){
      scene=clearAutoAsset(scene); asset=null;
      changes.push({sceneIndex:index,code:'weak_broll_removed',detail:`Cảnh ${index+1}: bỏ B-roll auto khớp yếu, dùng video nguồn an toàn hơn.`});
    } else if(auto && currentAssetId && previousAssetId && currentAssetId===previousAssetId){
      scene=clearAutoAsset(scene); asset=null;
      changes.push({sceneIndex:index,code:'adjacent_broll_removed',detail:`Cảnh ${index+1}: bỏ B-roll auto bị lặp liền cảnh.`});
    }

    if(asset){
      const w=Number(asset.width||0),h=Number(asset.height||0),shortEdge=Math.min(w||Infinity,h||Infinity);
      if(auto && Number.isFinite(shortEdge) && shortEdge<480){
        scene=clearAutoAsset(scene); asset=null;
        changes.push({sceneIndex:index,code:'low_res_broll_removed',detail:`Cảnh ${index+1}: bỏ B-roll auto độ phân giải quá thấp.`});
      } else if(w>0&&h>0){
        const delta=Math.abs(Math.log((w/h)/target));
        const t={...(scene.assetTransform||{})};
        if(scene.assetLocked!==true && delta>.78){
          t.fit='fit'; t.zoom=1; t.anchorX=.5; t.anchorY=.5;
          scene.assetTransform=t; scene.autoFraming='fit-safe';
          changes.push({sceneIndex:index,code:'crop_safe_fit',detail:`Cảnh ${index+1}: asset lệch tỉ lệ mạnh, chuyển sang fit-safe để tránh crop mất chủ thể.`});
        } else if(scene.assetLocked!==true && delta>.36){
          t.fit=t.fit||'fill'; t.zoom=Math.min(1.04,clamp(t.zoom,.8,1.6,1)); t.anchorX=clamp(t.anchorX,.18,.82,.5); t.anchorY=clamp(t.anchorY,.18,.82,.5);
          scene.assetTransform=t; scene.autoFraming='crop-guard';
          changes.push({sceneIndex:index,code:'crop_guard',detail:`Cảnh ${index+1}: giảm zoom và giới hạn anchor để crop an toàn hơn.`});
        }
      }
    }

    const finalAssetId=String(scene.assetId||asset?.id||'');
    previousAssetId=finalAssetId;
    return scene;
  });

  const subtitleResult=resolveSubtitlePosition(nextPlan.scenes,suite.subtitles);
  suite.subtitles=subtitleResult.subtitles;
  if(subtitleResult.changed) changes.push({sceneIndex:null,code:'subtitle_safe_position',detail:`Subtitle auto → ${suite.subtitles.position} (${subtitleResult.reason}).`});

  // Mix mode gets dynamic ducking in the render worker. Keep values in a safe range here.
  if(String(suite.voice?.mode||'source')==='mix'){
    suite.voice.sourceVolume=clamp(suite.voice.sourceVolume,0,.8,.28);
    suite.voice.volume=clamp(suite.voice.volume,.5,1.5,1);
    suite.voice.autoDucking=suite.voice.autoDucking!==false;
  }

  nextPlan.outputQualityTuner={version:'4.0',appliedAt:Date.now(),changes:changes.slice(0,80),changeCount:changes.length};
  return {plan:nextPlan,creatorSuite:suite,report:nextPlan.outputQualityTuner};
}

module.exports={tune,targetAspect,durationOf,resolveSubtitlePosition};
