import React from 'react';
import type {ReviewState, ReviewStatus} from './collaboration-review';
import {buildReviewSummary, commentsForScene} from './collaboration-review';

export interface CollaborationReviewPanelProps {
  state: ReviewState;
  selectedSceneId?: string;
  onSelectScene?: (sceneId:string)=>void;
  onStatusChange?: (commentId:string,status:ReviewStatus)=>void;
}

const badge:React.CSSProperties={fontSize:11,padding:'3px 8px',borderRadius:999,background:'rgba(255,255,255,.08)',whiteSpace:'nowrap'};

export const CollaborationReviewPanel:React.FC<CollaborationReviewPanelProps>=({state,selectedSceneId,onSelectScene,onStatusChange})=>{
  const summary=buildReviewSummary(state);
  const comments=selectedSceneId?commentsForScene(state,selectedSceneId):state.comments;
  return <section aria-label="Creator review" style={{display:'grid',gap:12}}>
    <header style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center'}}>
      <div><strong>Review</strong><div style={{opacity:.65,fontSize:12}}>{summary.unresolved} việc cần xử lý</div></div>
      <span style={badge}>{summary.projectStatus}</span>
    </header>
    <div style={{display:'grid',gap:8}}>
      {comments.map((comment)=><article key={comment.id} style={{padding:10,border:'1px solid rgba(255,255,255,.09)',borderRadius:12}}>
        <div style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:12}}>
          <button type="button" onClick={()=>comment.sceneId&&onSelectScene?.(comment.sceneId)} style={{all:'unset',cursor:comment.sceneId?'pointer':'default',fontWeight:600}}>{comment.author}{comment.sceneId?` · ${comment.sceneId}`:''}</button>
          <span style={badge}>{comment.status}</span>
        </div>
        <p style={{margin:'8px 0',fontSize:13,lineHeight:1.45}}>{comment.message}</p>
        {onStatusChange&&<div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
          {(['needs-changes','approved','resolved'] as ReviewStatus[]).map((status)=><button key={status} type="button" onClick={()=>onStatusChange(comment.id,status)} style={{fontSize:11}}>{status}</button>)}
        </div>}
      </article>)}
      {!comments.length&&<div style={{opacity:.55,fontSize:12}}>Chưa có nhận xét.</div>}
    </div>
  </section>;
};
