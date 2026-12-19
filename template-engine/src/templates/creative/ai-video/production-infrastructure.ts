export type InfrastructureCheckId = 'media-ingest'|'proxy'|'thumbnail'|'render-db'|'worker-heartbeat'|'output-storage'|'cleanup';

export interface InfrastructureCheck {
  id: InfrastructureCheckId;
  ok: boolean;
  detail: string;
  blocking?: boolean;
}

export interface ProductionInfrastructureReport {
  score: number;
  ready: boolean;
  blockers: string[];
  warnings: string[];
  checks: InfrastructureCheck[];
}

export const buildProductionInfrastructureReport = (input:{
  mediaIngestReady:boolean;
  ffmpegReady:boolean;
  renderDbReady:boolean;
  workerHeartbeatFresh:boolean;
  outputStorageReady:boolean;
  cleanupConfigured:boolean;
  thumbnailReady?:boolean;
}):ProductionInfrastructureReport => {
  const checks:InfrastructureCheck[]=[
    {id:'media-ingest',ok:input.mediaIngestReady,blocking:true,detail:input.mediaIngestReady?'Media ingestion ready':'Media ingestion unavailable'},
    {id:'proxy',ok:input.ffmpegReady,blocking:true,detail:input.ffmpegReady?'FFmpeg proxy/transcode ready':'FFmpeg unavailable'},
    {id:'thumbnail',ok:input.thumbnailReady ?? input.ffmpegReady,detail:(input.thumbnailReady ?? input.ffmpegReady)?'Thumbnail extraction ready':'Thumbnail extraction unavailable'},
    {id:'render-db',ok:input.renderDbReady,blocking:true,detail:input.renderDbReady?'SQLite render queue ready':'Render database unavailable'},
    {id:'worker-heartbeat',ok:input.workerHeartbeatFresh,blocking:true,detail:input.workerHeartbeatFresh?'Render worker heartbeat fresh':'Render worker heartbeat stale/missing'},
    {id:'output-storage',ok:input.outputStorageReady,blocking:true,detail:input.outputStorageReady?'Output storage ready':'Output storage unavailable'},
    {id:'cleanup',ok:input.cleanupConfigured,detail:input.cleanupConfigured?'Retention cleanup configured':'Retention cleanup not configured'},
  ];
  const blockers=checks.filter(c=>c.blocking&&!c.ok).map(c=>c.detail);
  const warnings=checks.filter(c=>!c.blocking&&!c.ok).map(c=>c.detail);
  const weighted=checks.reduce((sum,c)=>sum+(c.ok?(c.blocking?2:1):0),0);
  const total=checks.reduce((sum,c)=>sum+(c.blocking?2:1),0);
  const score=Math.round(weighted/Math.max(1,total)*100);
  return {score,ready:blockers.length===0,blockers,warnings,checks};
};
