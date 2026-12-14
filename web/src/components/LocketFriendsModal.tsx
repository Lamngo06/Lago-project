import { useMemo, useState } from 'react';
import {
  acceptFriendRequest,
  formatError,
  formatTimeAgo,
  haversineKm,
  removeFriend,
  sendFriendRequestByUsername,
  setFriendPrivacy,
  togglePhotoReaction,
} from '../api';
import type {
  CustomPrivacy,
  FriendItem,
  GeoPhotoItem,
  IncomingFriendRequest,
  LiveTelemetry,
  UserProfile,
  VisiblePeerLocation,
} from '../types';

interface Props {
  open: boolean;
  myId: string;
  profile: UserProfile | null;
  friends: FriendItem[];
  incoming: IncomingFriendRequest[];
  peers: VisiblePeerLocation[];
  geoPhotos: GeoPhotoItem[];
  telemetry: LiveTelemetry | null;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onOpenCamera: () => void;
  onLocateFriend: (id: string) => void;
  onLocatePhoto: (photo: GeoPhotoItem) => void;
  onReactionsUpdated: (photoId: string, reactions: Record<string, number>) => void;
  onReactNotify: (photo: GeoPhotoItem, emoji: string) => void;
}

const EMOJIS = ['🔥', '❤️', '⚠️', '👀'];
const PRIV_ORDER: CustomPrivacy[] = ['default', 'live', 'blurred', 'frozen'];
const PRIV_LBL: Record<CustomPrivacy, string> = {
  default: 'Mặc định',
  live: '🟢 Live',
  blurred: '🟣 Mờ',
  frozen: '🧊 Đóng băng',
};

export function LocketFriendsModal({
  open,
  myId,
  profile,
  friends,
  incoming,
  peers,
  geoPhotos,
  telemetry,
  onClose,
  onRefresh,
  onOpenCamera,
  onLocateFriend,
  onLocatePhoto,
  onReactionsUpdated,
  onReactNotify,
}: Props) {
  const [tab, setTab] = useState<'feed' | 'manage'>('feed');
  const [filterSender, setFilterSender] = useState<string>('all');
  const [usernameInput, setUsernameInput] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const peerMap = useMemo(() => new Map(peers.map((p) => [p.user_id, p])), [peers]);
  const photos = useMemo(() => {
    const sorted = [...geoPhotos].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    return filterSender === 'all' ? sorted : sorted.filter((p) => p.sender_id === filterSender);
  }, [geoPhotos, filterSender]);

  if (!open) return null;

  const handleAdd = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const name = await sendFriendRequestByUsername(myId, usernameInput);
      setFeedback(`Đã gửi lời mời kết bạn tới ${name}!`);
      setUsernameInput('');
      await onRefresh();
    } catch (e: unknown) {
      setFeedback(formatError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-full">
      <div className="modal-header">
        <div style={{ flex: 1, display: 'flex', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 99, padding: 3 }}>
          <button
            onClick={() => setTab('feed')}
            style={{
              flex: 1,
              border: 'none',
              borderRadius: 99,
              padding: '8px 10px',
              background: tab === 'feed' ? 'rgba(34,211,238,0.2)' : 'transparent',
              color: tab === 'feed' ? 'var(--cyan)' : 'var(--text-2)',
              fontWeight: 700,
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            📸 Khoảnh khắc
          </button>
          <button
            onClick={() => setTab('manage')}
            style={{
              flex: 1,
              border: 'none',
              borderRadius: 99,
              padding: '8px 10px',
              background: tab === 'manage' ? 'rgba(34,211,238,0.2)' : 'transparent',
              color: tab === 'manage' ? 'var(--cyan)' : 'var(--text-2)',
              fontWeight: 700,
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            ➕ Bạn bè ({friends.length}){incoming.length > 0 ? ' 🔴' : ''}
          </button>
        </div>
        <button className="close-btn" onClick={onClose}>✕</button>
      </div>

      {tab === 'feed' ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '0 16px 8px' }}>
            <button
              className="wp-chip"
              style={filterSender === 'all' ? { borderColor: 'var(--cyan)', color: 'var(--cyan)' } : { borderColor: 'var(--border)' }}
              onClick={() => setFilterSender('all')}
            >
              Tất cả ({geoPhotos.length})
            </button>
            <button
              className="wp-chip"
              style={filterSender === myId ? { borderColor: 'var(--cyan)', color: 'var(--cyan)' } : { borderColor: 'var(--border)' }}
              onClick={() => setFilterSender(myId)}
            >
              Của bạn
            </button>
            {friends.map((f) => (
              <button
                key={f.friend_id}
                className="wp-chip"
                style={filterSender === f.friend_id ? { borderColor: 'var(--cyan)', color: 'var(--cyan)' } : { borderColor: 'var(--border)' }}
                onClick={() => setFilterSender(f.friend_id)}
              >
                {f.display_name}
              </button>
            ))}
          </div>

          {photos.length === 0 ? (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12, textAlign: 'center' }}>
              <div style={{ fontSize: 42 }}>📸</div>
              <strong style={{ fontSize: 17 }}>Chưa có ảnh mới trong 24 giờ</strong>
              <span style={{ color: 'var(--text-2)', fontSize: 13 }}>
                Chụp ngay khoảnh khắc trước mắt hoặc thêm bạn bè để lướt xem như Locket!
              </span>
              <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                <button className="btn-primary" style={{ padding: '0 18px', width: 'auto' }} onClick={() => { onClose(); onOpenCamera(); }}>
                  📸 Chụp ngay
                </button>
                <button className="mode-pill" onClick={() => setTab('manage')}>➕ Thêm bạn</button>
              </div>
            </div>
          ) : (
            <div className="locket-feed">
              {photos.map((item, idx) => {
                const dist = telemetry ? haversineKm(telemetry.lat, telemetry.lng, item.lat, item.lng) : null;
                const timeStr = new Date(item.created_at).toTimeString().slice(0, 5);
                const wm = [
                  item.speed_at_capture != null
                    ? item.speed_at_capture < 3
                      ? '0 km/h · Đang dừng'
                      : `${Math.round(item.speed_at_capture)} km/h`
                    : null,
                  item.location_name,
                  timeStr,
                ]
                  .filter(Boolean)
                  .join(' · ');
                const reacts = Object.entries(item.reactions || {})
                  .filter(([, c]) => c > 0)
                  .map(([e, c]) => `${e} ${c}`)
                  .join('  ');

                return (
                  <div key={item.id} className="locket-page">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--cyan)', color: '#06080d', display: 'grid', placeItems: 'center', fontWeight: 800 }}>
                        {(item.sender_name || '?').slice(0, 2).toUpperCase()}
                      </div>
                      <div style={{ flex: 1 }}>
                        <strong style={{ fontSize: 15 }}>
                          {item.sender_id === myId ? `${item.sender_name} (Bạn)` : item.sender_name}
                        </strong>
                        <div style={{ fontSize: 12, color: 'var(--text-2)' }}>
                          {formatTimeAgo(item.created_at)}
                          {dist != null ? ` · Cách ${dist.toFixed(1)} km` : ''}
                        </div>
                      </div>
                      <button
                        className="mode-pill"
                        style={{ color: 'var(--cyan)', fontSize: 12 }}
                        onClick={() => { onClose(); onLocatePhoto(item); }}
                      >
                        ⌖ Bản đồ
                      </button>
                    </div>

                    <div className="locket-photo-box">
                      <img src={item.image_url} alt="Geo-Photo" />
                      {item.show_telemetry && wm && <div className="wm-pill">{wm}</div>}
                    </div>

                    <div className="emoji-row">
                      <div className="emoji-strip">
                        {EMOJIS.map((em) => (
                          <button
                            key={em}
                            className="emoji-btn"
                            onClick={async () => {
                              try {
                                const updated = await togglePhotoReaction(item.id, em);
                                onReactionsUpdated(item.id, updated);
                                onReactNotify(item, em);
                              } catch {
                                // Ignore
                              }
                            }}
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                      {reacts && <span style={{ fontSize: 13, color: 'var(--text-2)', fontWeight: 700 }}>{reacts}</span>}
                    </div>

                    {idx === 0 && photos.length > 1 && (
                      <div style={{ textAlign: 'center', fontSize: 11.5, color: 'var(--text-muted)' }}>
                        ↑ Lướt lên / xuống để xem tiếp ({photos.length} ảnh 24h) ↓
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div style={{ flex: 1, overflowY: 'auto', padding: '6px 16px 32px', display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 480, width: '100%', margin: '0 auto' }}>
          <div className="card-box" style={{ borderColor: 'rgba(34,211,238,0.35)' }}>
            <span style={{ fontSize: 10.5, color: 'var(--text-muted)', fontWeight: 700, letterSpacing: 1 }}>USERNAME CỦA BẠN</span>
            <strong style={{ fontSize: 20, color: 'var(--cyan)' }}>@{profile?.username ?? '...'}</strong>
            <span style={{ fontSize: 12, color: 'var(--text-2)' }}>Đưa username này cho bạn bè dùng Android hoặc iPhone để kết nối chung bản đồ.</span>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="field-input"
              placeholder="Nhập @username để kết bạn..."
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
            />
            <button className="btn-primary" style={{ width: 84 }} onClick={handleAdd} disabled={busy}>
              Thêm
            </button>
          </div>

          {feedback && <div style={{ color: 'var(--cyan)', fontSize: 12.5, fontWeight: 600 }}>{feedback}</div>}

          {incoming.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Lời mời kết bạn ({incoming.length})
              </span>
              {incoming.map((req) => (
                <div key={req.requester_id} className="card-box" style={{ flexDirection: 'row', alignItems: 'center', padding: 12 }}>
                  <div style={{ flex: 1 }}>
                    <strong>{req.display_name}</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>@{req.username}</div>
                  </div>
                  <button
                    className="btn-primary"
                    style={{ width: 'auto', height: 34, padding: '0 14px', fontSize: 12, background: 'var(--emerald)' }}
                    onClick={async () => {
                      await acceptFriendRequest(req.requester_id);
                      await onRefresh();
                    }}
                  >
                    Chấp nhận
                  </button>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              Vòng tròn thân thiết ({friends.length})
            </span>
            {friends.map((f) => {
              const live = peerMap.get(f.friend_id);
              const nextPriv = PRIV_ORDER[(PRIV_ORDER.indexOf(f.custom_privacy) + 1) % PRIV_ORDER.length];
              return (
                <div key={f.friend_id} className="card-box" style={{ flexDirection: 'row', alignItems: 'center', padding: 12, gap: 8 }}>
                  <div
                    style={{ flex: 1, cursor: live ? 'pointer' : 'default' }}
                    onClick={() => {
                      if (live) { onClose(); onLocateFriend(f.friend_id); }
                    }}
                  >
                    <strong style={{ fontSize: 14 }}>{f.display_name} <span style={{ color: 'var(--text-muted)', fontWeight: 500, fontSize: 12 }}>@{f.username}</span></strong>
                    <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 2 }}>
                      {live
                        ? `${live.effective_privacy.toUpperCase()} · ${live.speed_kmh != null ? `${Math.round(live.speed_kmh)} km/h` : 'Ẩn tốc độ'}`
                        : 'Chưa có vị trí gần đây'}
                    </div>
                  </div>
                  <button
                    className="mode-pill"
                    style={{ padding: '5px 9px', fontSize: 11, color: 'var(--cyan)' }}
                    onClick={async () => {
                      await setFriendPrivacy(myId, f.friend_id, nextPriv);
                      await onRefresh();
                    }}
                  >
                    {PRIV_LBL[f.custom_privacy]}
                  </button>
                  <button
                    className="close-btn"
                    style={{ width: 28, height: 28, color: 'var(--red)' }}
                    onClick={async () => {
                      await removeFriend(f.friend_id);
                      await onRefresh();
                    }}
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
