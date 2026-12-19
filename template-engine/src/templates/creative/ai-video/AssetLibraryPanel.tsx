import React from 'react';
import {queryCreatorAssets, type AssetLibraryState, type CreatorAssetKind} from './asset-library';
export interface AssetLibraryPanelProps { state:AssetLibraryState; query?:string; kind?:CreatorAssetKind; selectedId?:string; onSelect?:(id:string)=>void; onFavorite?:(id:string)=>void; }
export const AssetLibraryPanel:React.FC<AssetLibraryPanelProps>=({state,query='',kind,selectedId,onSelect,onFavorite})=>{
  const assets=queryCreatorAssets(state,{text:query,kinds:kind?[kind]:undefined,sort:'recent'});
  return <section aria-label="Creator asset library" style={{display:'grid',gap:10,color:'#f6f7fb',fontFamily:'Inter,system-ui,sans-serif'}}>
    <header style={{display:'flex',justifyContent:'space-between',gap:10}}><strong>Assets</strong><small style={{opacity:.65}}>{assets.length} mục</small></header>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(130px,1fr))',gap:8}}>{assets.map((asset)=><article key={asset.id} onClick={()=>onSelect?.(asset.id)} style={{padding:9,borderRadius:13,border:`1px solid ${selectedId===asset.id?'rgba(255,255,255,.3)':'rgba(255,255,255,.1)'}`,background:'rgba(255,255,255,.04)',cursor:'pointer'}}>
      <div style={{aspectRatio:'16/10',borderRadius:9,background:'rgba(255,255,255,.06)',display:'grid',placeItems:'center',fontSize:11,overflow:'hidden'}}>{asset.kind==='image'||asset.kind==='broll'||asset.kind==='ui-capture'?<img alt="" src={asset.src} style={{width:'100%',height:'100%',objectFit:'cover'}}/>:<span>{asset.kind}</span>}</div>
      <div style={{display:'flex',justifyContent:'space-between',gap:6,marginTop:7}}><span style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{asset.name}</span><button type="button" onClick={(e)=>{e.stopPropagation();onFavorite?.(asset.id)}} aria-label="Favorite asset">{asset.favorite?'★':'☆'}</button></div>
      <small style={{opacity:.55}}>{asset.usageCount} lần dùng</small>
    </article>)}</div>
  </section>;
};
