import type {CreatorWorkspaceSurface} from './creator-workflow';
import type {AiVideoStylePreset} from './types';

export type CreatorStudioTool = 'create'|'script'|'media'|'audio'|'subtitles'|'effects'|'transitions'|'export'|'projects'|'library'|'runtime';
export type CreatorAspect = '9:16'|'16:9'|'1:1';

export interface CreatorStudioTemplate {
  id: string;
  label: string;
  preset: AiVideoStylePreset;
  category: 'all'|'cultivation'|'cinematic'|'anime'|'shorts'|'tech'|'minimal';
  description: string;
}

export interface CreatorStudioUiState {
  tool: CreatorStudioTool;
  inspectorOpen: boolean;
  templateCategory: CreatorStudioTemplate['category'];
  prompt: string;
  durationSec: number;
  aspect: CreatorAspect;
  preset: AiVideoStylePreset;
}

export const CREATOR_STUDIO_TEMPLATES: CreatorStudioTemplate[] = [
  {id:'cultivation',label:'Tu Tiên',preset:'cinematic',category:'cultivation',description:'Huyền huyễn, núi mây, nhịp điện ảnh.'},
  {id:'sword',label:'Kiếm Hiệp',preset:'cinematic',category:'cinematic',description:'Nhịp kể chuyện mạnh, cảnh hành động rõ.'},
  {id:'mystic',label:'Huyền Huyễn',preset:'viral',category:'anime',description:'Màu sắc nổi bật, chuyển cảnh giàu năng lượng.'},
  {id:'city',label:'Đô Thị',preset:'editorial',category:'shorts',description:'Kể chuyện hiện đại, sạch và nhanh.'},
  {id:'tech',label:'Công Nghệ',preset:'tech',category:'tech',description:'UI, dữ liệu và device demo rõ ràng.'},
  {id:'minimal',label:'Minimal',preset:'minimal',category:'minimal',description:'Ít chi tiết, tập trung nội dung chính.'},
];

export const createCreatorStudioUiState = (initial: Partial<CreatorStudioUiState> = {}): CreatorStudioUiState => ({
  tool: initial.tool ?? 'create',
  inspectorOpen: initial.inspectorOpen ?? true,
  templateCategory: initial.templateCategory ?? 'all',
  prompt: initial.prompt ?? '',
  durationSec: Math.min(600, Math.max(5, Math.round(initial.durationSec ?? 60))),
  aspect: initial.aspect ?? '9:16',
  preset: initial.preset ?? 'cinematic',
});

export const templatesForCategory = (category: CreatorStudioTemplate['category'], templates = CREATOR_STUDIO_TEMPLATES) =>
  category === 'all' ? templates : templates.filter((item)=>item.category===category);

export const studioToolToSurface = (tool: CreatorStudioTool): CreatorWorkspaceSurface => {
  const map: Record<CreatorStudioTool, CreatorWorkspaceSurface> = {
    create:'scene', script:'scene', media:'assets', audio:'scene', subtitles:'scene', effects:'scene', transitions:'timeline', export:'export', projects:'history', library:'assets', runtime:'runtime',
  };
  return map[tool];
};

export const clampStudioDuration = (seconds: number) => Math.min(600,Math.max(5,Math.round(seconds || 60)));
