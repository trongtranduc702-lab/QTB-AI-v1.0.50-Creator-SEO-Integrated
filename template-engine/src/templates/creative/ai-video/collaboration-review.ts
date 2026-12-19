export type ReviewStatus = 'open' | 'needs-changes' | 'approved' | 'resolved';
export type ReviewScope = 'project' | 'scene';

export interface ReviewComment {
  id: string;
  projectId: string;
  sceneId?: string;
  scope: ReviewScope;
  author: string;
  message: string;
  status: ReviewStatus;
  createdAt: number;
  updatedAt: number;
  replyToId?: string;
  tags: string[];
}

export interface ReviewState {
  comments: ReviewComment[];
  projectStatus: ReviewStatus;
}

const clone = <T,>(value:T):T => typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value));
const idFor = (createdAt:number,index:number) => `review-${createdAt}-${index}`;

export const createReviewState = ():ReviewState => ({comments:[],projectStatus:'open'});

export const addReviewComment = (
  state:ReviewState,
  input:Omit<ReviewComment,'id'|'createdAt'|'updatedAt'|'status'|'scope'|'tags'> & {createdAt?:number; tags?:string[]}
):ReviewState => {
  const createdAt=input.createdAt ?? Date.now();
  const comment:ReviewComment={
    id:idFor(createdAt,state.comments.length),
    projectId:input.projectId,
    sceneId:input.sceneId,
    scope:input.sceneId?'scene':'project',
    author:input.author.trim() || 'Reviewer',
    message:input.message.trim(),
    status:'open',
    createdAt,
    updatedAt:createdAt,
    replyToId:input.replyToId,
    tags:[...(input.tags ?? [])],
  };
  if(!comment.message) return state;
  return {...state,comments:[...state.comments,comment]};
};

export const setReviewStatus = (state:ReviewState,id:string,status:ReviewStatus,updatedAt=Date.now()):ReviewState => ({
  ...state,
  comments:state.comments.map((comment)=>comment.id===id?{...comment,status,updatedAt}:comment),
});

export const setProjectReviewStatus = (state:ReviewState,status:ReviewStatus):ReviewState => ({...state,projectStatus:status});

export const commentsForScene = (state:ReviewState,sceneId:string) => state.comments.filter((comment)=>comment.sceneId===sceneId);
export const unresolvedReviewCount = (state:ReviewState) => state.comments.filter((comment)=>comment.status==='open'||comment.status==='needs-changes').length;

export const buildReviewSummary = (state:ReviewState) => {
  const byStatus:Record<ReviewStatus,number>={open:0,'needs-changes':0,approved:0,resolved:0};
  for(const comment of state.comments) byStatus[comment.status]+=1;
  return {
    projectStatus:state.projectStatus,
    total:state.comments.length,
    unresolved:byStatus.open+byStatus['needs-changes'],
    byStatus,
    canPublish:state.projectStatus==='approved' && byStatus['needs-changes']===0,
  };
};

export const exportReviewState = (state:ReviewState) => JSON.stringify(clone(state),null,2);
