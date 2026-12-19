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
      background: COLORS.blue,
      color: COLORS.white,
      fontFamily: FONT_MAIN,
    }}
  >
    <BackgroundMusic src={bgMusic} />
    {children}

    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: 1168,
        bottom: 0,
        background: `linear-gradient(160deg, ${COLORS.blueDark} 0%, ${COLORS.blue} 44%, #7492CF 100%)`,
      }}
    />
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: 1168,
        height: 11,
        background: COLORS.orange,
      }}
    />
    <div
      style={{
        position: 'absolute',
        left: 68,
        right: 68,
        top: 1214,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 24,
      }}
    >
      <span
        style={{
          padding: '10px 20px',
          background: COLORS.blueDeep,
          color: COLORS.white,
          fontSize: 25,
          fontWeight: 800,
          letterSpacing: '0.07em',
        }}
      >
        TIN TỨC
      </span>
      {publicationDate ? <span
        style={{
          color: COLORS.bluePale,
          fontSize: 24,
          fontWeight: 700,
          whiteSpace: 'nowrap',
        }}
      >
        {publicationDate}
      </span> : null}
    </div>

    <div
      style={{
        position: 'absolute',
        left: 68,
        right: 68,
        top: 1330,
        color: COLORS.orange,
        fontSize: 50,
        fontWeight: 900,
        letterSpacing: '-0.025em',
        WebkitTextStroke: `2px ${COLORS.white}`,
        paintOrder: 'stroke fill',
        textShadow: `3px 4px 0 ${COLORS.blueDeep}`,
      }}
    >
      ĐIỂM TIN HÔM NAY
    </div>

    <div
      style={{
        position: 'absolute',
        left: 68,
        right: 68,
        top: 1422,
        maxHeight: 214,
        overflow: 'hidden',
        fontSize: headline.length > 68 ? 49 : headline.length > 48 ? 55 : 62,
        fontWeight: 900,
        lineHeight: 1.16,
        letterSpacing: '-0.035em',
        textShadow: `3px 4px 0 ${COLORS.blueDeep}`,
      }}
    >
      {headline}
    </div>

    {showSubtitles ? (
      <Subtitles slug={slug} activeColor={COLORS.orange} fontSize={34} maxWords={6} />
    ) : null}
  </AbsoluteFill>
);
