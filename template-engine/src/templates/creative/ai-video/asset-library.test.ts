import {describe,expect,it} from 'vitest';
import {addCreatorAsset,markAssetUsed,queryCreatorAssets,suggestReusableAssets} from './asset-library';
describe('asset library',()=>{it('searches and ranks reusable assets',()=>{let s={assets:[]};s=addCreatorAsset(s,{id:'a',kind:'broll',name:'City night',src:'city.mp4',tags:['city','night'],createdAt:1});s=markAssetUsed(s,'a',10);expect(queryCreatorAssets(s,{text:'night'})[0].id).toBe('a');expect(suggestReusableAssets(s,['city'],'broll')[0].id).toBe('a');});});
