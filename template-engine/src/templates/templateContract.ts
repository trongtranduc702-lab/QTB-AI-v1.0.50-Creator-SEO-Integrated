import contracts from './template-contracts.json';
import {TEMPLATE_REGISTRY} from './registry';
import {getTemplateLock} from './templateLock';

export type TemplateContractField = {
  key: string;
  label: string;
  type: 'text';
  maxLength: number;
  defaultValue: string;
};

export type TemplateContract = {
  id: string;
  version: number;
  name: string;
  description: string;
  previewFile: string;
  aspectRatio: '9:16';
  width: number;
  height: number;
  fps: number;
  layoutMode: 'persistent' | 'scene';
  globalFields: TemplateContractField[];
  editableSceneFields: string[];
  lockedFeatures: string[];
};

export type TemplateData = Record<string, string>;

const explicitContracts = contracts.templates as Record<string, TemplateContract>;

const genericContract = (templateId: string): TemplateContract | null => {
  const entry = TEMPLATE_REGISTRY.find((item) => item.id === templateId);
  if (!entry) return null;
  const lock = getTemplateLock(templateId);
  const globalFields: TemplateContractField[] = [{
    key: 'headline',
    label: 'Tiêu đề bản test',
    type: 'text',
    maxLength: lock.headlineMax.body,
    defaultValue: `${entry.name.toUpperCase()} · NỘI DUNG CỦA BẠN`,
  }];
  if (lock.bodyMax.body > 0) {
    globalFields.push({
      key: 'body',
      label: 'Nội dung bản test',
      type: 'text',
      maxLength: lock.bodyMax.body,
      defaultValue: 'Thay nội dung và media, hệ thống vẫn giữ nguyên phong cách của mẫu đã chọn.',
    });
  }
  return {
    id: entry.id,
    version: 2,
    name: entry.name,
    description: `${entry.category === 'news' ? 'Khung bản tin' : 'Khung sáng tạo'} được khóa theo mẫu; bạn chỉ thay nội dung và hình ảnh/video.`,
    previewFile: `/videos/tramai-templates/${entry.id.replace('/', '-')}.mp4?v=real-scenes-4`,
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
};

export const getTemplateContract = (templateId: string): TemplateContract | null =>
  explicitContracts[templateId] ?? genericContract(templateId);

const cleanText = (value: unknown, maxLength: number) =>
  String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, Math.max(0, maxLength));

export const normalizeTemplateData = (templateId: string, input?: TemplateData): TemplateData => {
  const contract = getTemplateContract(templateId);
  if (!contract) return {};
  return Object.fromEntries(contract.globalFields.map((field) => {
    const clean = cleanText(input?.[field.key], field.maxLength);
    return [field.key, clean || field.defaultValue];
  }));
};
