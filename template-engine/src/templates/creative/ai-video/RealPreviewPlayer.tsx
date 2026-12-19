import React from 'react';
import {buildPreviewPlayerModel, resolvePreviewCursor, seekFrameForScene, type PreviewSceneLike} from './preview-player';

export interface RealPreviewPlayerProps {
  scenes: PreviewSceneLike[];
  fps?: number;
  frame: number;
  playing?: boolean;
  onFrameChange?: (frame: number) => void;
  onPlayingChange?: (playing: boolean) => void;
  renderScene?: (sceneIndex: number, sceneLocalFrame: number) => React.ReactNode;
  status?: 'idle' | 'loading' | 'ready' | 'error';
  errorMessage?: string;
  onRetry?: () => void;
}

export const RealPreviewPlayer: React.FC<RealPreviewPlayerProps> = ({scenes,fps=30,frame,playing=false,onFrameChange,onPlayingChange,renderScene,status='ready',errorMessage,onRetry}) => {
  const model = buildPreviewPlayerModel(scenes, fps);
  const cursor = resolvePreviewCursor(model, frame);
  return <section aria-label="Real AI video preview" style={{display:'grid',gap:10,color:'#f6f7fb',fontFamily:'Inter,system-ui,sans-serif'}}>
    <div style={{position:'relative',aspectRatio:'9 / 16',maxHeight:520,borderRadius:18,overflow:'hidden',background:'#0c0d11',border:'1px solid rgba(255,255,255,.1)',display:'grid',placeItems:'center'}}>
      {status==='loading' ? <div role="status" style={{textAlign:'center',opacity:.72}}>Đang chuẩn bị preview…<br/><small>Scene {cursor.sceneIndex+1}</small></div> : status==='error' ? <div role="alert" style={{textAlign:'center',maxWidth:320,padding:18}}><b>Preview chưa tải được</b><div style={{fontSize:12,opacity:.7,marginTop:6}}>{errorMessage ?? 'Có lỗi khi dựng preview.'}</div>{onRetry&&<button type="button" onClick={onRetry} style={{marginTop:10}}>Thử lại</button>}</div> : (renderScene?.(cursor.sceneIndex,cursor.sceneLocalFrame) ?? <div style={{textAlign:'center',opacity:.65}}>Scene {cursor.sceneIndex+1}<br/><small>frame {cursor.sceneLocalFrame}</small></div>)}
      <div style={{position:'absolute',left:10,bottom:10,padding:'5px 8px',borderRadius:999,background:'rgba(0,0,0,.55)',fontSize:11}}>{cursor.seconds.toFixed(2)}s / {model.totalSeconds.toFixed(2)}s</div>
    </div>
    <input aria-label="Preview timeline" type="range" min={0} max={Math.max(0,model.totalFrames-1)} value={Math.min(frame,Math.max(0,model.totalFrames-1))} onChange={(e)=>onFrameChange?.(Number(e.target.value))}/>
    <div style={{display:'flex',gap:8,alignItems:'center',overflowX:'auto'}}>
      <button type="button" disabled={status!=='ready'} onClick={()=>onPlayingChange?.(!playing)}>{playing?'Pause':'Play'}</button>
      {model.ranges.map((range)=><button key={range.sceneIndex} type="button" aria-pressed={cursor.sceneIndex===range.sceneIndex} onClick={()=>onFrameChange?.(seekFrameForScene(model,range.sceneIndex))} style={{whiteSpace:'nowrap'}}>Scene {range.sceneIndex+1}</button>)}
    </div>
  </section>;
};
