import {describe,expect,it} from 'vitest';
import {addReviewComment,buildReviewSummary,createReviewState,setProjectReviewStatus,setReviewStatus} from './collaboration-review';

describe('collaboration review',()=>{
  it('tracks scene comments and approval gate',()=>{
    let state=createReviewState();
    state=addReviewComment(state,{projectId:'p1',sceneId:'scene-2',author:'A',message:'Hook cần mạnh hơn',createdAt:1});
    const id=state.comments[0].id;
    state=setReviewStatus(state,id,'needs-changes',2);
    state=setProjectReviewStatus(state,'approved');
    expect(buildReviewSummary(state).canPublish).toBe(false);
    state=setReviewStatus(state,id,'resolved',3);
    expect(buildReviewSummary(state).canPublish).toBe(true);
  });
});
