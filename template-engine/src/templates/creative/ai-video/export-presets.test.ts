import {describe,expect,it} from 'vitest';
import {getCreatorExportPreset,safeContentRect,validateExportDuration} from './export-presets';
describe('export presets',()=>{it('builds safe zone and duration guard',()=>{const p=getCreatorExportPreset('reels');expect(safeContentRect(p).height).toBeLessThan(p.height);expect(validateExportDuration(p,200).ok).toBe(false);});});
