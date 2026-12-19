import {loadFont} from '@remotion/google-fonts/BeVietnamPro';

export const {fontFamily: FONT_MAIN} = loadFont('normal', {
  weights: ['400', '500', '600', '700', '800', '900'],
  subsets: ['latin', 'vietnamese'],
});

export const COLORS = {
  background: '#0C1920',
  backgroundDeep: '#071219',
  panel: '#142A31',
  ink: '#F5F2EA',
  muted: '#ACC0C0',
  mint: '#66DCC5',
  mediaBackground: '#17252B',
} as const;

export const TEMPLATE_META = {
  id: 'news/midnight-line',
  name: 'Midnight Line',
  category: 'news',
  description: 'Bản tin biên tập nền mực tối, đường xanh ngọc và media nguồn lớn.',
  aspectRatio: '9:16' as const,
  fps: 30,
} as const;
