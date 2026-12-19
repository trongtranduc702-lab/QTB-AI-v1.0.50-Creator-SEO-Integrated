export type CreatorAssetKind = 'image' | 'video' | 'audio' | 'broll' | 'ui-capture';
export interface CreatorAsset {
  id: string;
  kind: CreatorAssetKind;
  name: string;
  src: string;
  tags: string[];
  durationSeconds?: number;
  width?: number;
  height?: number;
  createdAt: number;
  lastUsedAt?: number;
  usageCount: number;
  favorite?: boolean;
}
export interface AssetLibraryState { assets: CreatorAsset[]; }
export interface AssetQuery { text?: string; kinds?: CreatorAssetKind[]; tags?: string[]; favoritesOnly?: boolean; sort?: 'recent'|'used'|'name'; }
const normalize=(s:string)=>s.trim().toLocaleLowerCase();
export const addCreatorAsset=(state:AssetLibraryState,asset:Omit<CreatorAsset,'usageCount'> & {usageCount?:number}):AssetLibraryState=>{
  const next={...asset,usageCount:asset.usageCount??0,tags:[...new Set(asset.tags.map(normalize).filter(Boolean))]};
  return {assets:[next,...state.assets.filter((x)=>x.id!==asset.id)]};
};
export const removeCreatorAsset=(state:AssetLibraryState,id:string):AssetLibraryState=>({assets:state.assets.filter((x)=>x.id!==id)});
export const markAssetUsed=(state:AssetLibraryState,id:string,at=Date.now()):AssetLibraryState=>({assets:state.assets.map((x)=>x.id===id?{...x,lastUsedAt:at,usageCount:x.usageCount+1}:x)});
export const toggleAssetFavorite=(state:AssetLibraryState,id:string):AssetLibraryState=>({assets:state.assets.map((x)=>x.id===id?{...x,favorite:!x.favorite}:x)});
export const queryCreatorAssets=(state:AssetLibraryState,query:AssetQuery={}):CreatorAsset[]=>{
  const q=normalize(query.text??''); const tags=(query.tags??[]).map(normalize);
  const result=state.assets.filter((asset)=>{
    if(query.kinds?.length&&!query.kinds.includes(asset.kind))return false;
    if(query.favoritesOnly&&!asset.favorite)return false;
    if(tags.length&&!tags.every((tag)=>asset.tags.includes(tag)))return false;
    if(q&&!normalize(`${asset.name} ${asset.tags.join(' ')} ${asset.kind}`).includes(q))return false;
    return true;
  });
  const sort=query.sort??'recent';
  return [...result].sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):sort==='used'?(b.usageCount-a.usageCount):((b.lastUsedAt??b.createdAt)-(a.lastUsedAt??a.createdAt)));
};
export const suggestReusableAssets=(state:AssetLibraryState,keywords:string[],kind?:CreatorAssetKind,limit=6)=>{
  const tokens=keywords.map(normalize).filter(Boolean);
  return state.assets.map((asset)=>({asset,score:tokens.reduce((n,t)=>n+(normalize(`${asset.name} ${asset.tags.join(' ')}`).includes(t)?2:0),0)+Math.min(2,asset.usageCount/3)+(asset.favorite?1:0)}))
    .filter(({asset,score})=>(!kind||asset.kind===kind)&&score>0).sort((a,b)=>b.score-a.score).slice(0,limit).map(({asset})=>asset);
};
