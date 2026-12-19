import {describe,expect,it} from 'vitest';
import {createStudioConfig} from './studio';
import {createDraftRelease,createTemplateRegistry,listPublishedCreatorTemplates,publishTemplateRelease,upsertTemplateRelease,nextTemplateVersion} from './template-publishing';

describe('template publishing',()=>{it('publishes latest version into creator gallery',()=>{let registry=createTemplateRegistry();const draft=createDraftRelease(createStudioConfig('viral'),{tags:['viral','shorts']});const v1=publishTemplateRelease(draft,'2026-09-04T00:00:00.000Z');registry=upsertTemplateRelease(registry,v1);const v2=publishTemplateRelease(nextTemplateVersion(registry,{...v1,name:'Viral Pro',config:{...v1.config,name:'Viral Pro'}}),'2026-09-04T01:00:00.000Z');registry=upsertTemplateRelease(registry,v2);const list=listPublishedCreatorTemplates(registry);expect(list).toHaveLength(1);expect(list[0].version).toBe(2);expect(list[0].name).toBe('Viral Pro');});});
