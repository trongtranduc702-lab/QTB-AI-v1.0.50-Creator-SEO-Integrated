import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Easing,
  Series,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

type Scene = {
  accent: string;
  caption: React.ReactNode;
  duration: number;
  eyebrow: string;
  index: string;
  items: string[];
  note: string;
  title: string;
  type: 'hook' | 'password' | 'flow' | 'mfa' | 'alert' | 'update' | 'recovery' | 'checkup' | 'done';
};

const scenes: Scene[] = [
  {
    index: '00', duration: 180, accent: '#62E6FF', type: 'hook',
    eyebrow: 'TỪ EMAIL ĐẾN MỌI TÀI KHOẢN', title: '7 LỚP PHÒNG THỦ',
    note: 'Xây trước khi sự cố xảy ra', items: ['EMAIL', 'DỮ LIỆU', 'TÀI CHÍNH'],
    caption: <>Một tài khoản mất quyền kiểm soát có thể kéo theo <b>nhiều dịch vụ khác.</b></>,
  },
  {
    index: '01', duration: 210, accent: '#FFD34D', type: 'password',
    eyebrow: 'LỚP 1 · MẬT KHẨU', title: 'DÀI · NGẪU NHIÊN · RIÊNG BIỆT',
    note: 'Mỗi tài khoản một mật khẩu', items: ['16+ KÝ TỰ', 'KHÔNG DÙNG LẠI'],
    caption: <>Bắt đầu bằng mật khẩu <b>ít nhất 16 ký tự.</b></>,
  },
  {
    index: '02', duration: 210, accent: '#FF9A52', type: 'flow',
    eyebrow: 'LỚP 2 · PASSWORD MANAGER', title: 'TẠO → LƯU → TỰ ĐIỀN',
    note: 'Không cần nhớ hàng chục chuỗi khó', items: ['TẠO', 'LƯU', 'TỰ ĐIỀN'],
    caption: <>Để trình quản lý mật khẩu <b>làm phần khó.</b></>,
  },
  {
    index: '03', duration: 210, accent: '#46E4FF', type: 'mfa',
    eyebrow: 'LỚP 3 · XÁC MINH HAI BƯỚC', title: 'MFA / PASSKEY',
    note: 'Thêm một lớp ngoài mật khẩu', items: ['MẬT KHẨU', 'THIẾT BỊ'],
    caption: <>Mật khẩu bị lộ vẫn chưa đủ để <b>đăng nhập.</b></>,
  },
  {
    index: '04', duration: 210, accent: '#FF4DA6', type: 'alert',
    eyebrow: 'LỚP 4 · PHISHING', title: 'DỪNG LẠI TRƯỚC KHI BẤM',
    note: 'Kiểm tra người gửi và đường dẫn', items: ['QUÁ KHẨN CẤP', 'XIN THÔNG TIN', 'LINK LẠ'],
    caption: <>Tin nhắn càng thúc giục, bạn càng cần <b>kiểm tra kỹ.</b></>,
  },
  {
    index: '05', duration: 210, accent: '#9B7CFF', type: 'update',
    eyebrow: 'LỚP 5 · BẢN VÁ', title: 'BẬT CẬP NHẬT TỰ ĐỘNG',
    note: 'Đóng lỗ hổng đã được phát hiện', items: ['HỆ ĐIỀU HÀNH', 'TRÌNH DUYỆT', 'ỨNG DỤNG'],
    caption: <>Phiên bản mới thường vá những điểm yếu <b>đã biết.</b></>,
  },
  {
    index: '06', duration: 210, accent: '#FFB14A', type: 'recovery',
    eyebrow: 'LỚP 6 · KHÔI PHỤC', title: 'KIỂM SOÁT LỐI QUAY LẠI',
    note: 'Xóa thiết bị và ứng dụng không còn dùng', items: ['EMAIL', 'SỐ ĐIỆN THOẠI', 'THIẾT BỊ'],
    caption: <>Thông tin khôi phục cũng là một <b>cánh cửa đăng nhập.</b></>,
  },
  {
    index: '07', duration: 210, accent: '#55F1CC', type: 'checkup',
    eyebrow: 'LỚP 7 · KIỂM TRA ĐỊNH KỲ', title: 'SECURITY CHECKUP',
    note: 'Xử lý cảnh báo ngay khi xuất hiện', items: ['CẢNH BÁO', 'PHIÊN LẠ', 'QUYỀN TRUY CẬP'],
    caption: <>Đừng chờ đến lúc mất tài khoản mới <b>kiểm tra.</b></>,
  },
  {
    index: '08', duration: 150, accent: '#B9FF42', type: 'done',
    eyebrow: 'HỆ THỐNG ĐÃ SẴN SÀNG', title: '7/7 LỚP BẢO VỆ',
    note: 'Bắt đầu bằng MFA ngay hôm nay', items: ['MẬT KHẨU', 'MFA', 'CHECKUP'],
    caption: <>Nhiều lớp cùng hoạt động sẽ khiến việc chiếm tài khoản <b>khó hơn rất nhiều.</b></>,
  },
];

const stars = Array.from({length: 90}, (_, index) => ({
  left: (index * 47 + 13) % 100,
  top: (index * 83 + 7) % 100,
  size: 1 + (index % 3),
  alpha: 0.14 + (index % 5) * 0.07,
}));

const ShieldIcon: React.FC<{accent: string; checked?: boolean}> = ({accent, checked}) => (
  <svg width="112" height="132" viewBox="0 0 112 132" fill="none">
    <path d="M56 6 101 23v36c0 31-17 54-45 67C28 113 11 90 11 59V23L56 6Z" stroke={accent} strokeWidth="7" fill={`${accent}12`} />
    {checked ? <path d="m34 65 14 14 31-35" stroke={accent} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" /> : <path d="M42 60V49c0-9 6-16 14-16s14 7 14 16v11m-35 0h42v35H35V60Z" stroke={accent} strokeWidth="6" strokeLinejoin="round" />}
  </svg>
);

const SceneDiagram: React.FC<{scene: Scene}> = ({scene}) => {
  if (scene.type === 'hook' || scene.type === 'done') {
    return (
      <div style={{display: 'flex', alignItems: 'center', gap: 30}}>
        <ShieldIcon accent={scene.accent} checked={scene.type === 'done'} />
        <div style={{display: 'grid', gap: 12, flex: 1}}>
          {scene.items.map((item) => <div key={item} style={{height: 42, border: `1px solid ${scene.accent}66`, background: `${scene.accent}10`, borderRadius: 10, display: 'flex', alignItems: 'center', padding: '0 16px', fontSize: 18, fontWeight: 800}}>{item}</div>)}
        </div>
      </div>
    );
  }

  if (scene.type === 'flow' || scene.type === 'mfa') {
    return (
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 13}}>
        {scene.items.map((item, index) => <React.Fragment key={item}>
          <div style={{minWidth: scene.items.length === 2 ? 190 : 122, height: 82, border: `2px solid ${scene.accent}99`, borderRadius: 15, background: `${scene.accent}0E`, display: 'grid', placeItems: 'center', textAlign: 'center', fontSize: 18, fontWeight: 900}}>{item}</div>
          {index < scene.items.length - 1 ? <div style={{fontSize: 34, color: scene.accent}}>→</div> : null}
        </React.Fragment>)}
      </div>
    );
  }

  return (
    <div style={{display: 'grid', gap: 12}}>
      {scene.items.map((item, index) => (
        <div key={item} style={{height: 54, border: `1px solid ${scene.accent}70`, borderRadius: 12, background: `${scene.accent}0B`, display: 'flex', alignItems: 'center', padding: '0 16px', gap: 14, fontSize: 18, fontWeight: 800}}>
          <span style={{width: 24, height: 24, borderRadius: 99, display: 'grid', placeItems: 'center', color: '#071019', background: scene.accent, fontSize: 13, fontWeight: 950}}>{index + 1}</span>
          {item}
        </div>
      ))}
    </div>
  );
};

const FlowScene: React.FC<{scene: Scene; sceneNumber: number}> = ({scene, sceneNumber}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const enter = spring({frame, fps, config: {damping: 18, mass: 0.8, stiffness: 110}});
  const fade = interpolate(frame, [scene.duration - 16, scene.duration], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const progress = (sceneNumber + frame / scene.duration) / scenes.length;
  const pulse = 0.85 + Math.sin(frame / 10) * 0.15;
  const pathOffset = 520 - frame * 3.2;

  return (
    <AbsoluteFill style={{background: '#050812', color: '#F8FAFF', fontFamily: 'Arial, sans-serif', overflow: 'hidden', opacity: fade}}>
      <AbsoluteFill style={{background: 'radial-gradient(circle at 18% 20%, #102A36 0%, transparent 38%), radial-gradient(circle at 82% 46%, #1A1028 0%, transparent 42%), linear-gradient(180deg,#050B14,#070713 68%,#04060D)'}} />
      {stars.map((star, index) => <span key={index} style={{position: 'absolute', left: `${star.left}%`, top: `${star.top}%`, width: star.size, height: star.size, borderRadius: 99, background: '#DDF7FF', opacity: star.alpha * (0.75 + 0.25 * Math.sin((frame + index) / 16))}} />)}

      <svg viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}}>
        <path d="M-120 1100 C140 840 300 1210 510 930 S870 610 1210 850" fill="none" stroke={`${scene.accent}18`} strokeWidth="5" />
        <path d="M-120 1100 C140 840 300 1210 510 930 S870 610 1210 850" fill="none" stroke={scene.accent} strokeWidth="3" strokeDasharray="16 22" strokeDashoffset={pathOffset} opacity="0.66" />
        <path d="M120 1470 C310 1230 590 1580 960 1320" fill="none" stroke={`${scene.accent}20`} strokeWidth="2" strokeDasharray="7 18" />
      </svg>

      <div style={{position: 'absolute', left: 54, right: 54, top: 72, display: 'flex', justifyContent: 'space-between', fontSize: 16, fontWeight: 900, letterSpacing: 4, color: '#9CAABD'}}>
        <span>SECURITY FLOW</span><span>09 ĐIỂM NỘI DUNG</span>
      </div>

      <div style={{position: 'absolute', left: 94, top: 370, width: 76, height: 76, borderRadius: 99, display: 'grid', placeItems: 'center', color: '#071019', background: scene.accent, boxShadow: `0 0 ${34 + pulse * 20}px ${scene.accent}88`, fontSize: 22, fontWeight: 950, transform: `scale(${0.8 + enter * 0.2})`}}>{scene.index}</div>

      <div style={{position: 'absolute', left: 150, right: 84, top: 430, padding: '36px 34px 32px', borderRadius: 24, border: `2px solid ${scene.accent}66`, background: 'linear-gradient(145deg,rgba(17,25,43,.96),rgba(8,13,26,.94))', boxShadow: `0 25px 80px #0009, 0 0 45px ${scene.accent}1E`, opacity: enter, transform: `translateY(${(1 - enter) * 70}px) scale(${0.94 + enter * 0.06})`}}>
        <div style={{fontSize: 17, fontWeight: 900, letterSpacing: 2.6, color: scene.accent, marginBottom: 14}}>{scene.eyebrow}</div>
        <div style={{fontSize: scene.title.length > 28 ? 41 : 49, lineHeight: 1.04, fontWeight: 950, letterSpacing: -1.3, marginBottom: 28}}>{scene.title}</div>
        <SceneDiagram scene={scene} />
        <div style={{marginTop: 24, paddingTop: 18, borderTop: `1px solid ${scene.accent}35`, color: '#9CAABD', fontSize: 18}}>{scene.note}</div>
      </div>

      <div style={{position: 'absolute', left: 70, right: 70, bottom: 260, textAlign: 'center', fontSize: 35, lineHeight: 1.28, fontWeight: 800, color: '#D6DCE7', opacity: enter}}>
        {scene.caption}
      </div>

      <div style={{position: 'absolute', left: 54, right: 54, bottom: 92, height: 5, borderRadius: 99, background: '#263043', overflow: 'hidden'}}>
        <div style={{height: '100%', width: `${Math.min(100, progress * 100)}%`, background: `linear-gradient(90deg,#53E4F8,${scene.accent},#9B7CFF)`, boxShadow: `0 0 18px ${scene.accent}`}} />
      </div>
    </AbsoluteFill>
  );
};

export const SecuritySpatial60: React.FC = () => (
  <AbsoluteFill>
    <Audio src={staticFile('security-spatial-60/narration-60.mp3')} />
    <Series>
      {scenes.map((scene, index) => (
        <Series.Sequence key={scene.index} durationInFrames={scene.duration}>
          <FlowScene scene={scene} sceneNumber={index} />
        </Series.Sequence>
      ))}
    </Series>
  </AbsoluteFill>
);

