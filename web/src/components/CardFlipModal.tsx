import { useEffect, useRef, useState } from 'react';
import { formatTimeAgo, haversineKm, togglePhotoReaction } from '../api';
import type { GeoPhotoItem, LiveTelemetry } from '../types';

interface Props {
  photos: GeoPhotoItem[];
  selfTelemetry: LiveTelemetry | null;
  onClose: () => void;
  onFocusMap: (photo: GeoPhotoItem) => void;
  onReactionsUpdated: (photoId: string, reactions: Record<string, number>) => void;
  onReactNotify: (photo: GeoPhotoItem, emoji: string) => void;
}

const EMOJIS = ['🔥', '❤️', '⚠️', '👀'];

export function CardFlipModal({
  photos,
  selfTelemetry,
  onClose,
  onFocusMap,
  onReactionsUpdated,
  onReactNotify,
}: Props) {
  const [index, setIndex] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startXRef = useRef(0);

  useEffect(() => {
    setIndex(0);
    setDragX(0);
  }, [photos[0]?.id]);

  if (photos.length === 0) return null;

  const safeIdx = index % photos.length;
  const active = photos[safeIdx];
  const next = photos.length > 1 ? photos[(safeIdx + 1) % photos.length] : null;
  const third = photos.length > 2 ? photos[(safeIdx + 2) % photos.length] : null;

  const dist = selfTelemetry
    ? haversineKm(selfTelemetry.lat, selfTelemetry.lng, active.lat, active.lng)
    : null;
  const timeStr = new Date(active.created_at).toTimeString().slice(0, 5);
  const wm = [
    active.speed_at_capture != null
      ? active.speed_at_capture < 3
        ? '0 km/h · Đang dừng'
        : `${Math.round(active.speed_at_capture)} km/h`
      : null,
    active.location_name,
    timeStr,
  ]
    .filter(Boolean)
    .join(' · ');

  const onPointerDown = (e: React.PointerEvent) => {
    if (photos.length <= 1) return;
    setDragging(true);
    startXRef.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    setDragX(e.clientX - startXRef.current);
  };

  const onPointerUp = () => {
    if (!dragging) return;
    setDragging(false);
    if (dragX < -55) {
      setIndex((i) => (i + 1) % photos.length);
    } else if (dragX > 55) {
      setIndex((i) => (i - 1 + photos.length) % photos.length);
    }
    setDragX(0);
  };

  const handleReact = async (emoji: string) => {
    try {
      const updated = await togglePhotoReaction(active.id, emoji);
      onReactionsUpdated(active.id, updated);
      onReactNotify(active, emoji);
    } catch {
      // Ignore
    }
  };

  const reactsText = Object.entries(active.reactions || {})
    .filter(([, c]) => c > 0)
    .map(([e, c]) => `${e} ${c}`)
    .join('  ');

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="center-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 38, height: 38, borderRadius: '50%', background: 'var(--cyan)', color: '#06080d', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 13 }}>
            {(active.sender_name || '?').slice(0, 2).toUpperCase()}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <strong style={{ fontSize: 14.5 }}>{active.sender_name}</strong>
              {photos.length > 1 && (
                <span style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--cyan)', background: 'rgba(34,211,238,0.16)', border: '1px solid rgba(34,211,238,0.45)', borderRadius: 99, padding: '1px 7px' }}>
                  {safeIdx + 1} / {photos.length}
                </span>
              )}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-2)' }}>
              {formatTimeAgo(active.created_at)}
              {dist != null ? ` · Cách ${dist.toFixed(1)} km` : ''} · Ghim 24h
            </div>
          </div>
          <button
            className="mode-pill"
            style={{ padding: '6px 10px', fontSize: 11.5, color: 'var(--cyan)' }}
            onClick={() => onFocusMap(active)}
          >
            ⌖ Vị trí
          </button>
          <button className="close-btn" onClick={onClose}>✕</button>
        </div>

        {/* Pure Touch Swipe Card Deck */}
        <div className="deck-stage">
          {third && (
            <div className="deck-card third">
              <img src={third.thumb_url} alt="" />
            </div>
          )}
          {next && (
            <div className="deck-card second">
              <img src={next.image_url} alt="" />
            </div>
          )}
          <div
            className="deck-card"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            style={{
              transform: `translateX(${dragX}px) rotate(${dragX * 0.045}deg)`,
              transition: dragging ? 'none' : 'transform 0.2s ease',
              cursor: photos.length > 1 ? 'grab' : 'default',
            }}
          >
            <img src={active.image_url} alt="Geo-Photo" />
            {active.show_telemetry && wm && <div className="wm-pill">{wm}</div>}
          </div>
        </div>

        {photos.length > 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <div className="dots-row">
              {photos.slice(0, 10).map((p, i) => (
                <div key={p.id} className={`dot-ind${i === safeIdx ? ' active' : ''}`} />
              ))}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>← Vuốt trái/phải để lật thẻ →</div>
          </div>
        )}

        <div className="emoji-row">
          <div className="emoji-strip">
            {EMOJIS.map((em) => (
              <button key={em} className="emoji-btn" onClick={() => handleReact(em)}>
                {em}
              </button>
            ))}
          </div>
          {reactsText && <span style={{ fontSize: 12.5, color: 'var(--text-2)', fontWeight: 700 }}>{reactsText}</span>}
        </div>
      </div>
    </div>
  );
}
