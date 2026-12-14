import { useState } from 'react';
import type { PrivacyMode, UserProfile } from '../types';

interface Props {
  open: boolean;
  profile: UserProfile | null;
  privacy: PrivacyMode;
  onSelectPrivacy: (mode: PrivacyMode) => void;
  onSignOut: () => void;
  onClose: () => void;
}

const PRIV_OPTS: Array<{ mode: PrivacyMode; icon: string; title: string; desc: string }> = [
  { mode: 'live', icon: '🟢', title: 'Chính xác (Live)', desc: 'Hiện đúng tọa độ, tốc độ km/h & vệt đường đi.' },
  { mode: 'blurred', icon: '🟣', title: 'Làm mờ (~750m)', desc: 'Server làm tròn tọa độ ~750m, ẩn tốc độ & vệt đường.' },
  { mode: 'frozen', icon: '🧊', title: 'Đóng băng (Frozen)', desc: 'Khóa avatar tại vị trí cuối trước khi bật.' },
  { mode: 'sleeping', icon: '💤', title: 'Chế độ ngủ (Sleep)', desc: 'Ngưng ping GPS để tiết kiệm pin.' },
];

export function MoreModal({ open, profile, privacy, onSelectPrivacy, onSignOut, onClose }: Props) {
  const [helpOpen, setHelpOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  if (!open) return null;

  return (
    <div className="modal-full">
      <div className="modal-header">
        <strong style={{ fontSize: 18 }}>Xem thêm &amp; Cài đặt</strong>
        <button className="close-btn" onClick={onClose}>✕</button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 16px 36px', maxWidth: 480, width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="card-box" style={{ flexDirection: 'row', alignItems: 'center', borderColor: 'rgba(34,211,238,0.35)' }}>
          <div style={{ width: 46, height: 46, borderRadius: '50%', background: 'var(--cyan)', color: '#06080d', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 16 }}>
            {(profile?.display_name || 'LG').slice(0, 2).toUpperCase()}
          </div>
          <div>
            <strong>{profile?.display_name ?? 'Người dùng Lago'}</strong>
            <div style={{ fontSize: 12, color: 'var(--text-2)' }}>@{profile?.username ?? '...'} · Web PWA</div>
          </div>
        </div>

        {/* iPhone Safari Install Guide */}
        <div className="card-box" style={{ background: 'rgba(34,211,238,0.08)', borderColor: 'rgba(34,211,238,0.4)' }}>
          <strong style={{ fontSize: 13.5, color: 'var(--cyan)' }}>📱 Cài như App thật trên iPhone ($0)</strong>
          <span style={{ fontSize: 12, color: 'var(--text-2)', lineHeight: 1.5 }}>
            Mở link Lago bằng trình duyệt <strong>Safari</strong> → bấm nút <strong>Chia sẻ (⎋)</strong> ở cạnh dưới → chọn <strong>Thêm vào Màn hình chính (Add to Home Screen)</strong>. Mở ra sẽ tràn màn hình không thanh địa chỉ và dùng chung 100% với app Android!
          </span>
        </div>

        {/* Ghost Mode */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            👻 Quyền riêng tư (Ghost Mode)
          </span>
          {PRIV_OPTS.map((o) => {
            const active = o.mode === privacy;
            return (
              <button
                key={o.mode}
                onClick={() => onSelectPrivacy(o.mode)}
                className="card-box"
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  textAlign: 'left',
                  padding: 12,
                  cursor: 'pointer',
                  borderColor: active ? 'var(--cyan)' : 'var(--border)',
                  background: active ? 'rgba(34,211,238,0.12)' : 'var(--bg-card)',
                }}
              >
                <span style={{ fontSize: 20 }}>{o.icon}</span>
                <div style={{ flex: 1 }}>
                  <strong style={{ fontSize: 14, color: 'var(--text)' }}>{o.title}</strong>
                  <div style={{ fontSize: 11.5, color: 'var(--text-2)' }}>{o.desc}</div>
                </div>
                {active && <span style={{ color: 'var(--cyan)', fontWeight: 800 }}>✓</span>}
              </button>
            );
          })}
        </div>

        {/* Help */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button className="card-box" style={{ flexDirection: 'row', alignItems: 'center', cursor: 'pointer', textAlign: 'left', padding: 13 }} onClick={() => setHelpOpen((v) => !v)}>
            <span style={{ fontSize: 18 }}>❓</span>
            <strong style={{ flex: 1, color: 'var(--text)', fontSize: 14 }}>Trợ giúp &amp; Hướng dẫn nhanh</strong>
            <span style={{ color: 'var(--text-2)' }}>{helpOpen ? '▾' : '▸'}</span>
          </button>
          {helpOpen && (
            <div className="card-box" style={{ fontSize: 12, color: 'var(--text-2)', lineHeight: 1.55 }}>
              <div>• <strong>Viền đỏ &gt; 60 km/h:</strong> Cảnh báo đang chạy đường trường/cao tốc.</div>
              <div>• <strong>Gom ảnh 5m lật thẻ:</strong> Ảnh chụp trong bán kính 5m gom thành tập ×N, vuốt ngón tay trái/phải để lật.</div>
              <div>• <strong>Locket Feed:</strong> Bấm 👥 Bạn bè để lướt dọc toàn màn hình &amp; thêm bạn bè.</div>
              <div>• <strong>Lập đoàn:</strong> Bấm 🏍️ Lập đoàn nhập mã PIN 6 số để chạy chung đội hình cùng máy Android.</div>
            </div>
          )}
        </div>

        {/* About */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button className="card-box" style={{ flexDirection: 'row', alignItems: 'center', cursor: 'pointer', textAlign: 'left', padding: 13 }} onClick={() => setAboutOpen((v) => !v)}>
            <span style={{ fontSize: 18 }}>ℹ️</span>
            <strong style={{ flex: 1, color: 'var(--text)', fontSize: 14 }}>Giới thiệu (About Lago)</strong>
            <span style={{ color: 'var(--text-2)' }}>{aboutOpen ? '▾' : '▸'}</span>
          </button>
          {aboutOpen && (
            <div className="card-box" style={{ fontSize: 12, color: 'var(--text-2)', lineHeight: 1.55 }}>
              <strong style={{ color: 'var(--cyan)' }}>⚡ LAGO Web PWA v0.1.0</strong>
              <div>Hợp nhất Live Telemetry Map, Geo-Photo Locket Feed &amp; Trip/Convoy Mode. Hiển thị đầy đủ Quần đảo Hoàng Sa &amp; Quần đảo Trường Sa (Việt Nam), bảo mật vị trí tại tầng Server (RLS/RPC).</div>
            </div>
          )}
        </div>

        <button className="btn-danger" onClick={() => { onClose(); onSignOut(); }}>
          🚪 Đăng xuất tài khoản
        </button>
      </div>
    </div>
  );
}
