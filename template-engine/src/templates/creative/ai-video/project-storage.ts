export interface ProjectStoreRecord<T> {
  projectId: string;
  revision: number;
  updatedAt: number;
  payload: T;
}

export interface ProjectStore<T> {
  load(projectId: string): Promise<ProjectStoreRecord<T> | null>;
  save(record: ProjectStoreRecord<T>): Promise<ProjectStoreRecord<T>>;
  remove(projectId: string): Promise<void>;
}

export class MemoryProjectStore<T> implements ProjectStore<T> {
  private readonly records = new Map<string, ProjectStoreRecord<T>>();
  async load(projectId:string) { return this.records.get(projectId) ?? null; }
  async save(record:ProjectStoreRecord<T>) {
    const current=this.records.get(record.projectId);
    if(current && record.revision <= current.revision) throw new Error(`Stale project revision: ${record.revision} <= ${current.revision}`);
    const next={...record,payload:structuredClone(record.payload)};
    this.records.set(record.projectId,next);
    return structuredClone(next);
  }
  async remove(projectId:string) { this.records.delete(projectId); }
}

export const nextProjectRecord = <T>(input:{projectId:string;payload:T;current?:ProjectStoreRecord<T>|null;now?:number}):ProjectStoreRecord<T> => ({
  projectId:input.projectId,
  revision:(input.current?.revision ?? 0)+1,
  updatedAt:input.now ?? Date.now(),
  payload:input.payload,
});
