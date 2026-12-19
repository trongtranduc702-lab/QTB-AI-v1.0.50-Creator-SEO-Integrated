import React from 'react';
import {AbsoluteFill} from 'remotion';
import {BackgroundMusic} from '../../../components/BackgroundMusic';
import {Subtitles} from '../../../components/Subtitles';
import {COLORS, FONT_MAIN} from './tokens';

export interface LayoutProps {
  slug: string;
  headline: string;
  publicationDate: string;
  titleAccent?: string | null;
  bgMusic?: string | null;
  showSubtitles?: boolean;
  children?: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  slug,
  headline,
  publicationDate,
  titleAccent = null,
  bgMusic = null,
  showSubtitles = true,
  children,
}) => {
  const accent = titleAccent?.trim() ?? '';
  const accentIndex = accent ? headline.indexOf(accent) : -1;

  return (
    <AbsoluteFill
      style={{
        overflow: 'hidden',
        background: COLORS.red,
        color: COLORS.white,
        fontFamily: FONT_MAIN,
      }}
    >
      <BackgroundMusic src={bgMusic} />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(circle at 100% 78%, #D82A09 0%, transparent 48%), linear-gradient(155deg, ${COLORS.redDark} 0%, ${COLORS.red} 47%, #C82508 100%)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: -310,
          top: -336,
          width: 990,
          height: 700,
          transform: 'rotate(-42deg)',
          background: `repeating-linear-gradient(90deg, transparent 0 48px, ${COLORS.orange} 49px 98px, ${COLORS.gold} 99px 102px, transparent 103px 152px)`,
          opacity: 0.85,
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 352,
          top: -30,
          width: 340,
          height: 200,
          transform: 'skewX(-32deg)',
          background: 'repeating-linear-gradient(125deg, rgba(255,210,73,0.56) 0 2px, transparent 2px 17px)',
          opacity: 0.65,
        }}
      />

      {children}

      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 1190,
          width: 590,
          height: 16,
          borderRadius: '0 999px 999px 0',
          background: `linear-gradient(90deg, ${COLORS.orange} 0%, ${COLORS.orangeLight} 84%, ${COLORS.gold} 100%)`,
          boxShadow: '0 3px 10px rgba(85,17,7,0.35)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: 1520,
          height: 630,
          left: -200,
          top: 1210,
          border: '2px solid rgba(255,179,75,0.23)',
          borderRadius: '50%',
          pointerEvents: 'none',
        }}
      />

      {publicationDate ? <div
        style={{
          position: 'absolute',
          left: 108,
          top: 1270,
          color: '#FFE7CB',
          fontSize: 26,
          fontWeight: 700,
          letterSpacing: '0.02em',
        }}
      >
        Ngày đăng: {publicationDate}
      </div> : null}

      <div
        style={{
          position: 'absolute',
          left: 108,
          right: 88,
          top: 1360,
          maxHeight: 244,
          overflow: 'hidden',
          fontSize: headline.length > 78 ? 46 : headline.length > 56 ? 53 : 62,
          fontWeight: 800,
          lineHeight: 1.18,
          letterSpacing: '-0.035em',
          textShadow: `2px 3px 0 ${COLORS.redDeep}`,
        }}
      >
        {accentIndex < 0 ? (
          headline
        ) : (
          <>
            {headline.slice(0, accentIndex)}
            <span style={{color: COLORS.gold}}>{accent}</span>
            {headline.slice(accentIndex + accent.length)}
          </>
        )}
      </div>

      {showSubtitles ? (
        <Subtitles slug={slug} activeColor={COLORS.gold} fontSize={34} maxWords={6} />
      ) : null}
    </AbsoluteFill>
  );
};
