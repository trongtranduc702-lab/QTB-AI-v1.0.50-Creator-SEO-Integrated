import {duplicateStudioConfig, importStudioConfig, normalizeStudioConfig, type AiVideoTemplateStudioConfig} from './studio';

export type TemplatePublishStatus = 'draft' | 'published' | 'archived';

export interface CreatorTemplateRelease {
  templateId: string;
  version: number;
  status: TemplatePublishStatus;
  name: string;
  description: string;
  thumbnail?: string;
  demoVideo?: string;
  tags: string[];
  config: AiVideoTemplateStudioConfig;
  checksum: string;
  createdAt: string;
  publishedAt?: string;
}

export interface CreatorTemplateRegistry {
  schemaVersion: 1;
  releases: CreatorTemplateRelease[];
}

const safeTags = (tags: readonly string[]) => [...new Set(tags.map((x)=>x.trim().toLowerCase()).filter(Boolean))].slice(0,12);
const checksumFor = (config: AiVideoTemplateStudioConfig) => {
  const raw = JSON.stringify(normalizeStudioConfig(config));
  let h1 = 0x811c9dc5; let h2 = 0x9e3779b9;
  for (let i = 0; i < raw.length; i++) { h1 = Math.imul(h1 ^ raw.charCodeAt(i), 0x01000193) >>> 0; h2 = Math.imul(h2 ^ raw.charCodeAt(i), 0x85ebca6b) >>> 0; }
  return `${h1.toString(16).padStart(8,'0')}${h2.toString(16).padStart(8,'0')}`;
};

export const createTemplateRegistry = (): CreatorTemplateRegistry => ({schemaVersion:1,releases:[]});

export const createDraftRelease = (config: AiVideoTemplateStudioConfig, metadata: Partial<Pick<CreatorTemplateRelease,'description'|'thumbnail'|'demoVideo'|'tags'>> = {}): CreatorTemplateRelease => {
  const normalized=normalizeStudioConfig(config);
  return {templateId:normalized.id,version:1,status:'draft',name:normalized.name,description:(metadata.description??'').trim().slice(0,240),thumbnail:metadata.thumbnail,demoVideo:metadata.demoVideo,tags:safeTags(metadata.tags??[]),config:normalized,checksum:checksumFor(normalized),createdAt:new Date().toISOString()};
};

export const publishTemplateRelease = (release: CreatorTemplateRelease, now = new Date().toISOString()): CreatorTemplateRelease => ({...release,status:'published',publishedAt:now,checksum:checksumFor(release.config)});

export const nextTemplateVersion = (registry: CreatorTemplateRegistry, release: CreatorTemplateRelease): CreatorTemplateRelease => {
  const max=registry.releases.filter((item)=>item.templateId===release.templateId).reduce((n,item)=>Math.max(n,item.version),0);
  return {...release,version:max+1,status:'draft',publishedAt:undefined,createdAt:new Date().toISOString(),checksum:checksumFor(release.config)};
};

export const upsertTemplateRelease = (registry: CreatorTemplateRegistry, release: CreatorTemplateRelease): CreatorTemplateRegistry => {
  const rest=registry.releases.filter((item)=>!(item.templateId===release.templateId && item.version===release.version));
  return {schemaVersion:1,releases:[...rest,{...release,config:normalizeStudioConfig(release.config),checksum:checksumFor(release.config)}].sort((a,b)=>a.templateId.localeCompare(b.templateId)||a.version-b.version)};
};

export const listPublishedCreatorTemplates = (registry: CreatorTemplateRegistry): CreatorTemplateRelease[] => {
  const latest=new Map<string,CreatorTemplateRelease>();
  registry.releases.filter((r)=>r.status==='published').forEach((r)=>{const prev=latest.get(r.templateId);if(!prev||r.version>prev.version)latest.set(r.templateId,r);});
  return [...latest.values()].sort((a,b)=>a.name.localeCompare(b.name));
};

export const duplicatePublishedTemplate = (release: CreatorTemplateRelease, name?: string): CreatorTemplateRelease => {
  const config=duplicateStudioConfig(release.config,name||`${release.name} Copy`);
  return createDraftRelease(config,{description:release.description,thumbnail:release.thumbnail,demoVideo:release.demoVideo,tags:release.tags});
};

export const exportTemplateRegistry = (registry: CreatorTemplateRegistry): string => JSON.stringify(registry,null,2);

export const importTemplateRegistry = (raw: string): CreatorTemplateRegistry => {
  const data=JSON.parse(raw) as CreatorTemplateRegistry;
  if(!data||data.schemaVersion!==1||!Array.isArray(data.releases)) throw new Error('Unsupported Creator template registry.');
  return data.releases.reduce((registry,item)=>{
    const config=importStudioConfig(JSON.stringify(item.config));
    return upsertTemplateRelease(registry,{...item,config,tags:safeTags(item.tags??[]),checksum:checksumFor(config)});
  },createTemplateRegistry());
};
