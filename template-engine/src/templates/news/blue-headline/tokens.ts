import {loadFont} from '@remotion/google-fonts/BeVietnamPro';

export const {fontFamily: FONT_MAIN} = loadFont('normal', {
  weights: ['400', '600', '700', '800', '900'],
  subsets: ['latin', 'vietnamese'],
});

export const COLORS = {
  blue: '#6888C9',
  blueDark: '#345CA6',
  blueDeep: '#17396F',
  bluePale: '#EAF0FA',
  orange: '#E85D20',
  white: '#FFFFFF',
  mediaBackground: '#172238',
} as const;

export const TEMPLATE_META = {
  id: 'news/blue-headline',
  name: 'Blue Headline',
  category: 'news',
  description: 'Bản tin ảnh nguồn lớn và tiêu đề trắng trên nền xanh với điểm nhấn cam.',
  aspectRatio: '9:16' as const,
  fps: 30,
} as const;
