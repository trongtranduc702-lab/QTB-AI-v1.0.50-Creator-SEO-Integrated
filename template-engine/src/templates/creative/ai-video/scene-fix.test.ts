import {describe,expect,it} from 'vitest';
import {composeAiVideoScenes} from './scene-composer';
import {applySceneFix,suggestSceneFixes} from './scene-fix';

describe('scene fix',()=>{it('applies viral fix locally',()=>{const scene=composeAiVideoScenes(['Một bí mật khiến video này khác biệt'])[0];const fixed=applySceneFix(scene,'more-viral');expect(fixed.scene.headlineMaxWords).toBeLessThanOrEqual(6);expect(fixed.mediaRegenerationRequested).toBe(false);});it('requests broll without touching render globally',()=>{const scene=composeAiVideoScenes(['Hãy nhìn vào giao diện này'])[0];expect(applySceneFix(scene,'change-broll').mediaRegenerationRequested).toBe(true);expect(suggestSceneFixes(scene).length).toBeGreaterThan(0);});});
