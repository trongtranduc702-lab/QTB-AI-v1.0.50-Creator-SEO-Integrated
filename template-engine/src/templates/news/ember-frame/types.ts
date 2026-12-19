export type EmberFrameAssetKind = 'image' | 'video';

export interface EmberFrameAsset {
  id: string;
  kind: EmberFrameAssetKind;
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

export interface EmberFrameSelection {
  assetId: string;
  fit?: 'cover' | 'contain';
  clipStartSeconds?: number;
  clipEndSeconds?: number;
}

export interface EmberFrameSceneSpec {
  startFrame: number;
  durationFrames: number;
  audioSegment: {
    start: number;
    end: number;
    text: string;
  };
  media: EmberFrameSelection[];
}

export interface EmberFrameSpec {
  templateId: 'news/ember-frame';
  slug: string;
  totalFrames: number;
  video: {
    title: string;
    titleAccent?: string | null;
    date: string;
    bgMusic: string | null;
  };
  source: {
    articleUrl: string;
    publisher: string;
    evidenceManifest: string;
  };
  mediaAssets: EmberFrameAsset[];
  scenes: EmberFrameSceneSpec[];
}
