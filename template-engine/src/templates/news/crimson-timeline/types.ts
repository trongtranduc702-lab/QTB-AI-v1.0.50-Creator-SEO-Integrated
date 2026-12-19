export type CrimsonTimelineAssetKind = 'image' | 'video';

export interface CrimsonTimelineAsset {
  id: string;
  kind: CrimsonTimelineAssetKind;
  /** Remote URL, or a path relative to public/. */
  src: string;
  storage: 'local' | 'remote';
  sourcePageUrl: string;
  sourceMediaUrl: string;
  credit: string;
  caption?: string | null;
  alt?: string | null;
  width: number;
  height: number;
  duration?: number;
}

export interface CrimsonTimelineSelection {
  assetId: string;
  fit?: 'cover' | 'contain';
  clipStartSeconds?: number;
  clipEndSeconds?: number;
}

export interface CrimsonTimelineSceneSpec {
  startFrame: number;
  durationFrames: number;
  audioSegment: {
    start: number;
    end: number;
    text: string;
  };
  media: CrimsonTimelineSelection[];
}

export interface CrimsonTimelineSpec {
  templateId: 'news/crimson-timeline';
  slug: string;
  totalFrames: number;
  video: {
    title: string;
    date: string;
    bgMusic: string | null;
  };
  source: {
    articleUrl: string;
    publisher: string;
    evidenceManifest: string;
  };
  mediaAssets: CrimsonTimelineAsset[];
  scenes: CrimsonTimelineSceneSpec[];
}
