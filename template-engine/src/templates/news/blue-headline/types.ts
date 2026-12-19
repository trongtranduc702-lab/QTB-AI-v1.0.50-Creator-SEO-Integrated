export type BlueHeadlineAssetKind = 'image' | 'video';

export interface BlueHeadlineAsset {
  id: string;
  kind: BlueHeadlineAssetKind;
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

export interface BlueHeadlineSelection {
  assetId: string;
  fit?: 'cover' | 'contain';
  clipStartSeconds?: number;
  clipEndSeconds?: number;
}

export interface BlueHeadlineSceneSpec {
  startFrame: number;
  durationFrames: number;
  audioSegment: {
    start: number;
    end: number;
    text: string;
  };
  media: BlueHeadlineSelection[];
}

export interface BlueHeadlineSpec {
  templateId: 'news/blue-headline';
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
  mediaAssets: BlueHeadlineAsset[];
  scenes: BlueHeadlineSceneSpec[];
}
