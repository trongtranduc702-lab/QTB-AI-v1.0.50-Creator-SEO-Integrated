import {describe,expect,it} from 'vitest';
import {composeAiVideoScenes} from './scene-composer';
import {updateSceneAt} from './scene-inspector';

describe('scene inspector',()=>{it('patches one scene only',()=>{const scenes=composeAiVideoScenes(['Hook mạnh','Doanh thu tăng 42%']);const next=updateSceneAt(scenes,1,{camera:'push-in',cameraIntensity:1.2});expect(next[0]).toEqual(scenes[0]);expect(next[1].camera).toBe('push-in');});});
