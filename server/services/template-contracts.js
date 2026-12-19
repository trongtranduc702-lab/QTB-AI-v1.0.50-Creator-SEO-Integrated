const fs = require('fs');
const path = require('path');

const CONTRACTS_PATH = path.resolve(__dirname, '..', '..', 'template-engine', 'src', 'templates', 'template-contracts.json');
const CATALOG_PATH = path.resolve(__dirname, '..', '..', 'public', 'videos', 'tramai-templates', 'catalog.json');
const LOCKS_PATH = path.resolve(__dirname, '..', '..', 'template-engine', 'src', 'templates', 'template-locks.json');

function readJson(filePath, fallback) {
  try { return JSON.parse(fs.readFileSync(filePath, 'utf8')); }
  catch (_) { return fallback; }
}

const SOURCE_CONTRACTS = readJson(CONTRACTS_PATH, {version: 1, templates: {}});
const CATALOG = readJson(CATALOG_PATH, []);
const LOCKS = readJson(LOCKS_PATH, {defaults:{creative:{},news:{}},templates:{}});

function genericContract(item) {
  const templateId = String(item?.id || '');
  const category = templateId.startsWith('news/') ? 'news' : 'creative';
  const baseLock = LOCKS.defaults?.[category] || {};
  const ownLock = LOCKS.templates?.[templateId] || {};
  const headlineMax = Number(ownLock.headlineMax?.body || baseLock.headlineMax?.body || 64);
  const bodyMax = Number(ownLock.bodyMax?.body ?? baseLock.bodyMax?.body ?? 150);
  const globalFields = [
    {
      key: 'headline',
      label: 'Tiêu đề bản test',
      type: 'text',
      maxLength: headlineMax,
      defaultValue: `${String(item?.name || 'VIDEO').toUpperCase()} · NỘI DUNG CỦA BẠN`,
    },
  ];
  if (bodyMax > 0) {
    globalFields.push({
      key: 'body',
      label: 'Nội dung bản test',
      type: 'text',
      maxLength: bodyMax,
      defaultValue: 'Thay nội dung và media, hệ thống vẫn giữ nguyên phong cách của mẫu đã chọn.',
    });
  }
  return {
    id: templateId,
    version: 2,
    name: String(item?.name || templateId),
    description: `${category === 'news' ? 'Khung bản tin' : 'Khung sáng tạo'} được khóa theo mẫu; bạn chỉ thay nội dung và hình ảnh/video.`,
    previewFile: String(item?.file || ''),
    aspectRatio: '9:16',
    width: 1080,
    height: 1920,
    fps: 30,
    layoutMode: 'scene',
    globalFields,
    editableSceneFields: ['headline', 'body', 'media'],
    lockedFeatures: [
      'Bố cục, màu sắc và kiểu chữ của mẫu',
      'Vùng an toàn và tỉ lệ dọc 1080 × 1920',
      'Chuyển động và vai trò cảnh theo mẫu',
      'Chỉ thay tiêu đề, nội dung và media',
    ],
  };
}

const GENERATED_CONTRACTS = Object.fromEntries(
  (Array.isArray(CATALOG) ? CATALOG : [])
    .filter(item => item?.id)
    .map(item => [String(item.id), genericContract(item)]),
);
const CONTRACTS = {
  version: Math.max(2, Number(SOURCE_CONTRACTS.version || 1)),
  templates: {...GENERATED_CONTRACTS, ...(SOURCE_CONTRACTS.templates || {})},
};

function getTemplateContract(templateId) {
  return CONTRACTS.templates?.[String(templateId || '').trim()] || null;
}

function cleanText(value, maxLength) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, Math.max(0, Number(maxLength) || 0));
}

function normalizeTemplateData(templateId, input) {
  const contract = getTemplateContract(templateId);
  if (!contract) return {};
  const source = input && typeof input === 'object' ? input : {};
  return Object.fromEntries((contract.globalFields || []).map(field => {
    const clean = cleanText(source[field.key], field.maxLength);
    return [field.key, clean || String(field.defaultValue || '')];
  }));
}

module.exports = {
  contractsVersion: Number(CONTRACTS.version || 1),
  getTemplateContract,
  normalizeTemplateData,
};
