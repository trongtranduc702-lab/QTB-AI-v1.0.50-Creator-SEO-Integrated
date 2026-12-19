import {renderNewTramaiNewsScene,renderNewTramaiNewsLayout} from './TramaiNewsAdditions';
import React from 'react';
import {Video} from '@remotion/media';
import {
  AbsoluteFill,
  Easing,
  Img,
  OffthreadVideo,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {TEMPLATE_REGISTRY} from './templates/registry';
import {ArticleVideoDemoLayout} from './templates/creative/article-video-demo';
import {FreeStyleLayout} from './templates/creative/free-style';
import {FreeStyleSfxLayout} from './templates/creative/free-style-sfx';
import {PixelStyleLayout} from './templates/creative/pixel-style';
import {PixelStyleSfxLayout} from './templates/creative/pixel-style-sfx';
import {Layout as AutoMarketLightLayout} from './templates/news/auto-market-light/Layout';
import {Layout as AutoShowroomDarkLayout} from './templates/news/auto-showroom-dark/Layout';
import {Layout as BusinessLedgerLightLayout} from './templates/news/business-ledger-light/Layout';
import {Layout as BusinessTerminalDarkLayout} from './templates/news/business-terminal-dark/Layout';
import {Layout as CurrentAffairsDarkLayout} from './templates/news/current-affairs-dark/Layout';
import {Layout as CurrentAffairsLightLayout} from './templates/news/current-affairs-light/Layout';
import {Layout as EducationBriefingLightLayout} from './templates/news/education-briefing-light/Layout';
import {Layout as EducationCampusLightLayout} from './templates/news/education-campus-light/Layout';
import {Layout as EntertainmentMagazineLightLayout} from './templates/news/entertainment-magazine-light/Layout';
import {Layout as EntertainmentPremiereDarkLayout} from './templates/news/entertainment-premiere-dark/Layout';
import {Layout as HealthBriefingLightLayout} from './templates/news/health-briefing-light/Layout';
import {Layout as HealthPublicAlertLayout} from './templates/news/health-public-alert/Layout';
import {Layout as MediaShowcaseLayout} from './templates/news/media-showcase/Layout';
import {Layout as ModernNewsCanvasLayout} from './templates/news/modern-news-canvas/Layout';
import {Layout as RealEstateCivicDarkLayout} from './templates/news/real-estate-civic-dark/Layout';
import {Layout as RealEstateCivicLightLayout} from './templates/news/real-estate-civic-light/Layout';
import {Layout as RealEstatePlexLightLayout} from './templates/news/real-estate-plex-light/Layout';
import {Layout as SportsArenaDarkLayout} from './templates/news/sports-arena-dark/Layout';
import {Layout as SportsBriefingLightLayout} from './templates/news/sports-briefing-light/Layout';
import {Layout as TechDarkLayout} from './templates/news/tech-dark/Layout';
import {Layout as TechLightLayout} from './templates/news/tech-light/Layout';
import {Layout as TravelGuideLightLayout} from './templates/news/travel-guide-light/Layout';
import {Layout as TravelPostcardLightLayout} from './templates/news/travel-postcard-light/Layout';
import {AutoMarketScene} from './templates/news/auto-market-light';
import {AutoScene} from './templates/news/auto-showroom-dark';
import {LedgerScene} from './templates/news/business-ledger-light';
import {BusinessScene} from './templates/news/business-terminal-dark';
import {
  SceneBody as CurrentAffairsDarkBodyScene,
  SceneEnding as CurrentAffairsDarkEndingScene,
  SceneHook as CurrentAffairsDarkScene,
} from './templates/news/current-affairs-dark';
import {
  SceneBody as CurrentAffairsLightBodyScene,
  SceneEnding as CurrentAffairsLightEndingScene,
  SceneHook as CurrentAffairsLightScene,
} from './templates/news/current-affairs-light';
import {EducationScene} from './templates/news/education-briefing-light';
import {CampusScene} from './templates/news/education-campus-light';
import {EntertainmentScene as EntertainmentMagazineScene} from './templates/news/entertainment-magazine-light';
import {EntertainmentScene as EntertainmentPremiereScene} from './templates/news/entertainment-premiere-dark';
import {HealthScene} from './templates/news/health-briefing-light';
import {AlertScene} from './templates/news/health-public-alert';
import {MediaShowcaseScene} from './templates/news/media-showcase';
import {ModernNewsCanvasScene} from './templates/news/modern-news-canvas';
import {CivicScene as RealEstateCivicDarkScene} from './templates/news/real-estate-civic-dark';
import {CivicScene as RealEstateCivicLightScene} from './templates/news/real-estate-civic-light';
import {PlexScene} from './templates/news/real-estate-plex-light';
import {SportsScene} from './templates/news/sports-arena-dark';
import {SportsBriefingScene} from './templates/news/sports-briefing-light';
import {SceneBody as TechDarkBodyScene, SceneEnding as TechDarkEndingScene, SceneHook as TechDarkScene} from './templates/news/tech-dark';
import {SceneBody as TechLightBodyScene, SceneEnding as TechLightEndingScene, SceneHook as TechLightScene} from './templates/news/tech-light';
import {GuideScene} from './templates/news/travel-guide-light';
import {TravelScene} from './templates/news/travel-postcard-light';
import type {SceneRole} from './director/types';
import {getTemplateLock, lockText} from './templates/templateLock';

export type TemplatePreviewProps = {
  templateId: string;
};

const PREVIEW_SLUG = 'template-preview';

const DARK_TEMPLATE_IDS = new Set([
  'creative/free-style',
  'creative/free-style-sfx',
  'creative/pixel-style',
  'creative/pixel-style-sfx',
  'creative/demo-scroll',
  'creative/demo-scroll-sfx',
  'creative/article-video-demo',
  'creative/source-led-dark',
  'creative/source-led-dark-sfx',
  'news/current-affairs-dark',
  'news/tech-dark',
  'news/real-estate-civic-dark',
  'news/entertainment-premiere-dark',
  'news/sports-arena-dark',
  'news/business-terminal-dark',
  'news/auto-showroom-dark',
]);

const ACCENTS: Record<string, string> = {
  creative: '#55E6FF',
  current: '#E84B3C',
  tech: '#38D6FF',
  'real-estate': '#F0B34E',
  entertainment: '#E85D8D',
  sports: '#FF5B49',
  health: '#0E8F83',
  business: '#3FDB83',
  travel: '#008C95',
  auto: '#35C6FF',
  education: '#2F7D5A',
  modern: '#F36C35',
};

const getAccent = (templateId: string) => {
  const matchedKey = Object.keys(ACCENTS).find((key) => templateId.includes(key));
  return matchedKey ? ACCENTS[matchedKey] : '#55E6FF';
};

const PREVIEW_IMAGES = {
  business: 'assets/human-insight/images/business-presentation-01.png',
  city: 'assets/human-insight/images/city-stroll-01.png',
  classroom: 'assets/human-insight/images/classroom-math-01.png',
  creative: 'assets/human-insight/images/art-studio-02.png',
  health: 'assets/human-insight/images/science-lab-03.png',
  home: 'assets/human-insight/images/home-investment-04.png',
  sports: 'assets/human-insight/images/mountain-hiking-01.png',
  travel: 'assets/human-insight/images/travel-journey-03.png',
} as const;

const media = (src: string, credit = 'QTB.AI demo') => ({
  src,
  storage: 'local' as const,
  credit,
  mediaType: /\.(mp4|mov|webm)(\?|$)/i.test(src) ? ('VIDEO' as const) : ('ẢNH' as const),
});

const image = (src: string, credit = 'QTB.AI demo') => ({
  src,
  storage: 'local' as const,
  credit,
});

const CreativeMedia: React.FC<{
  mediaSrc?: string;
  imageSrc?: string;
  fallback: string;
  style: React.CSSProperties;
}> = ({mediaSrc, imageSrc, fallback, style}) => mediaSrc ? (
  /^video60-jobs\/[a-f0-9]{20}\//.test(mediaSrc) ? <OffthreadVideo src={staticFile(mediaSrc)} muted style={style} /> : <Video src={staticFile(mediaSrc)} muted loop style={style} />
) : (
  <Img src={staticFile(imageSrc || fallback)} style={style} />
);

const CreativeShowcase: React.FC<{templateId: string; headline?: string; body?: string; mediaSrc?: string; imageSrc?: string; sceneRole?: SceneRole}> = ({templateId, headline, body, mediaSrc, imageSrc, sceneRole = 'body'}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const enter = interpolate(frame, [0, 0.7 * fps], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const shift = interpolate(frame, [0, 5 * fps], [0, -180], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const isPixel = templateId.includes('pixel-style');
  const isScroll = templateId.includes('demo-scroll');
  const isArticle = templateId.includes('article-video-demo');
  const isSourceLed = templateId.includes('source-led');
  const isLight = templateId.includes('light');
  const hasSfx = templateId.endsWith('-sfx');
  const storyboardPhoto = imageSrc?.startsWith('creator-storyboard/') ? imageSrc : undefined;
  const photo = storyboardPhoto ? (
    <Img src={staticFile(storyboardPhoto)} style={{
      display:'block', width:'100%', height:640, objectFit:'contain',
      backgroundColor:'#0a101b', border:'3px solid '+(isPixel?'#45D9FF':'#ffffff40'),
      borderRadius:isPixel?0:22, marginBottom:42, transform:'scale('+ (1 + .025*enter) +')',
    }} />
  ) : null;
  const sceneLabel = sceneRole === 'hook' ? 'HOOK' : sceneRole === 'ending' ? 'KẾT · CTA' : 'STORY';

  if (isSourceLed) {
    return (
      <AbsoluteFill style={{overflow: 'hidden'}}>
        <CreativeMedia
          mediaSrc={mediaSrc}
          imageSrc={imageSrc}
          fallback={PREVIEW_IMAGES.business}
          style={{width: '100%', height: '100%', objectFit: 'cover', opacity: storyboardPhoto ? 1 : isLight ? 0.3 : 0.48, ...(storyboardPhoto ? {position:'absolute',top:280,height:740,objectFit:'contain'} : {})}}
        />
        <AbsoluteFill style={{background: isLight ? 'linear-gradient(180deg,rgba(255,255,255,.18),#F5F1E8 72%)' : 'linear-gradient(180deg,rgba(7,17,31,.08),#07111F 72%)', ...(storyboardPhoto ? {top:1020} : {})}} />
        {hasSfx ? (
          <div style={{position: 'absolute', right: 58, top: 270, display: 'flex', alignItems: 'center', gap: 14, padding: '13px 18px', borderRadius: 999, background: '#FF4D8D', color: '#fff', fontSize: 20, fontWeight: 950, letterSpacing: 1.4, boxShadow: '0 14px 40px rgba(255,77,141,.34)'}}>
            <span style={{letterSpacing: 3}}>▂▅▃▇▂</span> SFX EDITION
          </div>
        ) : null}
        <div style={{position: 'absolute', left: 64, right: 64, ...(storyboardPhoto ? {top:1055} : {bottom:500}), opacity: enter, transform: `translateY(${(1 - enter) * 54}px)`}}>
          <div style={{display: 'inline-flex', padding: '12px 18px', background: '#EF6A45', color: '#fff', fontSize: 22, fontWeight: 900, marginBottom: 26}}>{storyboardPhoto ? 'CÂU CHUYỆN' : 'NGUỒN ĐÃ XÁC MINH'}</div>
          <div style={{fontSize: 74, lineHeight: 1.02, fontWeight: 950, color: isLight ? '#172033' : '#F8FAFC'}}>{headline || 'DỮ LIỆU DẪN DẮT CÂU CHUYỆN'}</div>
          <div style={{marginTop: 28, fontSize: 28, lineHeight: 1.45, color: isLight ? '#4A5568' : '#BED1E6'}}>{body || 'Ảnh nguồn, trích dẫn và dữ kiện được giữ xuyên suốt từng cảnh.'}</div>
        </div>
      </AbsoluteFill>
    );
  }

  if (isScroll || isArticle) {
    return (
      <AbsoluteFill style={{padding: '250px 64px 430px', overflow: 'hidden'}}>
        {hasSfx ? (
          <div style={{position: 'absolute', right: 64, top: 190, zIndex: 5, padding: '12px 18px', borderRadius: 999, background: '#FF4D8D', color: '#fff', fontSize: 19, fontWeight: 950, letterSpacing: 1.2}}>♪ SCROLL SFX</div>
        ) : null}
        <div style={{borderRadius: 30, overflow: 'hidden', border: '2px solid rgba(255,255,255,.18)', boxShadow: '0 34px 100px rgba(0,0,0,.45)', opacity: storyboardPhoto ? 1 : enter, transform: `translateY(${(1 - enter) * 70}px)`}}>
          <div style={{height: 66, background: '#171D2B', display: 'flex', alignItems: 'center', gap: 12, padding: '0 24px'}}>
            {['#FF6B6B', '#FFD166', '#06D6A0'].map((color) => <span key={color} style={{width: 17, height: 17, borderRadius: 99, background: color}} />)}
            <div style={{marginLeft: 18, flex: 1, height: 30, borderRadius: 9, background: '#252D40'}} />
          </div>
          <div style={{height: 760, background: '#F7F3EA', overflow: 'hidden', position: 'relative'}}>
            <div style={{position: 'absolute', inset: 0, padding: 48, transform: isScroll ? `translateY(${shift}px)` : undefined}}>
              <div style={{fontSize: 18, fontWeight: 900, color: '#E9583E', letterSpacing: 3}}>QTB JOURNAL</div>
              <div style={{fontSize: 54, lineHeight: 1.05, fontWeight: 950, color: '#172033', marginTop: 20}}>{headline || (isArticle ? 'BÀI VIẾT BIẾN THÀNH VIDEO' : 'CUỘN WEB THÀNH CÂU CHUYỆN')}</div>
              <CreativeMedia mediaSrc={mediaSrc} imageSrc={imageSrc} fallback={PREVIEW_IMAGES.creative} style={{width: '100%', height: storyboardPhoto ? 420 : 330, objectFit: storyboardPhoto ? 'contain' : 'cover', marginTop: 36, borderRadius: 18}} />
              <div style={{height: 18, width: '92%', background: '#D8D2C7', marginTop: 34}} />
              <div style={{height: 18, width: '76%', background: '#D8D2C7', marginTop: 16}} />
              <div style={{height: 18, width: '86%', background: '#D8D2C7', marginTop: 16}} />
              <div style={{height: 180, background: '#172033', marginTop: 38, borderRadius: 18, display: 'grid', placeItems: 'center', color: '#fff', fontSize: 52}}>▶</div>
            </div>
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  if (isPixel) {
    return (
      <AbsoluteFill style={{padding: storyboardPhoto ? '300px 64px 240px' : '300px 64px 470px', color: '#EAFBFF'}}>
        <CreativeMedia mediaSrc={mediaSrc} imageSrc={imageSrc} fallback={PREVIEW_IMAGES.creative} style={{position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.13, filter: 'grayscale(1) contrast(1.2)'}} />
        <AbsoluteFill style={{background: 'linear-gradient(180deg,rgba(3,9,18,.3),rgba(3,9,18,.88))'}} />
        {photo}
        <div style={{opacity: enter, transform: `scale(${0.9 + enter * 0.1})`}}>
          <div style={{fontFamily: 'monospace', fontSize: 24, color: '#FFD166', marginBottom: 24}}>[ QTB_PIXEL_SYSTEM ]</div>
          <div style={{fontFamily: 'monospace', fontSize: 78, lineHeight: 0.94, fontWeight: 950}}>{headline || <>TIN TỨC<br/><span style={{color: '#45D9FF'}}>DẠNG PIXEL</span></>}</div>
          {!storyboardPhoto && <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18, marginTop: 44}}>
            {['01 / DATA', '02 / MOTION', '03 / TYPE', hasSfx ? '04 / SFX' : '04 / VIDEO'].map((label, index) => (
              <div key={label} style={{height: 118, border: `4px solid ${index === 3 ? '#FFD166' : '#45D9FF'}`, padding: 18, fontFamily: 'monospace', fontSize: 22, fontWeight: 900, boxShadow: '8px 8px 0 #142C3A'}}>{label}</div>
            ))}
          </div>}
        </div>
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{padding: storyboardPhoto ? '300px 64px 220px' : '300px 64px 450px', overflow: 'hidden'}}>
      <CreativeMedia mediaSrc={mediaSrc} imageSrc={imageSrc} fallback={PREVIEW_IMAGES.creative} style={{position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.15, filter: 'saturate(.7) contrast(1.15)'}} />
      <AbsoluteFill style={{background: 'linear-gradient(180deg,rgba(3,8,20,.34),rgba(3,8,20,.9))'}} />
      <div style={{position: 'absolute', width: 460, height: 460, borderRadius: 999, right: -160, top: 280, background: '#6438FF', transform: `scale(${0.7 + enter * 0.3})`}} />
      <div style={{position: 'absolute', width: 260, height: 260, borderRadius: 999, left: -70, bottom: 520, background: '#1BE7C4', transform: `translateY(${(1 - enter) * 70}px)`}} />
      {photo}
      <div style={{position: 'relative', opacity: enter, transform: `translateY(${(1 - enter) * 80}px)`}}>
        <div style={{fontSize: 24, fontWeight: 900, letterSpacing: 5, color: '#55E6FF'}}>FREE STYLE / {sceneLabel}</div>
        <div style={{fontSize: 82, lineHeight: 0.96, fontWeight: 950, color: '#fff', marginTop: 34}}>{headline || <>MỖI Ý TƯỞNG<br/><span style={{color: '#1BE7C4'}}>MỘT CHUYỂN ĐỘNG</span></>}</div>
        <div style={{width: 620, height: 8, background: '#fff', marginTop: 54}} />
        <div style={{fontSize: 31, color: '#CBD5E1', lineHeight: 1.4, marginTop: 34}}>{body || 'Không giới hạn bố cục. Màu sắc, chữ và nhịp chuyển cảnh bám theo nội dung.'}</div>
        {hasSfx ? <div style={{marginTop: 44, display: 'inline-flex', padding: '14px 22px', background: '#FF4D8D', color: '#fff', fontSize: 22, fontWeight: 900}}>♪ TRANSITION SFX</div> : null}
      </div>
    </AbsoluteFill>
  );
};

export type ActualTemplateSceneProps = {
  templateId: string;
  headline?: string;
  body?: string;
  mediaSrc?: string;
  imageSrc?: string;
  durationFrames?: number;
  sceneRole?: SceneRole;
  publisher?: string;
};

export const ActualTemplateScene: React.FC<ActualTemplateSceneProps> = ({templateId, headline, body, mediaSrc, imageSrc, durationFrames = 150, sceneRole = 'body', publisher}) => {
  const templateLock = getTemplateLock(templateId);
  const title = lockText(headline || 'CÂU CHUYỆN NỔI BẬT HÔM NAY', templateLock.headlineMax[sceneRole]);
  const detail = lockText(body || 'Nội dung được trình bày theo đúng ngôn ngữ hình ảnh của template đã chọn.', templateLock.bodyMax[sceneRole]);
  const roleVariant = templateLock.roleVariants[sceneRole];
  const storyboardPhoto = imageSrc?.startsWith('creator-storyboard/');
  const dynamicMedia = media(mediaSrc || imageSrc || PREVIEW_IMAGES.business, 'Nội dung người dùng');
  const dynamicImage = image(imageSrc || PREVIEW_IMAGES.business, 'Nội dung người dùng');
  switch (templateId) {
    case 'news/current-affairs-light':
      if (sceneRole === 'body') {
        return <CurrentAffairsLightBodyScene badge={{type: 'update', date: '29/08/2026'}} headline={title} body={detail} tags={['CẬP NHẬT', 'ĐÁNG CHÚ Ý']} image={dynamicImage} imageHeight={520} />;
      }
      if (sceneRole === 'ending') {
        return <CurrentAffairsLightEndingScene badge={{type: 'analysis', date: '29/08/2026'}} headline={title} body={detail} cta="Theo dõi QTB.AI để xem thêm" />;
      }
      return <CurrentAffairsLightScene badge={{type: 'breaking', date: '29/08/2026'}} headline={title} lead={detail} tags={['THỜI SỰ', 'NỔI BẬT']} />;
    case 'news/current-affairs-dark':
      if (sceneRole === 'body') {
        return <CurrentAffairsDarkBodyScene badge={{type: 'update', date: '29/08/2026'}} headline={title} body={detail} tags={['PHÂN TÍCH', 'CẬP NHẬT']} image={dynamicImage} imageKenBurns={{direction: 'zoom-in', startScale: 1, endScale: 1.06}} imageHeight={520} />;
      }
      if (sceneRole === 'ending') {
        return <CurrentAffairsDarkEndingScene badge={{type: 'ending', date: '29/08/2026'}} headline={title} body={detail} cta="Theo dõi QTB.AI để xem thêm" />;
      }
      return <CurrentAffairsDarkScene badge={{type: 'analysis', date: '29/08/2026'}} headline={title} lead={detail} tags={['PHÂN TÍCH', 'NỔI BẬT']} />;
    case 'news/tech-dark':
      if (sceneRole === 'body') {
        return <TechDarkBodyScene badge={{type: 'update', date: '29/08/2026'}} headline={title} body={detail} tags={['AI', 'CÔNG NGHỆ']} image={dynamicImage} imageKenBurns={{direction: 'zoom-in', startScale: 1, endScale: 1.07}} imageHeight={520} />;
      }
      if (sceneRole === 'ending') {
        return <TechDarkEndingScene badge={{type: 'ending', date: '29/08/2026'}} headline={title} body={detail} cta="Theo dõi QTB.AI để xem thêm" />;
      }
      return <TechDarkScene badge={{type: 'update', date: '29/08/2026'}} headline={title} lead={detail} tags={['AI', 'CÔNG NGHỆ']} />;
    case 'news/tech-light':
      if (sceneRole === 'body') {
        return <TechLightBodyScene badge={{type: 'update', date: '29/08/2026'}} headline={title} body={detail} tags={['CÔNG NGHỆ', 'ĐỔI MỚI']} image={dynamicImage} imageKenBurns={{direction: 'zoom-in', startScale: 1, endScale: 1.06}} imageHeight={520} />;
      }
      if (sceneRole === 'ending') {
        return <TechLightEndingScene badge={{type: 'ending', date: '29/08/2026'}} headline={title} body={detail} cta="Theo dõi QTB.AI để xem thêm" />;
      }
      return <TechLightScene badge={{type: 'exclusive', date: '29/08/2026'}} headline={title} lead={detail} tags={['CÔNG NGHỆ', 'ĐỔI MỚI']} />;
    case 'news/real-estate-civic-light':
      return <RealEstateCivicLightScene variant={roleVariant as React.ComponentProps<typeof RealEstateCivicLightScene>['variant']} meta="BẤT ĐỘNG SẢN · 29.08" headline={title} kicker="TOÀN CẢNH THỊ TRƯỜNG" body={detail} highlightWords={[]} image={dynamicImage} imageHeight={560} cta="Xem bản tin tiếp theo" durationFrames={durationFrames} />;
    case 'news/real-estate-civic-dark':
      return <RealEstateCivicDarkScene variant={roleVariant as React.ComponentProps<typeof RealEstateCivicDarkScene>['variant']} meta="QUY HOẠCH · 29.08" headline={title} kicker="BẢN ĐỒ PHÁT TRIỂN" body={detail} highlightWords={[]} image={dynamicImage} imageHeight={560} cta="Xem bản tin tiếp theo" durationFrames={durationFrames} />;
    case 'news/entertainment-magazine-light':
      return <EntertainmentMagazineScene variant={roleVariant as React.ComponentProps<typeof EntertainmentMagazineScene>['variant']} section="VĂN HÓA · GIẢI TRÍ" headline={title} kicker="THE WEEKLY EDIT" body={detail} accentWords={[]} media={dynamicMedia} mediaHeight={540} cta="Theo dõi tin giải trí mới" durationFrames={durationFrames} />;
    case 'news/entertainment-premiere-dark':
      return <EntertainmentPremiereScene variant={roleVariant as React.ComponentProps<typeof EntertainmentPremiereScene>['variant']} section="PREMIERE NIGHT" headline={title} kicker="CULTURE / CINEMA" body={detail} accentWords={[]} media={dynamicMedia} mediaHeight={540} cta="Theo dõi tin giải trí mới" durationFrames={durationFrames} />;
    case 'news/sports-arena-dark':
      return <SportsScene variant={roleVariant as React.ComponentProps<typeof SportsScene>['variant']} sport="football" section="MATCH DAY" headline={title} kicker="90 PHÚT RỰC LỬA" body={detail} accentWords={[]} media={dynamicMedia} mediaHeight={520} tags={['LIVE', 'ARENA']} cta="Theo dõi trận đấu tiếp theo" durationFrames={durationFrames} />;
    case 'news/sports-briefing-light':
      return <SportsBriefingScene variant={roleVariant as React.ComponentProps<typeof SportsBriefingScene>['variant']} sport="football" section="THỂ THAO 24H" headline={title} kicker="BRIEFING" body={detail} accentWords={[]} media={dynamicMedia} mediaHeight={520} tags={['BÓNG ĐÁ', 'NỔI BẬT']} cta="Theo dõi bản tin thể thao" durationFrames={durationFrames} />;
    case 'news/health-briefing-light':
      return <HealthScene variant={roleVariant as React.ComponentProps<typeof HealthScene>['variant']} meta="SỨC KHỎE · 29.08" headline={title} body={detail} accentWords={[]} media={dynamicMedia} mediaHeight={540} cta="Theo dõi khuyến cáo mới" durationFrames={durationFrames} />;
    case 'news/health-public-alert':
      return <AlertScene variant={roleVariant as React.ComponentProps<typeof AlertScene>['variant']} level="warning" meta="CẢNH BÁO CỘNG ĐỒNG" headline={title} body={detail} accentWords={[]} media={dynamicMedia} mediaHeight={520} cta="Theo dõi cập nhật an toàn" durationFrames={durationFrames} />;
    case 'news/business-terminal-dark':
      return <BusinessScene variant={roleVariant as React.ComponentProps<typeof BusinessScene>['variant']} topic="stocks" tone="up" section="MARKET OPEN" eyebrow="BUSINESS TERMINAL" headline={title} body={detail} accentWords={[]} media={dynamicMedia} mediaHeight={500} cta="Theo dõi phiên tiếp theo" durationFrames={durationFrames} />;
    case 'news/business-ledger-light':
      return <LedgerScene variant={roleVariant as React.ComponentProps<typeof LedgerScene>['variant']} topic="macro" tone="gain" section="THE DAILY LEDGER" dateline="29 AUG 2026" headline={title} body={detail} accentWords={[]} media={dynamicMedia} mediaHeight={500} cta="Đón đọc bản tin kế tiếp" durationFrames={durationFrames} />;
    case 'news/travel-postcard-light':
      return <TravelScene variant={roleVariant as React.ComponentProps<typeof TravelScene>['variant']} meta="TRAVEL POSTCARD" destination="VIỆT NAM" stamp="WEEKEND" headline={title} body={detail} accentWords={[]} image={dynamicImage} imageHeight={560} tags={['HÀNH TRÌNH', 'KHÁM PHÁ']} cta="Lưu lại cho hành trình sau" durationFrames={durationFrames} />;
    case 'news/travel-guide-light':
      return <GuideScene variant={storyboardPhoto ? 'season' : roleVariant as React.ComponentProps<typeof GuideScene>['variant']} meta="CẨM NANG DU LỊCH" destination="VIỆT NAM" headline={title} body={detail} accentWords={[]} image={dynamicImage} imageHeight={560} tags={['BUDGET', 'ITINERARY']} items={[{label: '01', text: detail || title, tone: 'good'}]} cta="Lưu cẩm nang này" durationFrames={durationFrames} />;
    case 'news/auto-showroom-dark':
      return <AutoScene variant={roleVariant as React.ComponentProps<typeof AutoScene>['variant']} topic="ev" tone="electric" badge="AUTO SHOWROOM" eyebrow="NEW GENERATION" headline={title} body={detail} accentWords={[]} media={dynamicMedia} mediaHeight={500} features={[{label: 'ĐIỂM NỔI BẬT', detail, tone: 'electric'}]} checklist={[detail || title]} cta="Theo dõi bản tin xe" durationFrames={durationFrames} />;
    case 'news/auto-market-light':
      return <AutoMarketScene variant={roleVariant as React.ComponentProps<typeof AutoMarketScene>['variant']} topic="ev-trend" tone="shift" section="AUTO MARKET" dateline="29.08.2026" headline={title} body={detail} accentWords={[]} media={dynamicMedia} mediaHeight={500} reasons={[{label: 'XU HƯỚNG', detail, tone: 'shift'}]} checklist={[detail || title]} cta="Theo dõi thị trường xe" durationFrames={durationFrames} />;
    case 'news/education-briefing-light':
      return <EducationScene variant={roleVariant as React.ComponentProps<typeof EducationScene>['variant']} topic="admissions" tone="positive" meta="GIÁO DỤC · 29.08" eyebrow="EDUCATION" headline={title} body={detail} accentWords={[]} media={dynamicMedia} mediaHeight={520} tags={['KIẾN THỨC', 'HƯỚNG DẪN']} cta="Theo dõi thông tin giáo dục" durationFrames={durationFrames} />;
    case 'news/education-campus-light':
      return <CampusScene variant={roleVariant as React.ComponentProps<typeof CampusScene>['variant']} topic="school-life" tone="positive" section="CAMPUS BULLETIN" meta="29 AUG 2026" eyebrow="LEARNING" headline={title} body={detail} accentWords={[]} media={dynamicMedia} mediaHeight={520} tags={['CAMPUS', 'STUDENT LIFE']} cta="Theo dõi Campus Bulletin" durationFrames={durationFrames} />;
    case 'news/beauty-editorial-light':
    case 'news/beauty-luxury-noir':
    case 'news/blue-headline':
    case 'news/crimson-timeline':
    case 'news/ember-frame':
    case 'news/midnight-line':
      return renderNewTramaiNewsScene({id:templateId,title,detail:body===headline?'':detail,imageSrc,mediaSrc,durationFrames});
    case 'news/modern-news-canvas': {
      const asset = {id: 'user-media', kind: (mediaSrc ? 'video' : 'image') as 'video' | 'image', src: mediaSrc || imageSrc || PREVIEW_IMAGES.business, storage: 'local' as const, sourcePageUrl: 'https://qtb.ai', sourceMediaUrl: 'https://qtb.ai', credit: 'Nội dung người dùng', width: 1200, height: 800};
      return <ModernNewsCanvasScene publisher="QTB.AI" publicationDate="29.08.2026" headline={title} media={[{assetId: asset.id, fit: storyboardPhoto ? 'contain' : 'cover', asset}]} durationFrames={durationFrames} storyboardImage={storyboardPhoto} />;
    }
    case 'news/media-showcase': {
      const asset = {id: 'user-media', kind: (mediaSrc ? 'video' : 'image') as 'video' | 'image', src: mediaSrc || imageSrc || PREVIEW_IMAGES.business, storage: 'local' as const, sourcePageUrl: 'https://qtb.ai', sourceMediaUrl: 'https://qtb.ai', credit: 'Nội dung người dùng', width: 1200, height: 800};
      return <MediaShowcaseScene publisher={publisher || 'QTB.AI NEWS'} media={[{assetId: asset.id, fit: storyboardPhoto ? 'contain' : 'cover', asset}]} durationFrames={durationFrames} storyboardImage={storyboardPhoto} />;
    }
    case 'news/real-estate-plex-light':
      return <PlexScene variant={roleVariant as React.ComponentProps<typeof PlexScene>['variant']} meta="REAL ESTATE · 29.08" headline={title} accentWords={[]} body={detail} image={dynamicImage} imageHeight={620} cta="Theo dõi thị trường" durationFrames={durationFrames} />;
    default:
      return <CreativeShowcase templateId={templateId} headline={title} body={detail} mediaSrc={mediaSrc} imageSrc={imageSrc} sceneRole={sceneRole} />;
  }
};

const DemoScene: React.FC<{
  templateId: string;
  name: string;
  category: string;
}> = ({templateId, name, category}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const dark = DARK_TEMPLATE_IDS.has(templateId);
  const accent = getAccent(templateId);
  const enter = interpolate(frame, [0, 0.8 * fps], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const glow = interpolate(frame, [0, 2.5 * fps, 5 * fps], [0.35, 0.7, 0.35], {
    easing: Easing.inOut(Easing.sin),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const progress = interpolate(frame, [0.5 * fps, 4.5 * fps], [0.08, 1], {
    easing: Easing.bezier(0.45, 0, 0.55, 1),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const text = dark ? '#F8FAFC' : '#132033';
  const muted = dark ? 'rgba(226,232,240,0.68)' : 'rgba(19,32,51,0.62)';
  const card = dark ? 'rgba(5,8,22,0.78)' : 'rgba(255,255,255,0.82)';
  const border = dark ? 'rgba(255,255,255,0.15)' : 'rgba(19,32,51,0.13)';

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'center',
        padding: '260px 66px 430px',
        color: text,
        fontFamily: 'Arial, sans-serif',
      }}
    >
      <div
        style={{
          opacity: enter,
          transform: `translateY(${interpolate(enter, [0, 1], [70, 0])}px)`,
          border: `2px solid ${border}`,
          borderRadius: 34,
          padding: '54px 48px 46px',
          background: card,
          boxShadow: `0 30px 90px rgba(0,0,0,${dark ? 0.32 : 0.12}), 0 0 ${80 * glow}px ${accent}22`,
          backdropFilter: 'blur(16px)',
        }}
      >
        <div style={{display: 'flex', alignItems: 'center', gap: 16, marginBottom: 34}}>
          <div
            style={{
              width: 18,
              height: 18,
              borderRadius: 99,
              background: accent,
              boxShadow: `0 0 30px ${accent}`,
            }}
          />
          <div style={{fontSize: 24, fontWeight: 800, letterSpacing: 3.2, color: accent}}>
            {category.toUpperCase()} TEMPLATE
          </div>
        </div>

        <div
          style={{
            fontSize: 72,
            lineHeight: 1.02,
            letterSpacing: -2.6,
            fontWeight: 900,
            marginBottom: 28,
          }}
        >
          {name}
        </div>

        <div style={{fontSize: 28, lineHeight: 1.45, color: muted, marginBottom: 42}}>
          Đây là khung video gốc. Người dùng có thể đổi nội dung, hình ảnh và màu nhấn nhưng vẫn giữ phong cách của template.
        </div>

        <div style={{display: 'flex', flexWrap: 'wrap', gap: 14, marginBottom: 46}}>
          {['9:16', '5 GIÂY DEMO', 'KHÔNG TIẾNG'].map((label) => (
            <div
              key={label}
              style={{
                border: `1px solid ${border}`,
                borderRadius: 999,
                padding: '12px 18px',
                fontSize: 20,
                fontWeight: 800,
                color: muted,
              }}
            >
              {label}
            </div>
          ))}
        </div>

        <div style={{height: 10, borderRadius: 999, background: border, overflow: 'hidden'}}>
          <div
            style={{
              height: '100%',
              width: `${progress * 100}%`,
              borderRadius: 999,
              background: `linear-gradient(90deg, ${accent}, ${accent}88)`,
            }}
          />
        </div>

        <div style={{fontSize: 19, marginTop: 22, color: muted, letterSpacing: 0.4}}>
          {templateId}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const renderInLayout = (templateId: string, scene: React.ReactNode, headline?: string, imageStoryboard = false) => {
  switch (templateId) {
    case 'creative/free-style':
    case 'creative/demo-scroll':
      return <FreeStyleLayout slug={PREVIEW_SLUG} showSubtitles={false}>{scene}</FreeStyleLayout>;
    case 'creative/free-style-sfx':
    case 'creative/demo-scroll-sfx':
      return <FreeStyleSfxLayout slug={PREVIEW_SLUG} showSubtitles={false} bgMusic={null}>{scene}</FreeStyleSfxLayout>;
    case 'creative/pixel-style':
      return <PixelStyleLayout slug={PREVIEW_SLUG} showSubtitles={false}>{scene}</PixelStyleLayout>;
    case 'creative/pixel-style-sfx':
      return <PixelStyleSfxLayout slug={PREVIEW_SLUG} showSubtitles={false} bgMusic={null}>{scene}</PixelStyleSfxLayout>;
    case 'creative/article-video-demo':
      return <ArticleVideoDemoLayout slug={PREVIEW_SLUG} introDurationInFrames={150} showSubtitles={!imageStoryboard}>{scene}</ArticleVideoDemoLayout>;
    case 'creative/source-led-light':
      return <FreeStyleLayout slug={PREVIEW_SLUG} showSubtitles={false} background="#F5F1E8" subtitleAccent="#E85D3F">{scene}</FreeStyleLayout>;
    case 'creative/source-led-dark':
      return <FreeStyleLayout slug={PREVIEW_SLUG} showSubtitles={false} background="#07111F" subtitleAccent="#61D8FF">{scene}</FreeStyleLayout>;
    case 'creative/source-led-light-sfx':
      return <FreeStyleSfxLayout slug={PREVIEW_SLUG} showSubtitles={false} background="#F5F1E8" subtitleAccent="#E85D3F" bgMusic={null}>{scene}</FreeStyleSfxLayout>;
    case 'creative/source-led-dark-sfx':
      return <FreeStyleSfxLayout slug={PREVIEW_SLUG} showSubtitles={false} background="#07111F" subtitleAccent="#61D8FF" bgMusic={null}>{scene}</FreeStyleSfxLayout>;
    case 'news/current-affairs-light':
      return <CurrentAffairsLightLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={!imageStoryboard}>{scene}</CurrentAffairsLightLayout>;
    case 'news/current-affairs-dark':
      return <CurrentAffairsDarkLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={!imageStoryboard}>{scene}</CurrentAffairsDarkLayout>;
    case 'news/tech-dark':
      return <TechDarkLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={!imageStoryboard}>{scene}</TechDarkLayout>;
    case 'news/tech-light':
      return <TechLightLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={!imageStoryboard}>{scene}</TechLightLayout>;
    case 'news/real-estate-civic-light':
      return <RealEstateCivicLightLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</RealEstateCivicLightLayout>;
    case 'news/real-estate-civic-dark':
      return <RealEstateCivicDarkLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</RealEstateCivicDarkLayout>;
    case 'news/entertainment-magazine-light':
      return <EntertainmentMagazineLightLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</EntertainmentMagazineLightLayout>;
    case 'news/entertainment-premiere-dark':
      return <EntertainmentPremiereDarkLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</EntertainmentPremiereDarkLayout>;
    case 'news/sports-arena-dark':
      return <SportsArenaDarkLayout slug={PREVIEW_SLUG} bgMusic={null} sport="football" showSubtitles={false}>{scene}</SportsArenaDarkLayout>;
    case 'news/sports-briefing-light':
      return <SportsBriefingLightLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</SportsBriefingLightLayout>;
    case 'news/health-briefing-light':
      return <HealthBriefingLightLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</HealthBriefingLightLayout>;
    case 'news/health-public-alert':
      return <HealthPublicAlertLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</HealthPublicAlertLayout>;
    case 'news/business-terminal-dark':
      return <BusinessTerminalDarkLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</BusinessTerminalDarkLayout>;
    case 'news/business-ledger-light':
      return <BusinessLedgerLightLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</BusinessLedgerLightLayout>;
    case 'news/travel-postcard-light':
      return <TravelPostcardLightLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</TravelPostcardLightLayout>;
    case 'news/travel-guide-light':
      return <TravelGuideLightLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</TravelGuideLightLayout>;
    case 'news/auto-showroom-dark':
      return <AutoShowroomDarkLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</AutoShowroomDarkLayout>;
    case 'news/auto-market-light':
      return <AutoMarketLightLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</AutoMarketLightLayout>;
    case 'news/education-briefing-light':
      return <EducationBriefingLightLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</EducationBriefingLightLayout>;
    case 'news/education-campus-light':
      return <EducationCampusLightLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</EducationCampusLightLayout>;
    case 'news/beauty-editorial-light':
    case 'news/beauty-luxury-noir':
    case 'news/blue-headline':
    case 'news/crimson-timeline':
    case 'news/ember-frame':
    case 'news/midnight-line':
      return renderNewTramaiNewsLayout({id:templateId,heading:lockText(headline||'BẢN TIN',getTemplateLock(templateId).headlineMax.body),scene});
    case 'news/modern-news-canvas':
      return <ModernNewsCanvasLayout slug={PREVIEW_SLUG} publisher="QTB AI" bgMusic={null} showSubtitles={false}>{scene}</ModernNewsCanvasLayout>;
    case 'news/media-showcase':
      return <MediaShowcaseLayout slug={PREVIEW_SLUG} headline={headline || "NHỊP SỐNG MỚI QUA NHỮNG KHUNG HÌNH NỔI BẬT"} publicationDate="29.08.2026" bgMusic={null} showSubtitles={false}>{scene}</MediaShowcaseLayout>;
    case 'news/real-estate-plex-light':
      return <RealEstatePlexLightLayout slug={PREVIEW_SLUG} bgMusic={null} showSubtitles={false}>{scene}</RealEstatePlexLightLayout>;
    default:
      return <FreeStyleLayout slug={PREVIEW_SLUG} showSubtitles={false}>{scene}</FreeStyleLayout>;
  }
};

export const TemplatePreview: React.FC<TemplatePreviewProps> = ({templateId}) => {
  const scene = <ActualTemplateScene templateId={templateId} />;

  return renderInLayout(templateId, scene);
};
