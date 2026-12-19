import {Video} from '@remotion/media';
import React from 'react';
import {
  AbsoluteFill,
  Img,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {COLORS, FONT_MAIN} from './tokens';
import type {MidnightLineAsset, MidnightLineSelection} from './types';

export interface MidnightLineSceneProps {
  publisher: string;
  media: Array<MidnightLineSelection & {asset: MidnightLineAsset}>;
  durationFrames: number;
}

const resolveSrc = (src: string) =>
  /^https?:\/\//i.test(src) ? src : staticFile(src);

const MediaSlide: React.FC<{
  item: MidnightLineSelection & {asset: MidnightLineAsset};
  durationFrames: number;
}> = ({item, durationFrames}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const scale = interpolate(frame, [0, durationFrames], [1.01, 1.055], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const fit = item.fit ?? (item.asset.height > item.asset.width ? 'contain' : 'cover');
  const src = resolveSrc(item.asset.src);

  return (
    <AbsoluteFill style={{background: COLORS.mediaBackground}}>
      {fit === 'contain' && item.asset.kind === 'image' ? (
        <Img
          src={src}
          style={{
            position: 'absolute',
            inset: -24,
            width: 'calc(100% + 48px)',
            height: 'calc(100% + 48px)',
            objectFit: 'cover',
            filter: 'blur(28px)',
            opacity: 0.46,
          }}
        />
      ) : null}
      {item.asset.kind === 'video' ? (
        <Video
          src={src}
          muted
          volume={0}
          loop
          trimBefore={Math.max(0, Math.round((item.clipStartSeconds ?? 0) * fps))}
          trimAfter={
            item.clipEndSeconds === undefined
              ? undefined
              : Math.max(1, Math.round(item.clipEndSeconds * fps))
          }
          style={{width: '100%', height: '100%', objectFit: fit}}
        />
      ) : (
        <Img
          src={src}
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            objectFit: fit,
            transform: fit === 'cover' ? `scale(${scale})` : undefined,
          }}
        />
      )}
    </AbsoluteFill>
  );
};

export const MidnightLineScene: React.FC<MidnightLineSceneProps> = ({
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
          left: 48,
          width: 984,
          top: 168,
          height: 1032,
          overflow: 'hidden',
          background: COLORS.mediaBackground,
          boxShadow: '0 16px 38px rgba(0,0,0,0.35)',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: '0 0 56px',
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
            height: 56,
            padding: '14px 34px',
            boxSizing: 'border-box',
            background: COLORS.panel,
            color: COLORS.mint,
            fontFamily: FONT_MAIN,
            fontSize: 20,
            fontWeight: 800,
          }}
        >
          Nguồn: {publisher}
        </div>
      </div>
    </AbsoluteFill>
  );
};
