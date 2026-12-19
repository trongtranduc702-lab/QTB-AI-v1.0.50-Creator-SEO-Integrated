export type ExportPresetId = 'tiktok' | 'reels' | 'shorts' | 'youtube' | 'square' | 'master';
export type ExportCodec = 'h264' | 'h265' | 'vp9';

export interface SafeZoneInsets {top:number; right:number; bottom:number; left:number}
export interface CreatorExportPreset {
  id: ExportPresetId;
  label: string;
  width: number;
  height: number;
  fps: 24 | 30 | 60;
  codec: ExportCodec;
  videoBitrateMbps: number;
  audioBitrateKbps: number;
  safeZone: SafeZoneInsets;
  maxDurationSec?: number;
  captionScale: number;
  thumbnailFrameRatio: number;
}

export const CREATOR_EXPORT_PRESETS:Record<ExportPresetId,CreatorExportPreset>={
  tiktok:{id:'tiktok',label:'TikTok 9:16',width:1080,height:1920,fps:30,codec:'h264',videoBitrateMbps:12,audioBitrateKbps:192,safeZone:{top:110,right:110,bottom:300,left:70},maxDurationSec:600,captionScale:.94,thumbnailFrameRatio:.12},
  reels:{id:'reels',label:'Instagram Reels 9:16',width:1080,height:1920,fps:30,codec:'h264',videoBitrateMbps:12,audioBitrateKbps:192,safeZone:{top:120,right:90,bottom:300,left:90},maxDurationSec:180,captionScale:.94,thumbnailFrameRatio:.12},
  shorts:{id:'shorts',label:'YouTube Shorts 9:16',width:1080,height:1920,fps:30,codec:'h264',videoBitrateMbps:14,audioBitrateKbps:192,safeZone:{top:100,right:100,bottom:260,left:70},maxDurationSec:180,captionScale:.96,thumbnailFrameRatio:.12},
  youtube:{id:'youtube',label:'YouTube 16:9',width:1920,height:1080,fps:30,codec:'h264',videoBitrateMbps:16,audioBitrateKbps:256,safeZone:{top:54,right:96,bottom:82,left:96},captionScale:1,thumbnailFrameRatio:.18},
  square:{id:'square',label:'Social Square 1:1',width:1080,height:1080,fps:30,codec:'h264',videoBitrateMbps:10,audioBitrateKbps:192,safeZone:{top:70,right:70,bottom:90,left:70},captionScale:.94,thumbnailFrameRatio:.15},
  master:{id:'master',label:'Master 4K 16:9',width:3840,height:2160,fps:60,codec:'h265',videoBitrateMbps:45,audioBitrateKbps:320,safeZone:{top:108,right:192,bottom:130,left:192},captionScale:1,thumbnailFrameRatio:.18},
};

export const getCreatorExportPreset=(id:ExportPresetId)=>CREATOR_EXPORT_PRESETS[id];

export const validateExportDuration=(preset:CreatorExportPreset,durationSec:number)=>({
  ok:!preset.maxDurationSec||durationSec<=preset.maxDurationSec,
  durationSec,
  maxDurationSec:preset.maxDurationSec,
  warning:preset.maxDurationSec&&durationSec>preset.maxDurationSec?`Video dài ${durationSec.toFixed(1)}s, vượt giới hạn preset ${preset.maxDurationSec}s.`:undefined,
});

export const remotionExportArgs=(preset:CreatorExportPreset,output:string)=>[
  '--codec',preset.codec,
  '--width',String(preset.width),
  '--height',String(preset.height),
  '--fps',String(preset.fps),
  '--video-bitrate',`${preset.videoBitrateMbps}M`,
  '--audio-bitrate',`${preset.audioBitrateKbps}k`,
  output,
];

export const safeContentRect=(preset:CreatorExportPreset)=>({
  x:preset.safeZone.left,
  y:preset.safeZone.top,
  width:preset.width-preset.safeZone.left-preset.safeZone.right,
  height:preset.height-preset.safeZone.top-preset.safeZone.bottom,
});
