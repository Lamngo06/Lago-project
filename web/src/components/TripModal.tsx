import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { createTripRoom, joinTripRoom, leaveOrEndTrip, setTripSweep } from '../api';
import type { ActiveTripState } from '../types';

interface Props {
  open: boolean;
  myId: string;
  activeTrip: ActiveTripState | null;
  initialJoinCode?: string | null;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onOpenDestinationPicker?: () => void;
  onRouteToDestination?: () => void;
  onToast: (msg: string) => void;
}

export function TripModal({
  open,
  myId,
  activeTrip,
  initialJoinCode,
  onClose,
  onChanged,
  onOpenDestinationPicker,
  onRouteToDestination,
  onToast,
}: Props) {
  const [tab, setTab] = useState<'create' | 'join'>(initialJoinCode ? 'join' : 'create');
  const [title, setTitle] = useState('');
  const [alertM, setAlertM] = useState(2000);
  const [joinCode, setJoinCode] = useState(initialJoinCode || '');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialJoinCode && !activeTrip) {
      setTab('join');
      setJoinCode(initialJoinCode);
    }
  }, [initialJoinCode, activeTrip]);

  useEffect(() => {
    if (!activeTrip) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(`lago://trip/${activeTrip.room.room_code}`, { width: 160, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [activeTrip?.room.room_code]);

  if (!open) return null;

  const isHost = activeTrip?.room.host_id === myId;

  const handleCreate = async () => {
    setBusy(true);
    setError(null);
    try {
      const room = await createTripRoom(title || 'Chuyến đi cuối tuần', alertM);
      await onChanged();
      onToast(`🏍️ Đã tạo phòng đoàn PIN ${room.room_code}!`);
      setTitle('');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Lỗi tạo phòng.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async () => {
    setBusy(true);
    setError(null);
    try {
      const room = await joinTripRoom(joinCode);
      await onChanged();
      onToast(`🏍️ Đã vào đoàn "${room.title}"!`);
      setJoinCode('');
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Không tìm thấy mã phòng.');
    } finally {
      setBusy(false);
    }
  };

  const handleEndOrLeave = async (endAll: boolean) => {
    if (!activeTrip) return;
    setBusy(true);
    try {
      await leaveOrEndTrip(activeTrip.room.id, endAll);
      await onChanged();
      onToast(endAll ? '🏁 Đã kết thúc & giải tán đoàn!' : '🚪 Bạn đã rời đoàn.');
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Lỗi kết thúc.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop bottom" onClick={onClose}>
      <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong style={{ fontSize: 16.5 }}>
              {activeTrip ? `🏍️ ${activeTrip.room.title}` : 'Chế độ Chuyến đi / Lập đoàn'}
            </strong>
            <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 2 }}>
              {activeTrip
                ? `${activeTrip.members.length} thành viên · Tự giải tán sau 24h`
                : 'Lập đoàn tạm thời bằng mã PIN 6 số / QR · Chơi chung Android & iPhone'}
            </div>
          </div>
          <button className="close-btn" onClick={onClose}>✕</button>
        </div>

        {error && <div className="err-text">{error}</div>}

        {activeTrip ? (
          <>
            <div className="card-box" style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderColor: 'rgba(255,107,44,0.4)' }}>
              {qrDataUrl && <img src={qrDataUrl} alt="QR" style={{ width: 110, height: 110, borderRadius: 12, background: '#fff', padding: 4 }} />}
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 700, letterSpacing: 1 }}>MÃ PHÒNG 6 KÝ TỰ</div>
                <div className="mono" style={{ fontSize: 26, fontWeight: 800, color: 'var(--orange)', letterSpacing: 3 }}>
                  {activeTrip.room.room_code}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 4 }}>
                  Cảnh báo tách đoàn: &gt; {(activeTrip.room.separation_alert_m / 1000).toFixed(1)} km
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                className="wp-chip"
                style={{ flex: 1, borderColor: 'var(--cyan)', color: 'var(--cyan)' }}
                onClick={async () => {
                  const link = `${window.location.origin}/?trip=${activeTrip.room.room_code}`;
                  try {
                    await navigator.clipboard.writeText(link);
                    onToast('📋 Đã copy link vào đoàn! Dán thẳng vào nhóm Zalo.');
                  } catch {
                    onToast(`Link mời: ${link}`);
                  }
                }}
              >
                📋 Copy link mời (Zalo)
              </button>
              {isHost && onOpenDestinationPicker && (
                <button
                  className="wp-chip"
                  style={{ borderColor: 'var(--orange)', color: 'var(--orange)' }}
                  onClick={() => { onClose(); onOpenDestinationPicker(); }}
                >
                  📍 Tập kết
                </button>
              )}
            </div>

            {activeTrip.room.destination && (
              <div className="card-box" style={{ flexDirection: 'row', alignItems: 'center', padding: 10, borderColor: 'rgba(255,107,44,0.45)' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 10, color: 'var(--orange)', fontWeight: 800 }}>📍 ĐIỂM TẬP KẾT CHUNG</div>
                  <strong style={{ fontSize: 13 }}>{activeTrip.room.destination.name}</strong>
                </div>
                {onRouteToDestination && (
                  <button
                    className="wp-chip"
                    style={{ borderColor: 'var(--emerald)', color: '#34D399' }}
                    onClick={() => { onClose(); onRouteToDestination(); }}
                  >
                    🧭 Dò đường
                  </button>
                )}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {activeTrip.members.map((m) => (
                <div key={m.user_id} className="card-box" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', gap: 8 }}>
                  <div style={{ flex: 1 }}>
                    <span>
                      {m.role === 'host' ? '👑 Dẫn đoàn · ' : m.role === 'sweep' ? '🛡️ Chốt đoàn · ' : '🏍️ '}
                      <strong>{m.display_name}</strong>
                    </span>
                    {m.sos_active && (
                      <div style={{ fontSize: 11, color: 'var(--red)', fontWeight: 700 }}>
                        🆘 {m.sos_note || 'Cần hỗ trợ!'}
                      </div>
                    )}
                  </div>
                  {isHost && m.role !== 'host' && m.role !== 'sweep' && (
                    <button
                      className="wp-chip"
                      style={{ padding: '4px 8px', fontSize: 10.5 }}
                      onClick={async () => {
                        await setTripSweep(activeTrip.room.id, m.user_id);
                        await onChanged();
                        onToast(`🛡️ Đã chỉ định ${m.display_name} làm Chốt đoàn!`);
                      }}
                    >
                      Chốt đoàn
                    </button>
                  )}
                  <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>@{m.username}</span>
                </div>
              ))}
            </div>

            <button className="btn-danger" onClick={() => handleEndOrLeave(isHost)} disabled={busy}>
              {isHost ? '🏁 Kết thúc chuyến đi & Giải tán đoàn' : '🚪 Rời khỏi đoàn'}
            </button>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 6, background: 'var(--bg-card)', padding: 4, borderRadius: 14 }}>
              <button
                onClick={() => setTab('create')}
                style={{ flex: 1, padding: 9, border: 'none', borderRadius: 10, background: tab === 'create' ? 'rgba(255,107,44,0.22)' : 'transparent', color: tab === 'create' ? 'var(--orange)' : 'var(--text-2)', fontWeight: 700, cursor: 'pointer' }}
              >
                Tạo chuyến đi
              </button>
              <button
                onClick={() => setTab('join')}
                style={{ flex: 1, padding: 9, border: 'none', borderRadius: 10, background: tab === 'join' ? 'rgba(255,107,44,0.22)' : 'transparent', color: tab === 'join' ? 'var(--orange)' : 'var(--text-2)', fontWeight: 700, cursor: 'pointer' }}
              >
                Vào bằng mã PIN
              </button>
            </div>

            {tab === 'create' ? (
              <>
                <input
                  className="field-input"
                  placeholder="Tên chuyến đi (vd: Tour Cần Giờ...)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  {[1000, 2000, 5000].map((m) => (
                    <button
                      key={m}
                      className="wp-chip"
                      style={{ flex: 1, borderColor: alertM === m ? 'var(--orange)' : 'var(--border)', color: alertM === m ? 'var(--orange)' : 'var(--text-2)' }}
                      onClick={() => setAlertM(m)}
                    >
                      &gt; {m / 1000} km
                    </button>
                  ))}
                </div>
                <button className="btn-primary orange" onClick={handleCreate} disabled={busy}>
                  {busy ? 'Đang tạo...' : '🚀 Tạo phòng & Sinh mã QR'}
                </button>
              </>
            ) : (
              <>
                <input
                  className="field-input mono"
                  style={{ textAlign: 'center', fontSize: 18, letterSpacing: 3 }}
                  placeholder="MÃ 6 KÝ TỰ (VD: LG842K)"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                />
                <button className="btn-primary orange" onClick={handleJoin} disabled={busy}>
                  {busy ? 'Đang vào đoàn...' : 'Vào đoàn ngay'}
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
