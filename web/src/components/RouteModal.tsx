import { useState } from 'react';
import { searchVietnamPlaces } from '../api';
import type { PlaceSearchResult } from '../types';

interface Props {
  open: boolean;
  isConvoyHost: boolean;
  onClose: () => void;
  onRouteToPlace: (place: PlaceSearchResult) => void;
  onSetConvoyDestination?: (place: PlaceSearchResult) => void;
}

const PRESETS: PlaceSearchResult[] = [
  { id: 'q1', name: 'Quảng trường Lâm Viên (Đà Lạt)', subtitle: 'TP. Đà Lạt, Lâm Đồng', lat: 11.9404, lng: 108.4453 },
  { id: 'q2', name: 'Biển Cần Giờ', subtitle: 'Huyện Cần Giờ, TP.HCM', lat: 10.4095, lng: 106.9577 },
  { id: 'q3', name: 'Bãi Sau Vũng Tàu', subtitle: 'TP. Vũng Tàu, BR-VT', lat: 10.3372, lng: 107.0928 },
  { id: 'q4', name: 'Đèo Bảo Lộc', subtitle: 'Đạ Huoai, Lâm Đồng', lat: 11.4547, lng: 107.7219 },
];

export function RouteModal({ open, isConvoyHost, onClose, onRouteToPlace, onSetConvoyDestination }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleSearch = async () => {
    if (query.trim().length < 2) return;
    setBusy(true);
    try {
      setResults(await searchVietnamPlaces(query));
    } finally {
      setBusy(false);
    }
  };

  const list = results.length > 0 ? results : PRESETS;

  return (
    <div className="modal-backdrop bottom" onClick={onClose}>
      <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 16.5 }}>🧭 Dò đường &amp; Điểm tập kết</strong>
          <button className="close-btn" onClick={onClose}>✕</button>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <input
            className="field-input"
            placeholder="Tìm địa điểm VN (vd: Đà Lạt, Cần Giờ...)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }}
          />
          <button className="btn-primary" style={{ width: 78 }} onClick={handleSearch} disabled={busy}>
            {busy ? '...' : 'Tìm'}
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {list.map((place) => (
            <div key={place.id} className="card-box" style={{ padding: 12, gap: 8 }}>
              <div>
                <strong style={{ fontSize: 14 }}>{place.name}</strong>
                <div style={{ fontSize: 11.5, color: 'var(--text-2)' }}>{place.subtitle}</div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="wp-chip"
                  style={{ flex: 1, borderColor: 'var(--emerald)', color: '#34D399' }}
                  onClick={() => { onRouteToPlace(place); onClose(); }}
                >
                  🧭 Dò đường
                </button>
                {isConvoyHost && onSetConvoyDestination && (
                  <button
                    className="wp-chip"
                    style={{ flex: 1, borderColor: 'var(--orange)', color: 'var(--orange)' }}
                    onClick={() => { onSetConvoyDestination(place); onClose(); }}
                  >
                    📍 Điểm tập kết
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
