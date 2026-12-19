import React from 'react';
import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';

export interface KineticHeadlineProps {
  text: string;
  accent?: string;
  color?: string;
  fontSize?: number;
  maxWidth?: number;
  emphasis?: string[];
  align?: 'left' | 'center';
}

export const KineticHeadline: React.FC<KineticHeadlineProps> = ({
  text, accent = '#FACC15', color = '#FFFFFF', fontSize = 84, maxWidth = 920,
  emphasis = [], align = 'center',
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const words = text.trim().split(/\s+/);
  return (
    <div style={{display: 'flex', flexWrap: 'wrap', justifyContent: align === 'center' ? 'center' : 'flex-start', gap: '8px 18px', maxWidth, textAlign: align}}>
      {words.map((word, i) => {
        const local = Math.max(0, frame - i * 2.2);
        const pop = spring({frame: local, fps, config: {damping: 16, stiffness: 150, mass: 0.55}});
        const opacity = interpolate(local, [0, 5], [0, 1], {extrapolateRight: 'clamp'});
        const clean = word.replace(/[.,!?;:]/g, '').toLowerCase();
        const hot = emphasis.some((e) => e.toLowerCase() === clean);
        return (
          <span key={`${word}-${i}`} style={{
            color: hot ? accent : color,
            fontSize: hot ? fontSize * 1.06 : fontSize,
            fontWeight: hot ? 900 : 800,
            lineHeight: 1.02,
            letterSpacing: '-0.045em',
            opacity,
            transform: `translateY(${(1-pop)*34}px) scale(${0.92 + pop*0.08})`,
            transformOrigin: 'center bottom',
            textShadow: hot ? `0 0 28px ${accent}33` : undefined,
          }}>{word}</span>
        );
      })}
    </div>
  );
};
