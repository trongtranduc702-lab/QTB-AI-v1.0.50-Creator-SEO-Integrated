import {loadFont} from '@remotion/google-fonts/BeVietnamPro';

export const {fontFamily: FONT_MAIN} = loadFont('normal', {
  weights: ['400', '600', '700', '800', '900'],
  subsets: ['latin', 'vietnamese'],
});

export const COLORS = {
  red: '#BC1908',
  redDark: '#8F1008',
  redDeep: '#650D09',
  orange: '#F36B19',
  orangeLight: '#FF9A2C',
  gold: '#FFD249',
  white: '#FFFFFF',
  mediaBackground: '#231914',
} as const;

export const TEMPLATE_META = {
  id: 'news/ember-frame',
  name: 'Ember Frame',
  category: 'news',
  description: 'Khung tin đỏ cam với media nguồn lớn, đường sáng chéo và tiêu đề nhấn vàng.',
  aspectRatio: '9:16' as const,
  fps: 30,
} as const;
