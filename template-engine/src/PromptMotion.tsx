import React from 'react';
import {
  AbsoluteFill,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

export type PromptMotionScene = {
  kind: 'title' | 'metric' | 'steps' | 'quote' | 'chart' | 'cta';
  kicker: string;
  headline: string;
  body: string;
  items: string[];
  metric: string;
  unit: string;
  attribution: string;
  chartValues: number[];
  chartLabels: string[];
  durationFrames: number;
};

export type PromptMotionPlan = {
  title: string;
  scenes: PromptMotionScene[];
};

export type PromptMotionProps = {
  plan: PromptMotionPlan;
  theme: 'neon' | 'editorial' | 'warm';
  ratio: '9:16' | '16:9';
};

const PALETTES = {
  neon: {background: '#080c12', surface: '#111925', text: '#f4f7ff', muted: '#9aa8bb', accent: '#a8ff60', secondary: '#69d6ff'},
  editorial: {background: '#f2efe7', surface: '#fffdf7', text: '#17221f', muted: '#64716a', accent: '#146b55', secondary: '#d7754a'},
  warm: {background: '#17100e', surface: '#261814', text: '#fff4e8', muted: '#d1a999', accent: '#ff9b62', secondary: '#ffd36c'},
} as const;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const MotionScene: React.FC<{
  scene: PromptMotionScene;
  index: number;
  count: number;
  duration: number;
  theme: PromptMotionProps['theme'];
}> = ({scene, index, count, duration, theme}) => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const colors = PALETTES[theme] || PALETTES.neon;
  const entrance = spring({frame, fps, config: {damping: 20, stiffness: 105, mass: 0.85}});
  const exit = interpolate(frame, [Math.max(0, duration - 10), duration], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const opacity = Math.min(1, entrance, exit);
  const lift = interpolate(entrance, [0, 1], [height * 0.055, 0]);
  const titleSize = Math.round(Math.min(width * 0.086, height * 0.095));
  const bodySize = Math.round(Math.min(width * 0.032, height * 0.034));
  const baseStyle: React.CSSProperties = {
    color: colors.text,
    fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    textAlign: 'center',
    width: '100%',
    maxWidth: width * 0.82,
    opacity,
    transform: `translateY(${lift}px)`,
  };

  const Eyebrow = () => (
    <div style={{display: 'inline-flex', alignItems: 'center', gap: 12, marginBottom: height * 0.025, color: colors.accent, fontSize: bodySize * 0.82, fontWeight: 850, letterSpacing: '0.18em', textTransform: 'uppercase'}}>
      <span style={{width: 28, height: 2, backgroundColor: colors.accent, borderRadius: 2}} />
      {scene.kicker || `CHỦ ĐỀ ${String(index + 1).padStart(2, '0')}`}
    </div>
  );

  const Headline = ({size = titleSize}: {size?: number}) => (
    <div style={{fontSize: size, lineHeight: 1.05, fontWeight: 900, letterSpacing: '-0.055em', overflowWrap: 'anywhere'}}>
      {scene.headline || scene.body || 'Một ý tưởng mới'}
    </div>
  );

  const Body = () => scene.body ? (
    <div style={{marginTop: height * 0.025, color: colors.muted, fontSize: bodySize, lineHeight: 1.5, fontWeight: 550}}>{scene.body}</div>
  ) : null;

  let content: React.ReactNode;
  if (scene.kind === 'metric') {
    content = <div style={baseStyle}><Eyebrow /><Headline size={Math.round(titleSize * 0.68)} /><div style={{marginTop: height * 0.045, color: colors.accent, fontSize: Math.round(Math.min(width * 0.19, height * 0.2)), lineHeight: 0.98, fontWeight: 950, letterSpacing: '-0.07em', textShadow: `0 0 42px ${colors.accent}33`}}>{scene.metric || '01'}<span style={{fontSize: bodySize, letterSpacing: 0, marginLeft: 10}}>{scene.unit}</span></div><Body /></div>;
  } else if (scene.kind === 'steps') {
    const rows = (scene.items || []).slice(0, 4);
    content = <div style={{...baseStyle, maxWidth: width * 0.84}}><Eyebrow /><Headline size={Math.round(titleSize * 0.72)} /><div style={{display: 'grid', gap: height * 0.014, marginTop: height * 0.035, textAlign: 'left'}}>{rows.map((item, rowIndex) => {
      const appear = spring({frame: frame - rowIndex * 5, fps, config: {damping: 18, stiffness: 120}});
      return <div key={`${rowIndex}-${item}`} style={{display: 'grid', gridTemplateColumns: `${bodySize * 2.3}px 1fr`, alignItems: 'center', gap: 14, padding: `${height * 0.018}px ${width * 0.035}px`, border: `1px solid ${colors.accent}30`, borderRadius: 16, backgroundColor: colors.surface, opacity: appear, transform: `translateX(${interpolate(appear, [0, 1], [-width * 0.06, 0])}px)`}}><span style={{display: 'grid', placeItems: 'center', width: bodySize * 2.2, height: bodySize * 2.2, borderRadius: '50%', backgroundColor: colors.accent, color: colors.background, fontSize: bodySize * 0.78, fontWeight: 900}}>{String(rowIndex + 1).padStart(2, '0')}</span><span style={{fontSize: bodySize * 1.06, lineHeight: 1.32, fontWeight: 750}}>{item}</span></div>;
    })}</div><Body /></div>;
  } else if (scene.kind === 'quote') {
    content = <div style={baseStyle}><Eyebrow /><div style={{fontSize: Math.round(titleSize * 0.82), lineHeight: 1.18, fontWeight: 850, letterSpacing: '-0.045em', overflowWrap: 'anywhere'}}>“{scene.body || scene.headline}”</div><div style={{marginTop: height * 0.04, color: colors.accent, fontSize: bodySize, fontWeight: 800}}>{scene.attribution || scene.headline}</div></div>;
  } else if (scene.kind === 'chart') {
    const values = (scene.chartValues || []).slice(0, 6);
    const maxValue = Math.max(1, ...values);
    content = <div style={{...baseStyle, maxWidth: width * 0.86}}><Eyebrow /><Headline size={Math.round(titleSize * 0.66)} /><div style={{display: 'flex', alignItems: 'end', justifyContent: 'center', gap: width * 0.025, height: height * 0.28, marginTop: height * 0.04, padding: `0 ${width * 0.025}px`, borderBottom: `1px solid ${colors.muted}55`}}>{values.map((value, barIndex) => {
      const delay = barIndex * 4;
      const progress = spring({frame: frame - delay, fps, config: {damping: 18, stiffness: 90}});
      const barHeight = clamp((value / maxValue) * height * 0.22 * progress, 0, height * 0.24);
      return <div key={`${barIndex}-${value}`} style={{display: 'grid', justifyItems: 'center', alignContent: 'end', height: '100%', flex: '1 1 0', minWidth: 0, gap: 8}}><span style={{color: colors.text, fontSize: bodySize * 0.75, fontWeight: 800}}>{value}</span><div style={{width: '100%', maxWidth: 74, height: barHeight, minHeight: value ? 4 : 0, borderRadius: '12px 12px 3px 3px', background: `linear-gradient(180deg, ${colors.accent}, ${colors.secondary})`, boxShadow: `0 0 24px ${colors.accent}25`}} /><span style={{color: colors.muted, fontSize: bodySize * 0.65, lineHeight: 1.2, overflowWrap: 'anywhere'}}>{scene.chartLabels?.[barIndex] || `M${barIndex + 1}`}</span></div>;
    })}</div><Body /></div>;
  } else if (scene.kind === 'cta') {
    content = <div style={baseStyle}><div style={{display: 'grid', placeItems: 'center', width: width * 0.13, height: width * 0.13, maxWidth: 112, maxHeight: 112, margin: `0 auto ${height * 0.035}`, borderRadius: '50%', background: `linear-gradient(135deg, ${colors.accent}, ${colors.secondary})`, color: colors.background, fontSize: width * 0.07, fontWeight: 950}}>↗</div><Eyebrow /><Headline /><Body /></div>;
  } else {
    content = <div style={baseStyle}><Eyebrow /><Headline /><Body /></div>;
  }

  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', padding: `${height * 0.1}px ${width * 0.09}px`}}>
      <AbsoluteFill style={{background: `radial-gradient(ellipse at 50% 42%, ${colors.accent}16, transparent 53%), radial-gradient(ellipse at 8% 88%, ${colors.secondary}13, transparent 40%), ${colors.background}`}} />
      <AbsoluteFill style={{opacity: 0.11, backgroundImage: `linear-gradient(${colors.muted}44 1px, transparent 1px), linear-gradient(90deg, ${colors.muted}44 1px, transparent 1px)`, backgroundSize: `${Math.round(width * 0.065)}px ${Math.round(width * 0.065)}px`, maskImage: 'linear-gradient(to bottom, transparent, black 25%, black 75%, transparent)'}} />
      <div style={{position: 'absolute', top: height * 0.12, right: width * 0.09, width: width * 0.24, height: width * 0.24, maxWidth: 240, maxHeight: 240, borderRadius: '50%', border: `1px solid ${colors.accent}35`, transform: `scale(${0.9 + 0.08 * Math.sin(frame / Math.max(1, fps * 2))})`, opacity: 0.55}} />
      {content}
      <div style={{position: 'absolute', bottom: height * 0.045, left: width * 0.09, right: width * 0.09, display: 'flex', justifyContent: 'space-between', color: colors.muted, fontSize: Math.max(12, width * 0.014), fontWeight: 800, letterSpacing: '0.12em'}}><span>QTB · MOTION</span><span>{String(index + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}</span></div>
    </AbsoluteFill>
  );
};

export const PromptMotionVideo: React.FC<PromptMotionProps> = ({plan, theme}) => {
  let from = 0;
  return <AbsoluteFill style={{backgroundColor: PALETTES[theme]?.background || PALETTES.neon.background}}>{plan.scenes.map((scene, index) => {
    const duration = Math.max(24, Math.round(scene.durationFrames || 90));
    const start = from;
    from += duration;
    return <Sequence key={`${start}-${index}`} from={start} durationInFrames={duration} premountFor={8}><MotionScene scene={scene} index={index} count={plan.scenes.length} duration={duration} theme={theme} /></Sequence>;
  })}</AbsoluteFill>;
};
