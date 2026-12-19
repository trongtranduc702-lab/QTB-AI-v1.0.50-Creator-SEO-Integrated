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
      background: COLORS.background,
      color: COLORS.ink,
      fontFamily: FONT_MAIN,
    }}
  >
    <BackgroundMusic src={bgMusic} />
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: `radial-gradient(circle at 110% 4%, #254348 0%, transparent 36%), linear-gradient(180deg, ${COLORS.background} 0%, ${COLORS.backgroundDeep} 100%)`,
      }}
    />
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: 1224,
        bottom: 0,
        opacity: 0.18,
        background: 'repeating-linear-gradient(0deg, transparent 0 33px, rgba(102,220,197,0.16) 34px, transparent 35px)',
      }}
    />
    <svg
      width={1080}
      height={1920}
      viewBox="0 0 1080 1920"
      style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}
    >
      <path
        d="M 1059 180 L 1059 1188"
        fill="none"
        stroke={COLORS.mint}
        strokeWidth={14}
        opacity={0.25}
      />
      <path
        d="M -80 1800 L 290 1660 L 640 1782 L 1130 1610"
        fill="none"
        stroke={COLORS.mint}
        strokeWidth={26}
        strokeLinejoin="round"
        opacity={0.19}
      />
      <path
        d="M -80 1848 L 295 1712 L 643 1834 L 1130 1662"
        fill="none"
        stroke={COLORS.mint}
        strokeWidth={7}
        strokeLinejoin="round"
        opacity={0.55}
      />
      <path
        d="M -50 1940 L 300 1810 L 650 1916 L 1120 1750"
        fill="none"
        stroke={COLORS.mint}
        strokeWidth={18}
        strokeLinejoin="round"
        opacity={0.16}
      />
    </svg>

    <div
      style={{
        position: 'absolute',
        left: 48,
        top: 52,
        width: 8,
        height: 54,
        background: COLORS.mint,
      }}
    />
    <div
      style={{
        position: 'absolute',
        left: 75,
        top: 55,
        fontSize: 30,
        fontWeight: 900,
        letterSpacing: '0.11em',
      }}
    >
      BẢN TIN
    </div>
    {publicationDate ? <div
      style={{
        position: 'absolute',
        right: 48,
        top: 62,
        fontSize: 21,
        fontWeight: 600,
        color: COLORS.muted,
      }}
    >
      Ngày đăng · {publicationDate}
    </div> : null}
    <div
      style={{
        position: 'absolute',
        left: 48,
        right: 48,
        top: 132,
        height: 1,
        background: 'rgba(245,242,234,0.28)',
      }}
    />

    <div
      style={{
        position: 'absolute',
        left: 62,
        top: 182,
        width: 984,
        height: 1032,
        border: `2px solid ${COLORS.mint}`,
        boxSizing: 'border-box',
      }}
    />

    {children}

    <div
      style={{
        position: 'absolute',
        left: 48,
        top: 1274,
        width: 3,
        height: 312,
        background: COLORS.mint,
      }}
    />
    <div
      style={{
        position: 'absolute',
        left: 76,
        right: 76,
        top: 1274,
        display: 'flex',
        alignItems: 'center',
        gap: 18,
        color: COLORS.mint,
        fontSize: 22,
        fontWeight: 800,
        letterSpacing: '0.12em',
      }}
    >
      ĐIỂM CHÍNH
      <span style={{width: 120, height: 2, background: COLORS.mint, opacity: 0.75}} />
    </div>
    <div
      style={{
        position: 'absolute',
        left: 76,
        right: 72,
        top: 1352,
        maxHeight: 245,
        overflow: 'hidden',
        fontSize: headline.length > 78 ? 47 : headline.length > 56 ? 54 : 63,
        fontWeight: 800,
        lineHeight: 1.17,
        letterSpacing: '-0.035em',
      }}
    >
      {headline}
    </div>

    {showSubtitles ? (
      <Subtitles slug={slug} activeColor={COLORS.mint} fontSize={34} maxWords={6} />
    ) : null}
  </AbsoluteFill>
);
