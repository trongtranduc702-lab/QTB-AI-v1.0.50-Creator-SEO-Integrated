import {Video} from '@remotion/media';
import React from 'react';
import {
  AbsoluteFill,
  Easing,
  Img,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {COLORS, FONT_MAIN} from './tokens';
import type {CrimsonTimelineAsset, CrimsonTimelineSelection} from './types';

export interface CrimsonTimelineSceneProps {
  publisher: string;
  media: Array<CrimsonTimelineSelection & {asset: CrimsonTimelineAsset}>;
  durationFrames: number;
}

const resolveSrc = (src: string) =>
  /^https?:\/\//i.test(src) ? src : staticFile(src);

const MediaSlide: React.FC<{
  item: CrimsonTimelineSelection & {asset: CrimsonTimelineAsset};
  durationFrames: number;
}> = ({item, durationFrames}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const reveal = interpolate(frame, [0, Math.min(12, durationFrames)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const scale = interpolate(frame, [0, durationFrames], [1.01, 1.055], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const fit = item.fit ?? (item.asset.height > item.asset.width ? 'contain' : 'cover');

  return (
    <AbsoluteFill style={{background: COLORS.mediaBackground}}>
      {item.asset.kind === 'video' ? (
        <Video
          src={resolveSrc(item.asset.src)}
          muted
          volume={0}
          loop
          trimBefore={Math.max(0, Math.round((item.clipStartSeconds ?? 0) * fps))}
          trimAfter={
            item.clipEndSeconds === undefined
              ? undefined
              : Math.max(1, Math.round(item.clipEndSeconds * fps))
          }
          objectFit={fit}
          style={{width: '100%', height: '100%'}}
        />
      ) : (
        <Img
          src={resolveSrc(item.asset.src)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: fit,
            transform: fit === 'cover' ? `scale(${scale})` : undefined,
          }}
        />
      )}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: COLORS.mediaBackground,
          opacity: item.asset.src.startsWith('creator-storyboard/') ? 0 : (1 - reveal) * 0.24,
        }}
      />
    </AbsoluteFill>
  );
};

export const CrimsonTimelineScene: React.FC<CrimsonTimelineSceneProps> = ({
  publisher,
  media,
  durationFrames,
}) => {
  const {fps} = useVideoConfig();
  const slideDuration = Math.max(1, Math.floor(durationFrames / Math.max(1, media.length)));

  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 108,
          height: 1048,
          borderTop: `4px solid ${COLORS.white}`,
          borderBottom: `4px solid ${COLORS.white}`,
          overflow: 'hidden',
          background: COLORS.mediaBackground,
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: '0 0 48px',
            overflow: 'hidden',
            background: COLORS.mediaBackground,
          }}
        >
          {media.map((item, index) => {
            const from = index * slideDuration;
            const remaining = durationFrames - from;
            const itemDuration =
              index === media.length - 1
                ? Math.max(1, remaining)
                : Math.min(slideDuration, remaining);

            return (
              <Sequence
                key={`${item.asset.id}-${index}`}
                from={from}
                durationInFrames={itemDuration}
                premountFor={fps}
              >
                <MediaSlide item={item} durationFrames={itemDuration} />
              </Sequence>
            );
          })}
        </div>

        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: 48,
            padding: '10px 30px',
            boxSizing: 'border-box',
            background: 'rgba(255,255,255,0.97)',
            color: COLORS.crimsonDeep,
            fontFamily: FONT_MAIN,
            fontSize: 19,
            fontWeight: 800,
          }}
        >
          Nguồn: {publisher}
        </div>
      </div>
    </AbsoluteFill>
  );
};
