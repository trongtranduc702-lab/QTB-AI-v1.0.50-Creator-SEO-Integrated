import React from 'react';
import {AbsoluteFill} from 'remotion';
import {BackgroundMusic} from '../../../components/BackgroundMusic';
import {Subtitles} from '../../../components/Subtitles';
import {COLORS, FONT_MAIN} from './tokens';

export interface LayoutProps {
  slug: string;
  headline: string;
  publicationDate: string;
  bgMusic?: string | null;
  showSubtitles?: boolean;
  children?: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  slug,
  headline,
  publicationDate,
  bgMusic = null,
  showSubtitles = true,
  children,
}) => (
  <AbsoluteFill
    style={{
      overflow: 'hidden',
      background: COLORS.crimson,
      color: COLORS.white,
      fontFamily: FONT_MAIN,
    }}
  >
    <BackgroundMusic src={bgMusic} />

    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: `linear-gradient(155deg, ${COLORS.crimsonDark} 0%, ${COLORS.crimson} 52%, #D81739 100%)`,
      }}
    />
    <div
      style={{
        position: 'absolute',
        inset: 0,
        opacity: 0.12,
        background: 'repeating-linear-gradient(124deg, transparent 0 7px, rgba(255,255,255,0.22) 8px, transparent 10px)',
      }}
    />
    {children}

    <div
      style={{
        position: 'absolute',
        left: 84,
        top: 1246,
        width: 3,
        height: 394,
        background: 'rgba(255,255,255,0.84)',
      }}
    />
    <div
      style={{
        position: 'absolute',
        left: 69,
        top: 1229,
        width: 34,
        height: 34,
        borderRadius: '50%',
        background: COLORS.white,
        boxShadow: `0 0 0 8px ${COLORS.crimson}`,
      }}
    />

    <div
      style={{
        position: 'absolute',
        left: 138,
        right: 64,
        top: 1223,
      }}
    >
      {publicationDate ? <div
        style={{
          fontSize: 30,
          fontWeight: 700,
          letterSpacing: '-0.02em',
          color: COLORS.pale,
        }}
      >
        Ngày đăng: {publicationDate}
      </div> : null}
      <div
        style={{
          marginTop: 58,
          maxHeight: 306,
          overflow: 'hidden',
          fontSize: headline.length > 90 ? 48 : headline.length > 62 ? 55 : 64,
          fontWeight: 800,
          lineHeight: 1.19,
          letterSpacing: '-0.035em',
          textShadow: `2px 3px 0 ${COLORS.crimsonDeep}`,
        }}
      >
        {headline}
      </div>
    </div>

    {showSubtitles ? (
      <Subtitles slug={slug} activeColor={COLORS.pale} fontSize={34} maxWords={6} />
    ) : null}
  </AbsoluteFill>
);
