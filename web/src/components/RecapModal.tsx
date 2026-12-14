import { useEffect, useState } from 'react';
import { fetchMyTripRecaps } from '../api';
import type { GeoPhotoItem, TripRecapItem } from '../types';

interface Props {
  open: boolean;
  username?: string;
  recentPhotos: GeoPhotoItem[];
  onClose: () => void;
  onToast: (msg: string) => void;
}

function buildSampleRecap(photos: GeoPhotoItem[]): TripRecapItem {
  const now = Date.now();
  return {
    id: 'sample_9x16',
    title: 'Chiều Quận 1 → Cầu Thủ Thiêm',
    trip_room_id: null,
    distance_km: 14.8,
    max_speed_kmh: 68,
    avg_speed_kmh: 36,
    duration_sec: 2460,
    started_at: new Date(now - 2460_000).toISOString(),
    ended_at: new Date(now).toISOString(),
    route_coords: [
      [106.696, 10.772], [106.701, 10.775], [106.705, 10.779],
      [106.709, 10.785], [106.716, 10.788], [106.723, 10.783], [106.736, 10.784],
    ],
    photos: photos.slice(0, 3).map((p) => ({
      id: p.id, image_url: p.image_url, thumb_url: p.thumb_url,
      lat: p.lat, lng: p.lng, speed_at_capture: p.speed_at_capture,
      location_name: p.location_name, created_at: p.created_at,
    })),
  };
}

function normalizePoints(coords: [number, number][], w = 280, h = 160, pad = 20) {
  if (!coords || coords.length === 0) return [];
  let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const [lng, lat] of coords) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  const spanLng = Math.max(maxLng - minLng, 0.0005);
  const spanLat = Math.max(maxLat - minLat, 0.0005);
  const scale = Math.min((w - pad * 2) / spanLng, (h - pad * 2) / spanLat);
  const ox = pad + (w - pad * 2 - spanLng * scale) / 2;
  const oy = pad + (h - pad * 2 - spanLat * scale) / 2;
  return coords.map(([lng, lat]) => ({ x: ox + (lng - minLng) * scale, y: oy + (maxLat - lat) * scale }));
}

export function RecapModal({ open, username, recentPhotos, onClose, onToast }: Props) {
  const [recaps, setRecaps] = useState<TripRecapItem[]>([]);
  const [selected, setSelected] = useState<TripRecapItem | null>(null);

  useEffect(() => {
    if (open) {
      fetchMyTripRecaps().then(setRecaps).catch(() => {});
    } else {
      setSelected(null);
    }
  }, [open]);

  if (!open) return null;

  const exportPosterPng = async (item: TripRecapItem) => {
    // Render crisp 9:16 PNG poster on HTML5 Canvas & open native iOS/Android Web Share
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 1280;
    const c = canvas.getContext('2d')!;

    const bg = c.createLinearGradient(0, 0, 720, 1280);
    bg.addColorStop(0, '#0E172A');
    bg.addColorStop(0.55, '#070B14');
    bg.addColorStop(1, '#140E24');
    c.fillStyle = bg;
    c.fillRect(0, 0, 720, 1280);

    c.fillStyle = '#22D3EE';
    c.font = '800 26px Inter, sans-serif';
    c.fillText('⚡ LAGO RECAP', 52, 92);
    if (username) {
      c.fillStyle = '#94A3B8';
      c.font = '700 24px Inter, sans-serif';
      c.fillText(`@${username}`, 52, 132);
    }

    c.fillStyle = '#F8FAFC';
    c.font = '800 44px Inter, sans-serif';
    c.fillText(item.title.slice(0, 28), 52, 210);

    // Draw Route Box
    c.fillStyle = '#060A13';
    c.fillRect(52, 260, 616, 420);
    const pts = normalizePoints(item.route_coords, 616, 420, 48);
    if (pts.length >= 2) {
      c.strokeStyle = '#22D3EE';
      c.lineWidth = 10;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      pts.forEach((p, i) => (i === 0 ? c.moveTo(52 + p.x, 260 + p.y) : c.lineTo(52 + p.x, 260 + p.y)));
      c.stroke();

      c.fillStyle = '#FFFFFF';
      c.beginPath(); c.arc(52 + pts[0].x, 260 + pts[0].y, 12, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#FF6B2C';
      c.beginPath(); c.arc(52 + pts[pts.length - 1].x, 260 + pts[pts.length - 1].y, 14, 0, Math.PI * 2); c.fill();
    }

    // Stats
    const stats = [
      { lbl: 'Quãng đường', val: `${item.distance_km.toFixed(1)} km`, col: '#F8FAFC' },
      { lbl: 'Max Speed', val: `${Math.round(item.max_speed_kmh)} km/h`, col: '#FF2E54' },
      { lbl: 'Tốc độ TB', val: `${Math.round(item.avg_speed_kmh)} km/h`, col: '#22D3EE' },
      { lbl: 'Thời gian', val: `${Math.max(1, Math.round(item.duration_sec / 60))} phút`, col: '#F8FAFC' },
    ];
    stats.forEach((st, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = 52 + col * 318;
      const y = 720 + row * 150;
      c.fillStyle = 'rgba(255,255,255,0.05)';
      c.fillRect(x, y, 298, 130);
      c.fillStyle = st.col;
      c.font = '800 42px Inter, sans-serif';
      c.fillText(st.val, x + 22, y + 66);
      c.fillStyle = '#94A3B8';
      c.font = '600 22px Inter, sans-serif';
      c.fillText(st.lbl, x + 22, y + 104);
    });

    c.fillStyle = '#64748B';
    c.font = '700 22px Inter, sans-serif';
    c.fillText('⚡ LAGO · Live Social Map & Geo-Photo · 9:16', 52, 1210);

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'lago-recap-9x16.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: item.title });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'lago-recap-9x16.png';
        a.click();
        URL.revokeObjectURL(url);
        onToast('🎉 Đã tải ảnh Recap 9:16 về máy!');
      }
    }, 'image/png');
  };

  return (
    <div className="modal-full">
      <div className="modal-header">
        {selected ? (
          <button className="mode-pill" onClick={() => setSelected(null)}>‹ Nhật ký</button>
        ) : (
          <strong style={{ fontSize: 18 }}>🗺️ Nhật ký &amp; Trip Recap</strong>
        )}
        <button className="close-btn" onClick={onClose}>✕</button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 16px 32px', maxWidth: 460, width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {selected ? (
          <>
            <div className="card-box" style={{ background: '#0a101f', borderColor: 'rgba(34,211,238,0.4)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 800 }}>
                <span style={{ color: 'var(--cyan)', letterSpacing: 1.5 }}>⚡ LAGO RECAP</span>
                {username && <span style={{ color: 'var(--text-2)' }}>@{username}</span>}
              </div>
              <strong style={{ fontSize: 19 }}>{selected.title}</strong>
              <svg viewBox="0 0 280 160" style={{ width: '100%', height: 160, background: '#060a13', borderRadius: 14 }}>
                {(() => {
                  const pts = normalizePoints(selected.route_coords);
                  const str = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
                  return (
                    <>
                      {pts.length >= 2 && (
                        <polyline points={str} fill="none" stroke="#22D3EE" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                      )}
                      {pts[0] && <circle cx={pts[0].x} cy={pts[0].y} r="5" fill="#fff" />}
                      {pts[pts.length - 1] && <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r="6" fill="#FF6B2C" />}
                    </>
                  );
                })()}
              </svg>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div className="card-box" style={{ padding: 10 }}>
                  <strong className="mono" style={{ fontSize: 19 }}>{selected.distance_km.toFixed(1)} km</strong>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Quãng đường</span>
                </div>
                <div className="card-box" style={{ padding: 10 }}>
                  <strong className="mono" style={{ fontSize: 19, color: 'var(--red)' }}>{Math.round(selected.max_speed_kmh)} km/h</strong>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Max Speed</span>
                </div>
              </div>
              {selected.photos.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {selected.photos.slice(0, 3).map((p) => (
                    <img key={p.id} src={p.thumb_url || p.image_url} alt="" style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 10 }} />
                  ))}
                </div>
              )}
            </div>
            <button className="btn-primary" onClick={() => exportPosterPng(selected)}>
              ↗ Xuất ảnh 9:16 (TikTok / IG Story / Zalo)
            </button>
          </>
        ) : (
          <>
            <button className="btn-primary orange" onClick={() => setSelected(buildSampleRecap(recentPhotos))}>
              🎬 Xem &amp; Xuất thẻ mẫu 9:16 ngay
            </button>
            {recaps.map((r) => (
              <div key={r.id} className="card-box" style={{ cursor: 'pointer', padding: 14 }} onClick={() => setSelected(r)}>
                <strong>{r.title}</strong>
                <span style={{ fontSize: 12, color: 'var(--text-2)' }}>
                  {r.distance_km.toFixed(1)} km · Max {Math.round(r.max_speed_kmh)} km/h · 📸 {r.photos.length}
                </span>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
