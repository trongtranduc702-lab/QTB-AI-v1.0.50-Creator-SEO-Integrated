export interface VersionSnapshot<T> {
  id: string;
  parentId?: string;
  createdAt: number;
  label: string;
  reason: 'manual' | 'ai-fix' | 'timeline-edit' | 'template-change' | 'restore' | 'autosave';
  data: T;
}

export interface VersionHistoryState<T> {
  snapshots: VersionSnapshot<T>[];
  currentId?: string;
  redoStack: string[];
  maxSnapshots: number;
}

const clone = <T,>(value:T):T => typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value));
const makeId = (createdAt:number, index:number) => `v-${createdAt}-${index}`;

export const createVersionHistory = <T,>(initial:T,label='Initial',createdAt=Date.now(),maxSnapshots=50):VersionHistoryState<T> => {
  const first:VersionSnapshot<T>={id:makeId(createdAt,0),createdAt,label,reason:'manual',data:clone(initial)};
  return {snapshots:[first],currentId:first.id,redoStack:[],maxSnapshots:Math.max(2,maxSnapshots)};
};

export const currentVersion = <T,>(state:VersionHistoryState<T>) => state.snapshots.find((x)=>x.id===state.currentId) ?? state.snapshots[state.snapshots.length-1];

export const commitVersion = <T,>(state:VersionHistoryState<T>,data:T,label:string,reason:VersionSnapshot<T>['reason']='manual',createdAt=Date.now()):VersionHistoryState<T> => {
  const parent=currentVersion(state);
  const snapshot:VersionSnapshot<T>={id:makeId(createdAt,state.snapshots.length),parentId:parent?.id,createdAt,label,reason,data:clone(data)};
  const snapshots=[...state.snapshots,snapshot].slice(-state.maxSnapshots);
  return {...state,snapshots,currentId:snapshot.id,redoStack:[]};
};

export const undoVersion = <T,>(state:VersionHistoryState<T>):VersionHistoryState<T> => {
  const current=currentVersion(state); if(!current?.parentId) return state;
  const parent=state.snapshots.find((x)=>x.id===current.parentId); if(!parent) return state;
  return {...state,currentId:parent.id,redoStack:[current.id,...state.redoStack]};
};

export const redoVersion = <T,>(state:VersionHistoryState<T>):VersionHistoryState<T> => {
  const [next,...rest]=state.redoStack; if(!next||!state.snapshots.some((x)=>x.id===next)) return state;
  return {...state,currentId:next,redoStack:rest};
};

export const restoreVersion = <T,>(state:VersionHistoryState<T>,id:string,createdAt=Date.now()):VersionHistoryState<T> => {
  const target=state.snapshots.find((x)=>x.id===id); if(!target) return state;
  return commitVersion(state,target.data,`Restore: ${target.label}`,'restore',createdAt);
};

export const listVersionHistory = <T,>(state:VersionHistoryState<T>) => [...state.snapshots].sort((a,b)=>b.createdAt-a.createdAt);
