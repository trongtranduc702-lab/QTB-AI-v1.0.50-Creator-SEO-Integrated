import type {AiVideoSceneDirection, CameraMove, SceneArchetype} from './types';

const has = (text: string, pattern: RegExp) => pattern.test(text.toLowerCase());

export const detectSceneArchetype = (narration: string, sceneIndex = 0): SceneArchetype => {
  const t = narration.trim();
  if (sceneIndex === 0) return 'hook';
  if (has(t, /\b(vs\.?|versus|so với|khác nhau|trước.*sau|before|after)\b/)) return 'comparison';
  if (has(t, /\b(\d+[.,]?\d*%|\d+[.,]?\d*\s?(triệu|tỷ|nghìn|k|m)|tăng|giảm|doanh thu|số liệu|thống kê)\b/)) return 'data';
  if (has(t, /\b(bước|step|đầu tiên|tiếp theo|sau đó|quy trình|workflow|process)\b/)) return 'process';
  if (has(t, /\b(năm|tháng|ngày|timeline|lịch sử|giai đoạn|từ .* đến)\b/)) return 'timeline';
  if (has(t, /\b(app|ứng dụng|website|trình duyệt|browser|điện thoại|phone|demo|giao diện|ui)\b/)) return 'device-demo';
  if (has(t, /\b(nguồn|source|bài viết|article|ảnh|hình ảnh|video|clip|b-roll)\b/)) return 'source-media';
  if (has(t, /\b(hệ thống|kiến trúc|kết nối|mạng lưới|quan hệ|node|flow|luồng)\b/)) return 'diagram';
  if (has(t, /\b(cảm giác|cảm xúc|im lặng|suy nghĩ|khoảnh khắc|nhớ|ước mơ)\b/)) return 'emotional-hold';
  if (t.length <= 90) return 'kinetic-text';
  return 'montage';
};

const cameraFor = (archetype: SceneArchetype, sceneIndex: number): CameraMove => {
  switch (archetype) {
    case 'hook': return 'push-in';
    case 'comparison': return sceneIndex % 2 ? 'pan-right' : 'pan-left';
    case 'timeline': return 'pan-right';
    case 'device-demo': return 'push-in';
    case 'source-media': return sceneIndex % 2 ? 'drift' : 'push-in';
    case 'montage': return 'drift';
    case 'emotional-hold': return 'pull-out';
    default: return 'none';
  }
};

export const directAiVideoScene = (narration: string, sceneIndex = 0): AiVideoSceneDirection => {
  const archetype = detectSceneArchetype(narration, sceneIndex);
  const highEnergy = archetype === 'hook' || archetype === 'kinetic-text' || archetype === 'montage';
  const lowEnergy = archetype === 'emotional-hold' || archetype === 'data';
  return {
    archetype,
    camera: cameraFor(archetype, sceneIndex),
    energy: highEnergy ? 'high' : lowEnergy ? 'low' : 'medium',
    reason: `Narration maps to ${archetype}; camera and pacing should reinforce that meaning rather than add decorative motion.`,
  };
};
