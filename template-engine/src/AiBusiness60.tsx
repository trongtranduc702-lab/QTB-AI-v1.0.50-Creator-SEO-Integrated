import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Easing,
  Series,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import {Layout} from './templates/news/media-showcase/Layout';
import {MediaShowcaseScene} from './templates/news/media-showcase/MediaShowcaseScene';
import type {MediaShowcaseAsset} from './templates/news/media-showcase/types';

type SceneDefinition = {
  duration: number;
  headline: string;
  label: string;
  publisher: string;
  images: string[];
};

const DATE = '29.08.2026';

const scenes: SceneDefinition[] = [
  {
    duration: 210,
    headline: '5 LỢI ÍCH CỦA AI TRONG KINH DOANH',
    label: 'TỔNG QUAN · 60 GIÂY',
    publisher: 'WIKIMEDIA COMMONS / QTB.AI',
    images: ['ai-business-60/ai-townhall.jpg', 'assets/human-insight/images/formal-meeting-01.png'],
  },
  {
    duration: 270,
    headline: '1. TỰ ĐỘNG HÓA CÔNG VIỆC LẶP LẠI',
    label: 'TIẾT KIỆM THỜI GIAN',
    publisher: 'QTB.AI',
    images: ['assets/human-insight/images/business-presentation-01.png', 'assets/human-insight/images/new-workload-03.png'],
  },
  {
    duration: 270,
    headline: '2. PHÂN TÍCH DỮ LIỆU NHANH VÀ CHÍNH XÁC',
    label: 'QUYẾT ĐỊNH DỰA TRÊN DỮ LIỆU',
    publisher: 'WIKIMEDIA COMMONS / QTB.AI',
    images: ['ai-business-60/dashboard.png', 'assets/human-insight/images/business-presentation-01.png'],
  },
  {
    duration: 270,
    headline: '3. CHĂM SÓC KHÁCH HÀNG 24/7',
    label: 'PHẢN HỒI NHANH HƠN',
    publisher: 'WIKIMEDIA COMMONS / QTB.AI',
    images: ['ai-business-60/call-center.jpg', 'assets/human-insight/images/formal-meeting-01.png'],
  },
  {
    duration: 270,
    headline: '4. CÁ NHÂN HÓA MARKETING',
    label: 'ĐÚNG NGƯỜI · ĐÚNG NHU CẦU',
    publisher: 'QTB.AI',
    images: ['assets/human-insight/images/ai-replacement-02.png', 'assets/human-insight/images/city-stroll-01.png'],
  },
  {
    duration: 270,
    headline: '5. DỰ BÁO DOANH THU VÀ RỦI RO',
    label: 'CHỦ ĐỘNG TRƯỚC THỊ TRƯỜNG',
    publisher: 'WIKIMEDIA COMMONS / QTB.AI',
    images: ['ai-business-60/dashboard.png', 'assets/human-insight/images/formal-meeting-01.png'],
  },
  {
    duration: 240,
    headline: 'AI HIỆU QUẢ NHẤT KHI ĐỒNG HÀNH CÙNG CON NGƯỜI',
    label: 'CÔNG NGHỆ + CHIẾN LƯỢC + SÁNG TẠO',
    publisher: 'WIKIMEDIA COMMONS / QTB.AI',
    images: ['ai-business-60/ai-townhall.jpg', 'assets/human-insight/images/business-presentation-01.png'],
  },
];

const makeAsset = (src: string, index: number): MediaShowcaseAsset => ({
  id: `${src}-${index}`,
  kind: 'image',
  src,
  storage: 'local',
  sourcePageUrl: src.startsWith('ai-business-60/') ? 'https://commons.wikimedia.org/' : 'https://tramai.net/',
  sourceMediaUrl: src,
  credit: src.startsWith('ai-business-60/') ? 'Wikimedia Commons' : 'QTB.AI',
  width: 1600,
  height: 1000,
});

const StoryScene: React.FC<{scene: SceneDefinition; index: number}> = ({scene, index}) => {
  const frame = useCurrentFrame();
  const reveal = interpolate(frame, [0, 18], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const assets = scene.images.map(makeAsset);
  const media = assets.map((asset) => ({assetId: asset.id, fit: 'cover' as const, asset}));

  return (
    <Layout
      slug="ai-business-60"
      headline={scene.headline}
      publicationDate={DATE}
      bgMusic={null}
      showSubtitles={false}
    >
      <MediaShowcaseScene publisher={scene.publisher} media={media} durationFrames={scene.duration} />
      <div
        style={{
          position: 'absolute',
          right: 44,
          top: 17,
          zIndex: 10,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          opacity: reveal,
          transform: `translateX(${(1 - reveal) * 36}px)`,
          color: '#161616',
          fontFamily: 'Arial, sans-serif',
          fontSize: 20,
          fontWeight: 900,
          letterSpacing: 1.2,
        }}
      >
        <span style={{color: '#D71920'}}>{String(index + 1).padStart(2, '0')}</span>
        <span>{scene.label}</span>
      </div>
    </Layout>
  );
};

export const AiBusiness60: React.FC = () => (
  <AbsoluteFill style={{backgroundColor: '#F2F2F0'}}>
    <Audio src={staticFile('ai-business-60/narration-60.mp3')} />
    <Series>
      {scenes.map((scene, index) => (
        <Series.Sequence key={scene.headline} durationInFrames={scene.duration}>
          <StoryScene scene={scene} index={index} />
        </Series.Sequence>
      ))}
    </Series>
  </AbsoluteFill>
);

