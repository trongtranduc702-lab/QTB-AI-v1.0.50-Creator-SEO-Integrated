import React from 'react';
import {BeautyScene} from './templates/news/beauty-editorial-light';
import {Layout as BeautyLayout} from './templates/news/beauty-editorial-light/Layout';
import {LuxuryBeautyScene} from './templates/news/beauty-luxury-noir';
import {Layout as NoirLayout} from './templates/news/beauty-luxury-noir/Layout';
import {BlueHeadlineScene} from './templates/news/blue-headline';
import {Layout as BlueLayout} from './templates/news/blue-headline/Layout';
import {CrimsonTimelineScene} from './templates/news/crimson-timeline';
import {Layout as CrimsonLayout} from './templates/news/crimson-timeline/Layout';
import {EmberFrameScene} from './templates/news/ember-frame';
import {Layout as EmberLayout} from './templates/news/ember-frame/Layout';
import {MidnightLineScene} from './templates/news/midnight-line';
import {Layout as MidnightLayout} from './templates/news/midnight-line/Layout';

const sourceMedia = {
  'news/blue-headline':{Scene:BlueHeadlineScene,Layout:BlueLayout},
  'news/crimson-timeline':{Scene:CrimsonTimelineScene,Layout:CrimsonLayout},
  'news/ember-frame':{Scene:EmberFrameScene,Layout:EmberLayout},
  'news/midnight-line':{Scene:MidnightLineScene,Layout:MidnightLayout},
};

export const framelessIntro = (id:string) => Object.prototype.hasOwnProperty.call(sourceMedia,id);

const isLightBeauty = (id:string) => id==='news/beauty-editorial-light';

export function renderNewTramaiNewsScene({
  id, title, detail, imageSrc, mediaSrc, durationFrames,
}:{
  id:string; title:string; detail:string; imageSrc?:string; mediaSrc?:string; durationFrames:number;
}) {
  const credit='Ảnh do người dùng cung cấp';
  const news=sourceMedia[id as keyof typeof sourceMedia];
  if(news){
    const src=mediaSrc||imageSrc||'watermark.png';
    const asset={id:'user-media',kind:mediaSrc?'video' as const:'image' as const,src,storage:'local' as const,
      sourcePageUrl:'',sourceMediaUrl:'',credit:mediaSrc?'Video do người dùng cung cấp':credit,width:1200,height:800};
    return <news.Scene publisher={asset.credit} media={[{assetId:asset.id,fit:'contain',asset}]} durationFrames={durationFrames}/>;
  }
  const Scene=isLightBeauty(id)?BeautyScene:LuxuryBeautyScene;
  const src=mediaSrc||imageSrc||'watermark.png';
  return <Scene variant="productFocus" category="product-news" section="Làm đẹp" headline={title}
    body={detail===title?'':detail}
    media={{src,storage:'local',credit:mediaSrc?'Video do người dùng cung cấp':credit,fit:'contain',mediaType:mediaSrc?'VIDEO':'SẢN PHẨM'}}
    mediaHeight={620} durationFrames={Math.max(150,durationFrames)}/>;
}

export function renderNewTramaiNewsLayout({id,heading,scene}:{id:string;heading:string;scene:React.ReactNode}) {
  const news=sourceMedia[id as keyof typeof sourceMedia];
  if(news){
    return <news.Layout slug="template-preview" headline={heading} publicationDate=""
      showSubtitles={false} bgMusic={null}>{scene}</news.Layout>;
  }
  const Layout=isLightBeauty(id)?BeautyLayout:NoirLayout;
  return <Layout slug="template-preview" showSubtitles={false} bgMusic={null}>{scene}</Layout>;
}
