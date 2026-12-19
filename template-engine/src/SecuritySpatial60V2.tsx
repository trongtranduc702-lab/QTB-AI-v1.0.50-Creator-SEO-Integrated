import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Series,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

type Scene = {
  accent: string;
  caption: string;
  duration: number;
  eyebrow: string;
  index: string;
  items: string[];
  title: string;
};

const scenes: Scene[] = [
  {index: '00', duration: 180, accent: '#55E8FF', eyebrow: 'TỪ EMAIL ĐẾN MỌI TÀI KHOẢN', title: '7 LỚP PHÒNG THỦ', items: ['EMAIL', 'DỮ LIỆU', 'TÀI CHÍNH'], caption: 'Một tài khoản mất kiểm soát có thể kéo theo nhiều dịch vụ khác.'},
  {index: '01', duration: 210, accent: '#FFD24A', eyebrow: 'LỚP 1 · MẬT KHẨU', title: 'DÀI · NGẪU NHIÊN', items: ['16+ KÝ TỰ', 'KHÔNG DÙNG LẠI'], caption: 'Bắt đầu bằng mật khẩu ít nhất 16 ký tự.'},
  {index: '02', duration: 210, accent: '#FF9B51', eyebrow: 'LỚP 2 · PASSWORD MANAGER', title: 'TẠO → LƯU → TỰ ĐIỀN', items: ['TẠO', 'LƯU', 'TỰ ĐIỀN'], caption: 'Để trình quản lý mật khẩu làm phần khó.'},
  {index: '03', duration: 210, accent: '#45E7FF', eyebrow: 'LỚP 3 · XÁC MINH HAI BƯỚC', title: 'MFA / PASSKEY', items: ['MẬT KHẨU', 'THIẾT BỊ'], caption: 'Mật khẩu bị lộ vẫn chưa đủ để đăng nhập.'},
  {index: '04', duration: 210, accent: '#FF4DA6', eyebrow: 'LỚP 4 · PHISHING', title: 'DỪNG LẠI TRƯỚC KHI BẤM', items: ['KHẨN CẤP', 'XIN THÔNG TIN', 'LINK LẠ'], caption: 'Càng bị thúc giục, bạn càng cần kiểm tra kỹ.'},
  {index: '05', duration: 210, accent: '#9B7CFF', eyebrow: 'LỚP 5 · BẢN VÁ', title: 'AUTO UPDATE', items: ['HỆ ĐIỀU HÀNH', 'TRÌNH DUYỆT', 'ỨNG DỤNG'], caption: 'Phiên bản mới vá những điểm yếu đã biết.'},
  {index: '06', duration: 210, accent: '#FFB14A', eyebrow: 'LỚP 6 · KHÔI PHỤC', title: 'KIỂM SOÁT LỐI QUAY LẠI', items: ['EMAIL', 'SỐ ĐIỆN THOẠI', 'THIẾT BỊ'], caption: 'Thông tin khôi phục cũng là một cánh cửa đăng nhập.'},
  {index: '07', duration: 210, accent: '#52F0CB', eyebrow: 'LỚP 7 · KIỂM TRA ĐỊNH KỲ', title: 'SECURITY CHECKUP', items: ['CẢNH BÁO', 'PHIÊN LẠ', 'QUYỀN TRUY CẬP'], caption: 'Đừng chờ đến lúc mất tài khoản mới kiểm tra.'},
  {index: '08', duration: 150, accent: '#B8FF42', eyebrow: 'HỆ THỐNG ĐÃ SẴN SÀNG', title: '7/7 LỚP BẢO VỆ', items: ['MẬT KHẨU', 'MFA', 'CHECKUP'], caption: 'Nhiều lớp cùng hoạt động khiến việc chiếm tài khoản khó hơn rất nhiều.'},
];

const stars = Array.from({length: 115}, (_, index) => ({
  x: (index * 59 + 17) % 480,
  y: (index * 97 + 31) % 1040,
  size: index % 11 === 0 ? 1.4 : 0.7,
  opacity: 0.08 + (index % 5) * 0.035,
}));

const positions = [
  {x: 88, y: 342}, {x: 48, y: 300}, {x: 118, y: 374},
  {x: 64, y: 320}, {x: 100, y: 354}, {x: 52, y: 292},
  {x: 116, y: 368}, {x: 72, y: 326}, {x: 120, y: 360},
];

const MiniCard: React.FC<{scene: Scene}> = ({scene}) => {
  const isFlow = scene.items.length === 3 && (scene.index === '02' || scene.index === '08');
  return (
    <>
      <div style={{fontSize: 7, color: scene.accent, letterSpacing: 1.5, fontWeight: 800, marginBottom: 7}}>{scene.eyebrow}</div>
      <div style={{fontSize: scene.title.length > 22 ? 19 : 22, lineHeight: 1.04, letterSpacing: -0.6, fontWeight: 950, marginBottom: 13}}>{scene.title}</div>
      <div style={{display: isFlow ? 'flex' : 'grid', gap: 6}}>
        {scene.items.map((item, index) => (
          <React.Fragment key={item}>
            <div style={{flex: 1, minHeight: isFlow ? 34 : 25, border: `1px solid ${scene.accent}66`, borderRadius: 5, background: `${scene.accent}08`, display: 'flex', alignItems: 'center', justifyContent: isFlow ? 'center' : 'flex-start', padding: isFlow ? '0 7px' : '0 9px', color: '#DDE7F1', fontSize: 7.5, fontWeight: 800, letterSpacing: 0.5}}>
              {!isFlow ? <span style={{width: 10, height: 10, borderRadius: 99, background: scene.accent, color: '#050812', fontSize: 6, display: 'grid', placeItems: 'center', marginRight: 7}}>{index + 1}</span> : null}
              {item}
            </div>
            {isFlow && index < scene.items.length - 1 ? <span style={{alignSelf: 'center', color: scene.accent, fontSize: 11}}>→</span> : null}
          </React.Fragment>
        ))}
      </div>
    </>
  );
};

const SpatialScene: React.FC<{scene: Scene; sceneNumber: number}> = ({scene, sceneNumber}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const enter = spring({frame, fps, config: {damping: 17, stiffness: 120, mass: 0.7}});
  const exit = interpolate(frame, [scene.duration - 14, scene.duration], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const {x, y} = positions[sceneNumber];
  const isDone = scene.index === '08';
  const pan = interpolate(frame, [0, scene.duration], [14, -14], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const cardWidth = isDone ? 250 : 306;
  const progress = (sceneNumber + frame / scene.duration) / scenes.length;

  return (
    <AbsoluteFill style={{background: '#03060D', color: '#F5F8FC', fontFamily: 'Arial, sans-serif', overflow: 'hidden', opacity: exit}}>
      <AbsoluteFill style={{background: 'radial-gradient(circle at 12% 18%,rgba(22,69,83,.26),transparent 34%),radial-gradient(circle at 84% 48%,rgba(50,18,66,.22),transparent 39%),linear-gradient(180deg,#040A12,#050612 70%,#02040A)'}} />
      <div style={{position: 'absolute', inset: -30, transform: `translateX(${pan}px)`}}>
        {stars.map((star, index) => <span key={index} style={{position: 'absolute', left: star.x, top: star.y, width: star.size, height: star.size, borderRadius: 99, background: '#D9F6FF', opacity: star.opacity * (0.7 + 0.3 * Math.sin((frame + index * 4) / 22))}} />)}
      </div>

      <div style={{position: 'absolute', top: 61, left: 25, right: 25, display: 'flex', justifyContent: 'space-between', color: '#8491A2', fontSize: 5.5, fontWeight: 900, letterSpacing: 1.6}}>
        <span>SECURITY FLOW</span><span>09 ĐIỂM NỘI DUNG</span>
      </div>
      <div style={{position: 'absolute', top: 85, left: '50%', transform: 'translateX(-50%)', width: 22, height: 22, borderRadius: 99, border: '1px solid #71809255', display: 'grid', placeItems: 'center', color: '#98A6B8', fontSize: 7}}>●</div>

      <svg viewBox="0 0 480 1040" style={{position: 'absolute', inset: 0, width: 480, height: 1040}}>
        <path d="M-110 535 C20 425 93 585 195 470 S363 342 605 505" fill="none" stroke={`${scene.accent}20`} strokeWidth="1.5" />
        <path d="M-110 535 C20 425 93 585 195 470 S363 342 605 505" fill="none" stroke={scene.accent} strokeWidth="1" strokeDasharray="5 9" strokeDashoffset={240 - frame * 1.7} opacity="0.76" />
        <path d="M-30 760 C125 650 248 815 520 645" fill="none" stroke="#9B7CFF20" strokeWidth="1" strokeDasharray="2 10" />
        <circle cx={x - 15} cy={y - 12} r="23" fill={`${scene.accent}0A`} stroke={`${scene.accent}2C`} />
      </svg>

      <div style={{position: 'absolute', left: x - 17, top: y - 29, width: 34, height: 34, borderRadius: 99, display: 'grid', placeItems: 'center', background: scene.accent, color: '#050812', boxShadow: `0 0 18px ${scene.accent}88`, fontSize: 9, fontWeight: 950, opacity: enter, transform: `scale(${0.65 + enter * 0.35})`}}>{scene.index}</div>

      {isDone ? (
        <div style={{position: 'absolute', left: x, top: y, width: cardWidth, textAlign: 'center', opacity: enter, transform: `translateY(${(1 - enter) * 22}px) scale(${0.88 + enter * 0.12})`}}>
          <div style={{margin: '0 auto 12px', width: 86, height: 86, borderRadius: '52% 48% 56% 44%', border: `1.5px solid ${scene.accent}`, boxShadow: `0 0 22px ${scene.accent}33`, display: 'grid', placeItems: 'center', transform: `rotate(${frame * 0.12}deg)`}}><span style={{fontSize: 32, color: scene.accent, transform: `rotate(${-frame * 0.12}deg)`}}>✓</span></div>
          <div style={{fontSize: 7, color: scene.accent, letterSpacing: 1.3, fontWeight: 900}}>{scene.eyebrow}</div>
          <div style={{fontSize: 26, lineHeight: 1, fontWeight: 950, marginTop: 5}}>{scene.title}</div>
          <div style={{fontSize: 8, color: '#8491A2', marginTop: 8}}>Bắt đầu bằng MFA ngay hôm nay</div>
        </div>
      ) : (
        <div style={{position: 'absolute', left: x, top: y, width: cardWidth, padding: '18px 18px 16px', boxSizing: 'border-box', borderRadius: 11, border: `1px solid ${scene.accent}55`, background: 'linear-gradient(145deg,rgba(15,22,37,.96),rgba(7,11,23,.96))', boxShadow: `0 10px 38px #000B,0 0 22px ${scene.accent}12`, opacity: enter, transform: `translate(${(1 - enter) * 28}px,${(1 - enter) * 17}px) scale(${0.9 + enter * 0.1})`}}>
          <MiniCard scene={scene} />
        </div>
      )}

      <div style={{position: 'absolute', left: 42, right: 42, bottom: 147, minHeight: 48, display: 'grid', placeItems: 'center', textAlign: 'center', color: '#C5CDD8', fontSize: 15.5, lineHeight: 1.28, fontWeight: 700, opacity: enter}}>{scene.caption}</div>
      <div style={{position: 'absolute', left: 25, right: 25, bottom: 75, height: 2, background: '#1E2634'}}>
        <div style={{height: 2, width: `${progress * 100}%`, background: `linear-gradient(90deg,#50DFEE,${scene.accent},#A480FF)`, boxShadow: `0 0 7px ${scene.accent}88`}} />
      </div>
    </AbsoluteFill>
  );
};

export const SecuritySpatial60V2: React.FC = () => (
  <AbsoluteFill>
    <Audio src={staticFile('security-spatial-60/narration-60.mp3')} />
    <Series>
      {scenes.map((scene, index) => (
        <Series.Sequence key={scene.index} durationInFrames={scene.duration}>
          <SpatialScene scene={scene} sceneNumber={index} />
        </Series.Sequence>
      ))}
    </Series>
  </AbsoluteFill>
);

