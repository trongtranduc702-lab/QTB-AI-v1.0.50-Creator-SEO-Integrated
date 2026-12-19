import React from 'react';
import type {AiComposedScene} from './scene-composer';
import type {StoryboardSceneScore} from './storyboard-qa';
import {suggestSceneFixes,type SceneFixIntent} from './scene-fix';

export const SceneFixPanel: React.FC<{scene:AiComposedScene;score?:StoryboardSceneScore;onApply?:(intent:SceneFixIntent)=>void}> = ({scene,score,onApply}) => {
  const suggestions=suggestSceneFixes(scene,score);
  return <section aria-label="AI scene fixes" style={{display:'grid',gap:9}}><div><strong>AI Fix</strong><div style={{fontSize:12,opacity:.65}}>Chỉ sửa Scene {scene.index+1}</div></div>{suggestions.map(item=><button key={item.intent} type="button" title={item.reason} onClick={()=>onApply?.(item.intent)} style={{textAlign:'left',padding:'10px 12px',borderRadius:12,border:'1px solid rgba(255,255,255,.12)',background:'rgba(255,255,255,.05)',color:'inherit'}}><div>{item.label}</div><div style={{fontSize:11,opacity:.58,marginTop:3}}>{item.reason}</div></button>)}</section>;
};
