import { useEffect, useRef, useState } from 'react';
import { publishGeoPhotoFromCanvas } from '../api';
import type { GeoPhotoItem, LiveTelemetry } from '../types';

interface Props {
  open: boolean;
  userId: string;
  telemetry: LiveTelemetry | null;
  tripRoomId?: string | null;
  onClose: () => void;
  onPublished: (photo: GeoPhotoItem) => void;
}

export function CameraModal({ open, userId, telemetry, tripRoomId, onClose, onPublished }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [showTelemetry, setShowTelemetry] = useState(true);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraFallback, setCameraFallback] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setCameraReady(false);
      setError(null);
      return;
    }

    let cancelled = false;
    async function startStream() {
      setCameraReady(false);
      setCameraFallback(false);
      setError(null);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraFallback(true);
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraReady(true);
        }
      } catch {
        if (!cancelled) setCameraFallback(true);
      }
    }

    startStream();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [open, facing]);

  if (!open) return null;

  const speedKmh = telemetry?.speedKmh ?? 0;
  const nowStr = new Date().toTimeString().slice(0, 5);
  const wmText = `${speedKmh < 3 ? '0 km/h · Đang dừng' : `${speedKmh} km/h`} · ${nowStr}`;

  const uploadFromCanvas = async (canvas: HTMLCanvasElement) => {
    if (!telemetry) {
      setError('Chưa bắt được GPS thật của bạn (hãy bật quyền Vị trí trên Safari/điện thoại rồi thử lại).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await publishGeoPhotoFromCanvas({
        userId,
        canvas,
        lat: telemetry.lat,
        lng: telemetry.lng,
        speedKmh,
        showTelemetry,
        tripRoomId,
      });
      onPublished(created);
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Không gửi được ảnh.');
    } finally {
      setBusy(false);
    }
  };

  const handleSnapLive = async () => {
    if (!videoRef.current || busy) return;
    const v = videoRef.current;
    const canvas = document.createElement('canvas');
    const size = Math.min(v.videoWidth || 720, v.videoHeight || 720);
    canvas.width = size;
    canvas.height = size;
    const sx = ((v.videoWidth || size) - size) / 2;
    const sy = ((v.videoHeight || size) - size) / 2;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(v, sx, sy, size, size, 0, 0, size, size);
    await uploadFromCanvas(canvas);
  };

  const handleFallbackFile = async (file: File | undefined) => {
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = async () => {
      const size = Math.min(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const sx = (img.width - size) / 2;
      const sy = (img.height - size) / 2;
      canvas.getContext('2d')!.drawImage(img, sx, sy, size, size, 0, 0, size, size);
      URL.revokeObjectURL(url);
      await uploadFromCanvas(canvas);
    };
    img.src = url;
  };

  return (
    <div className="modal-full" style={{ padding: 'calc(env(safe-area-inset-top, 10px) + 8px) 16px calc(env(safe-area-inset-bottom, 10px) + 18px)', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button className="mode-pill" onClick={onClose} disabled={busy}>✕ Đóng</button>
        <button
          className="mode-pill"
          style={showTelemetry ? { borderColor: 'var(--cyan)', color: 'var(--cyan)' } : undefined}
          onClick={() => setShowTelemetry((v) => !v)}
        >
          🏷️ Telemetry: {showTelemetry ? 'BẬT' : 'TẮT'}
        </button>
      </div>

      {speedKmh > 15 && (
        <div style={{ background: 'rgba(255,107,44,0.2)', border: '1px solid rgba(255,107,44,0.55)', borderRadius: 12, padding: '8px 12px', fontSize: 11.5, color: '#ffc1a6', textAlign: 'center' }}>
          ⚠️ Đang di chuyển ({speedKmh} km/h) — Chỉ chụp khi là hành khách
        </div>
      )}

      <div style={{ position: 'relative', flex: 1, borderRadius: 28, overflow: 'hidden', background: '#0d111a', border: '1px solid var(--border-strong)', display: 'grid', placeItems: 'center' }}>
        {cameraFallback ? (
          <div style={{ textAlign: 'center', padding: 24, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
            <div style={{ fontSize: 38 }}>📷</div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>Mở Camera gốc iPhone / Trình duyệt</div>
            <div style={{ color: 'var(--text-2)', fontSize: 12.5, lineHeight: 1.5 }}>
              Safari yêu cầu HTTPS (như link Vercel) để hiện camera trực tiếp. Bạn vẫn có thể bấm nút dưới để mở thẳng Camera chụp ngay!
            </div>
            <button className="btn-primary" style={{ maxWidth: 240 }} onClick={() => fileInputRef.current?.click()} disabled={busy}>
              {busy ? 'Đang gửi ảnh...' : '📸 Mở Camera chụp ngay'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              style={{ display: 'none' }}
              onChange={(e) => handleFallbackFile(e.target.files?.[0])}
            />
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
            {showTelemetry && <div className="wm-pill">{wmText}</div>}
            <button
              className="icon-circle"
              style={{ position: 'absolute', right: 12, bottom: 12 }}
              onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
              title="Đổi camera"
            >
              🔄
            </button>
          </>
        )}
      </div>

      {error && <div className="err-text" style={{ textAlign: 'center' }}>{error}</div>}

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
        <div style={{ color: telemetry ? 'var(--cyan)' : 'var(--orange)', fontSize: 12, fontWeight: 700 }}>
          {busy
            ? 'Đang nén & ghim lên Map + Widget bạn bè...'
            : !telemetry
              ? '⏳ Đang chờ khóa tọa độ GPS thật của bạn...'
              : `Chụp 1 chạm · Ghim tại vị trí thật (±${Math.round(telemetry.accuracyM ?? 0)}m)`}
        </div>
        {!cameraFallback && (
          <button
            className="shutter-btn"
            style={{ transform: 'none', width: 72, height: 72 }}
            onClick={handleSnapLive}
            disabled={!cameraReady || !telemetry || busy}
          >
            <div className="shutter-inner" style={{ width: 54, height: 54 }} />
          </button>
        )}
      </div>
    </div>
  );
}
