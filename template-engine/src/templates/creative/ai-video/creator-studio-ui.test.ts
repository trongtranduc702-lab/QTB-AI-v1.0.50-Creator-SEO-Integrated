import {describe,expect,it} from 'vitest';
import {clampStudioDuration,createCreatorStudioUiState,studioToolToSurface,templatesForCategory} from './creator-studio-ui';

describe('creator studio ui',()=>{
  it('normalizes duration and maps tools',()=>{
    expect(clampStudioDuration(1)).toBe(5);
    expect(clampStudioDuration(999)).toBe(600);
    expect(studioToolToSurface('media')).toBe('assets');
    expect(studioToolToSurface('runtime')).toBe('runtime');
  });
  it('filters templates and creates safe defaults',()=>{
    expect(templatesForCategory('tech').every((item)=>item.category==='tech')).toBe(true);
    expect(createCreatorStudioUiState().aspect).toBe('9:16');
  });
});
