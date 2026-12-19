import {loadFont} from '@remotion/google-fonts/BeVietnamPro';

export const {fontFamily: FONT_MAIN} = loadFont('normal', {
  weights: ['400', '600', '700', '800', '900'],
  subsets: ['latin', 'vietnamese'],
});

export const COLORS = {
  crimson: '#C71332',
  crimsonDark: '#9F0E28',
  crimsonDeep: '#730A20',
  white: '#FFFFFF',
  pale: '#FFE6EA',
  mediaBackground: '#17151A',
} as const;

export const TEMPLATE_META = {
  id: 'news/crimson-timeline',
  name: 'Crimson Timeline',
  category: 'news',
  description: 'Bản tin nền đỏ, media nguồn lớn và trục thời gian dẫn vào tiêu đề.',
  aspectRatio: '9:16' as const,
  fps: 30,
} as const;
