import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel, Session } from '@supabase/supabase-js';
import {
  clusterGeoPhotos,
  computeConvoySpreadKm,
  createMyProfile,
  dropTripWaypoint,
  fetchDrivingRoute,
  fetchMyActiveTrip,
  fetchRecentBreadcrumbs,
  fetchVisibleGeoPhotos,
  fetchVisiblePeers,
  formatError,
  getMyProfile,
  haversineKm,
  isSupabaseConfigured,
  listFriendsAndRequests,
  setTripDestination,
  shouldRecordTrailPoint,
  supabase,
  syncMyLocation,
  toggleTripSos,
  updateMyPrivacy,
} from './api';
import { CameraModal } from './components/CameraModal';
import { CardFlipModal } from './components/CardFlipModal';
import { DarkMap, type DarkMapHandle } from './components/DarkMap';
import { LocketFriendsModal } from './components/LocketFriendsModal';
import { MoreModal } from './components/MoreModal';
import { RecapModal } from './components/RecapModal';
import { RouteModal } from './components/RouteModal';
import { TripModal } from './components/TripModal';
import type {
  ActiveNavigationRoute,
  ActiveTripState,
  FriendItem,
  GeoPhotoItem,
  IncomingFriendRequest,
  LiveTelemetry,
  PlaceSearchResult,
  PrivacyMode,
  UserProfile,
  VisiblePeerLocation,
  WaypointType,
} from './types';

const PRIVACY_META: Record<PrivacyMode, { icon: string; title: string; dot: string }> = {
  live: { icon: '🟢', title: 'Live · Chính xác', dot: '#10B981' },
  blurred: { icon: '🟣', title: 'Blurred · ~750m', dot: '#A855F7' },
  frozen: { icon: '🧊', title: 'Frozen · Đóng băng', dot: '#38BDF8' },
  sleeping: { icon: '💤', title: 'Sleep · Ngắt GPS', dot: '#64748B' },
};

const QUICK_WP: Array<{ type: WaypointType; label: string }> = [
  { type: 'fuel', label: '⛽ Trạm xăng' },
  { type: 'rest', label: '☕ Quán nghỉ' },
  { type: 'hazard', label: '⚠️ Đường xấu' },
  { type: 'traffic', label: '🚦 Kẹt xe' },
];

export function App() {
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  // Auth / Profile inputs
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Live App State
  const [privacy, setPrivacy] = useState<PrivacyMode>('live');
  const [telemetry, setTelemetry] = useState<LiveTelemetry | null>(null);
  const [battery, setBattery] = useState<number | null>(null);
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [incoming, setIncoming] = useState<IncomingFriendRequest[]>([]);
  const [peers, setPeers] = useState<VisiblePeerLocation[]>([]);
  const [geoPhotos, setGeoPhotos] = useState<GeoPhotoItem[]>([]);
  const [activeTrip, setActiveTrip] = useState<ActiveTripState | null>(null);
  const [trailsByUser, setTrailsByUser] = useState<Record<string, [number, number][]>>({});
  const [selfTrail, setSelfTrail] = useState<[number, number][]>([]);
  const [incomingEmoji, setIncomingEmoji] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Modals
  const [selectedPeer, setSelectedPeer] = useState<VisiblePeerLocation | null>(null);
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [tripOpen, setTripOpen] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [routeOpen, setRouteOpen] = useState(false);
  const [activeRoute, setActiveRoute] = useState<ActiveNavigationRoute | null>(null);
  const [wakeLockOn, setWakeLockOn] = useState(false);
  const [urlTripCode, setUrlTripCode] = useState<string | null>(() => {
    const code = new URLSearchParams(window.location.search).get('trip');
    return code ? code.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) : null;
  });

  const mapRef = useRef<DarkMapHandle>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const lastSpeedRef = useRef(0);
  const lastSyncRef = useRef(0);
  const lastBroadcastRef = useRef(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  // 1. Auth session bootstrap
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthReady(true);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_ev, next) => {
      setSession(next);
      if (!next) {
        setProfile(null);
        setPeers([]);
        setGeoPhotos([]);
        setActiveTrip(null);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // 2. Load profile
  useEffect(() => {
    if (!session?.user?.id) return;
    getMyProfile(session.user.id)
      .then((p) => {
        setProfile(p);
        if (p) setPrivacy(p.privacy_mode);
      })
      .catch(() => {});
  }, [session?.user?.id]);

  // Auto-open Trip Join modal if user clicked a Zalo invite link `/?trip=LG842K`
  useEffect(() => {
    if (session && profile && urlTripCode && !activeTrip) {
      setTripOpen(true);
    }
  }, [session, profile, urlTripCode, activeTrip]);

  // Toggle Screen Wake Lock (keeps iPhone Safari awake on handlebar mounts!)
  const toggleWakeLock = async () => {
    if (wakeLockOn) {
      await wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
      setWakeLockOn(false);
      showToast('Đã tắt giữ sáng màn hình');
      return;
    }
    try {
      const navWL = navigator as Navigator & {
        wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (!navWL.wakeLock) {
        showToast('Trình duyệt không hỗ trợ Wake Lock (hãy giữ màn hình sáng thủ công).');
        return;
      }
      wakeLockRef.current = await navWL.wakeLock.request('screen');
      setWakeLockOn(true);
      showToast('☀️ Đang giữ sáng màn hình (Chế độ gắn ghi-đông iPhone)!');
    } catch {
      showToast('Không thể bật giữ sáng màn hình.');
    }
  };

  // 3. Browser Battery (where supported) & GPS watchPosition with EMA + Anti-Drift Trail Filter
  useEffect(() => {
    const navAny = navigator as Navigator & { getBattery?: () => Promise<{ level: number }> };
    navAny.getBattery?.().then((b) => setBattery(Math.round(b.level * 100))).catch(() => {});

    if (!navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const rawMs = pos.coords.speed != null && pos.coords.speed >= 0 ? pos.coords.speed : 0;
        const rawKmh = rawMs * 3.6;
        const smoothed = 0.35 * rawKmh + 0.65 * lastSpeedRef.current;
        const finalSpeed = smoothed < 3 ? 0 : Math.round(smoothed);
        lastSpeedRef.current = finalSpeed;

        const next: LiveTelemetry = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          speedKmh: finalSpeed,
          heading: finalSpeed >= 3 ? pos.coords.heading : null,
          activityType: finalSpeed < 3 ? 'still' : finalSpeed < 12 ? 'walking' : 'riding',
          isHighSpeed: finalSpeed > 60,
          accuracyM: pos.coords.accuracy,
          updatedAt: pos.timestamp || Date.now(),
        };
        setTelemetry(next);

        setSelfTrail((prev) => {
          const last = prev.length > 0 ? { lng: prev[prev.length - 1][0], lat: prev[prev.length - 1][1] } : null;
          if (
            !shouldRecordTrailPoint(last, {
              lat: next.lat,
              lng: next.lng,
              speedKmh: next.speedKmh,
              accuracyM: next.accuracyM,
            })
          ) {
            return prev;
          }
          const pt: [number, number] = [next.lng, next.lat];
          return [...prev, pt].slice(-150);
        });
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  // 4. Refresh circle data
  const refreshAll = useCallback(async () => {
    const uid = session?.user?.id;
    if (!uid || !isSupabaseConfigured) return;
    try {
      const [{ friends: fl, incoming: inc }, pList, photos, trip, crumbs] = await Promise.all([
        listFriendsAndRequests(uid),
        fetchVisiblePeers(),
        fetchVisibleGeoPhotos(),
        fetchMyActiveTrip(),
        fetchRecentBreadcrumbs(2),
      ]);
      setFriends(fl);
      setIncoming(inc);
      setPeers(pList);
      setGeoPhotos(photos);
      setActiveTrip(trip);

      const grouped: Record<string, [number, number][]> = {};
      for (const row of crumbs) {
        if (!grouped[row.user_id]) grouped[row.user_id] = [];
        grouped[row.user_id].push([row.lng, row.lat]);
      }
      setTrailsByUser(grouped);
    } catch {
      // Retry on next poll
    }
  }, [session?.user?.id]);

  useEffect(() => {
    if (!session?.user?.id || !profile) return;
    refreshAll();
    const timer = setInterval(refreshAll, 10_000);
    return () => clearInterval(timer);
  }, [session?.user?.id, profile, refreshAll]);

  // 5. Shared Realtime Broadcast channel with Android Native App!
  useEffect(() => {
    if (!session?.user?.id || !profile || !supabase) return;
    const myId = session.user.id;
    const ch = supabase.channel('lago:live:broadcast', { config: { broadcast: { self: false } } });

    ch.on('broadcast', { event: 'location_ping' }, ({ payload }) => {
      if (!payload) return;
      setPeers((prev) =>
        prev.map((p) =>
          p.user_id === payload.user_id && p.effective_privacy === 'live'
            ? {
                ...p,
                lat: payload.lat,
                lng: payload.lng,
                speed_kmh: payload.speed_kmh,
                heading: payload.heading,
                battery_level: payload.battery_level,
                updated_at: payload.updated_at,
              }
            : p
        )
      );
    })
      .on('broadcast', { event: 'new_geo_photo' }, () => refreshAll())
      .on('broadcast', { event: 'trip_update' }, () => refreshAll())
      .on('broadcast', { event: 'emoji_ping' }, ({ payload }) => {
        if (payload?.to_user_id === myId) {
          setIncomingEmoji(`${payload.emoji} ${payload.from_name} vừa thả cảm xúc cho bạn!`);
          setTimeout(() => setIncomingEmoji(null), 3500);
        }
      })
      .subscribe();

    channelRef.current = ch;
    return () => {
      channelRef.current = null;
      supabase?.removeChannel(ch);
    };
  }, [session?.user?.id, profile, refreshAll]);

  // 6. Upload GPS to Supabase (Cold 15s + Hot 3s Broadcast)
  useEffect(() => {
    if (!session?.user?.id || !profile || !telemetry || privacy === 'sleeping') return;
    const now = Date.now();

    const hasRestricted = friends.some((f) => f.custom_privacy === 'blurred' || f.custom_privacy === 'frozen');
    if (privacy === 'live' && !hasRestricted && channelRef.current && now - lastBroadcastRef.current >= 3000) {
      lastBroadcastRef.current = now;
      channelRef.current.send({
        type: 'broadcast',
        event: 'location_ping',
        payload: {
          user_id: session.user.id,
          lat: telemetry.lat,
          lng: telemetry.lng,
          speed_kmh: telemetry.speedKmh,
          heading: telemetry.heading,
          activity_type: telemetry.activityType,
          battery_level: battery,
          is_charging: false,
          updated_at: new Date(telemetry.updatedAt).toISOString(),
        },
      });
    }

    if (now - lastSyncRef.current >= 15_000) {
      lastSyncRef.current = now;
      syncMyLocation(telemetry, battery, false).catch(() => {});
    }
  }, [session?.user?.id, profile, telemetry, battery, privacy, friends]);

  // 5m clustered photo stacks & Convoy spread / SOS state
  const photoClusters = useMemo(() => clusterGeoPhotos(geoPhotos, 5), [geoPhotos]);
  const selectedClusterPhotos = useMemo(() => {
    if (!selectedClusterId) return [];
    return photoClusters.find((c) => c.id === selectedClusterId)?.photos ?? [];
  }, [photoClusters, selectedClusterId]);

  const convoySpreadKm = useMemo(
    () => computeConvoySpreadKm(activeTrip, session?.user?.id ?? null, telemetry, peers),
    [activeTrip, session?.user?.id, telemetry, peers]
  );
  const sosMembers = useMemo(
    () => (activeTrip?.members ?? []).filter((m) => m.sos_active),
    [activeTrip]
  );
  const mySosActive = sosMembers.some((m) => m.user_id === session?.user?.id);

  const startRoute = async (dest: { lat: number; lng: number; name: string }) => {
    if (!telemetry) {
      showToast('Chưa bắt được GPS hiện tại để dò đường.');
      return;
    }
    showToast(`🧭 Đang dò đường tới ${dest.name}...`);
    const route = await fetchDrivingRoute({ lat: telemetry.lat, lng: telemetry.lng }, dest);
    setActiveRoute(route);
    mapRef.current?.flyTo(dest.lng, dest.lat, 13.5);
    showToast(`🧭 ${route.distanceKm.toFixed(1)} km · ~${route.durationMin} phút`);
  };

  const handleSetConvoyDest = async (place: PlaceSearchResult) => {
    if (!activeTrip) return;
    try {
      await setTripDestination(activeTrip.room.id, { name: place.name, lat: place.lat, lng: place.lng });
      channelRef.current?.send({ type: 'broadcast', event: 'trip_update', payload: { room_id: activeTrip.room.id } });
      await refreshAll();
      await startRoute(place);
      showToast(`📍 Đã đặt Điểm tập kết chung: ${place.name}`);
    } catch (e: unknown) {
      showToast(formatError(e));
    }
  };

  const sendEmoji = (toUserId: string, emoji: string) => {
    if (!session?.user?.id || !channelRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'emoji_ping',
      payload: {
        from_user_id: session.user.id,
        from_name: profile?.display_name ?? 'Bạn bè',
        to_user_id: toUserId,
        emoji,
        sent_at: new Date().toISOString(),
      },
    });
  };

  // ---------------- RENDER AUTH / PROFILE ----------------
  if (!authReady) {
    return <div className="auth-screen" style={{ alignItems: 'center' }}>Đang khởi động Lago...</div>;
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="auth-screen">
        <div className="card-box">
          <strong>Thiếu cấu hình web/.env</strong>
          <p style={{ color: 'var(--text-2)', fontSize: 13 }}>
            Hãy điền <code>VITE_SUPABASE_URL</code> và <code>VITE_SUPABASE_ANON_KEY</code> vào file <code>web/.env</code>.
          </p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="auth-screen">
        <div className="brand-head">
          <div className="brand-row"><span className="brand-dot" /><span>LAGO</span></div>
          <p className="brand-sub">Bản đồ thời gian thực · Tốc độ · Geo-Photo (Web &amp; iPhone PWA)</p>
        </div>

        <form
          className="card-box"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!supabase) return;
            setAuthBusy(true);
            setAuthError(null);
            try {
              if (authMode === 'signup') {
                const { error } = await supabase.auth.signUp({ email: email.trim().toLowerCase(), password });
                if (error) throw error;
              } else {
                const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
                if (error) throw error;
              }
            } catch (err: unknown) {
              setAuthError(formatError(err));
            } finally {
              setAuthBusy(false);
            }
          }}
        >
          <strong style={{ fontSize: 17 }}>
            {authMode === 'login' ? 'Đăng nhập vào Lago' : 'Tạo tài khoản mới'}
          </strong>
          <input className="field-input" type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input className="field-input" type="password" placeholder="Mật khẩu (>= 6 ký tự)" value={password} onChange={(e) => setPassword(e.target.value)} required />
          {authError && <div className="err-text">{authError}</div>}
          <button className="btn-primary" type="submit" disabled={authBusy}>
            {authBusy ? 'Đang xử lý...' : authMode === 'login' ? 'Đăng nhập' : 'Đăng ký ngay'}
          </button>
          <button type="button" className="btn-ghost" onClick={() => { setAuthMode((m) => (m === 'login' ? 'signup' : 'login')); setAuthError(null); }}>
            {authMode === 'login' ? 'Chưa có tài khoản? Đăng ký mới' : 'Đã có tài khoản? Đăng nhập'}
          </button>
        </form>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="auth-screen">
        <strong style={{ fontSize: 22 }}>Thiết lập hồ sơ Lago</strong>
        <form
          className="card-box"
          onSubmit={async (e) => {
            e.preventDefault();
            setAuthBusy(true);
            setAuthError(null);
            try {
              const p = await createMyProfile(username, displayName);
              setProfile(p);
            } catch (err: unknown) {
              setAuthError(formatError(err));
            } finally {
              setAuthBusy(false);
            }
          }}
        >
          <input className="field-input" placeholder="Username (vd: minh_anh)" value={username} onChange={(e) => setUsername(e.target.value)} required />
          <input className="field-input" placeholder="Tên hiển thị" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
          {authError && <div className="err-text">{authError}</div>}
          <button className="btn-primary" type="submit" disabled={authBusy}>
            {authBusy ? 'Đang lưu...' : 'Bắt đầu vào bản đồ →'}
          </button>
          <button type="button" className="btn-ghost" onClick={() => supabase?.auth.signOut()}>
            Đăng xuất / Đổi tài khoản
          </button>
        </form>
      </div>
    );
  }

  // ---------------- MAIN LAGO MAP SHELL ----------------
  const pMeta = PRIVACY_META[privacy];
  const speed = telemetry?.speedKmh ?? 0;
  const highSpeed = telemetry?.isHighSpeed ?? false;
  const initials = (profile.display_name || 'B').slice(0, 2).toUpperCase();

  return (
    <div className="app-shell">
      <DarkMap
        ref={mapRef}
        selfInitials={initials}
        selfTelemetry={telemetry}
        selfBattery={battery}
        selfPrivacy={privacy}
        selfTrail={selfTrail}
        peers={peers}
        peerTrails={trailsByUser}
        photoClusters={photoClusters}
        waypoints={activeTrip?.waypoints ?? []}
        activeRoute={activeRoute}
        convoyDestination={activeTrip?.room.destination ?? null}
        onSelectPeer={setSelectedPeer}
        onSelectPhotoCluster={(c) => setSelectedClusterId(c.id)}
        onSelectWaypoint={(wp) => showToast(`📍 ${wp.creator_name} vừa báo điểm nóng tại đây`)}
        onSelectDestination={(dest) => startRoute(dest)}
      />

      {/* Floating HUD & Thumb-Zone UI */}
      <div className="hud-layer">
        <div className="top-hud">
          <button className="mode-pill" onClick={() => setFriendsOpen(true)}>
            <span className="status-dot" style={{ background: pMeta.dot }} />
            <span>@{profile.username} · {peers.length}/{friends.length} online</span>
          </button>
          <div className="top-actions">
            <button className="icon-circle" onClick={() => setRouteOpen(true)} title="Dò đường">
              🧭
            </button>
            <button
              className="icon-circle"
              style={wakeLockOn ? { borderColor: 'var(--orange)', color: 'var(--orange)' } : undefined}
              onClick={toggleWakeLock}
              title="Giữ sáng màn hình (gắn ghi-đông)"
            >
              ☀️
            </button>
            <button
              className="icon-circle"
              onClick={() => {
                if (telemetry) mapRef.current?.flyTo(telemetry.lng, telemetry.lat, 15.5);
                else showToast('Đang dò tín hiệu GPS...');
              }}
              title="Về vị trí tôi"
            >
              ⌖
            </button>
            <button className="icon-circle" onClick={() => setMoreOpen(true)} title="Quyền riêng tư">
              {pMeta.icon}
            </button>
          </div>
        </div>

        {activeRoute && (
          <div className="convoy-banner" style={{ borderColor: 'var(--emerald)', background: 'rgba(6,32,26,0.94)' }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: '#34D399' }}>
                🧭 {activeRoute.distanceKm.toFixed(1)} km · ~{activeRoute.durationMin} phút
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text)' }}>
                Tới {activeRoute.destinationName}
              </div>
            </div>
            <button className="wp-chip" style={{ borderColor: 'var(--border)' }} onClick={() => setActiveRoute(null)}>
              ✕ Tắt
            </button>
          </div>
        )}

        {activeTrip && (
          <button className="convoy-banner" onClick={() => setTripOpen(true)}>
            <span className="convoy-badge">CONVOY</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 800 }}>
                {activeTrip.room.title} · {activeTrip.members.length} xe
                {convoySpreadKm != null ? ` · Dài ${convoySpreadKm.toFixed(1)} km` : ''}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-2)' }}>
                PIN: <strong className="mono">{activeTrip.room.room_code}</strong>
                {activeTrip.room.destination ? ` · 📍 ${activeTrip.room.destination.name}` : ' · Chạm gửi link Zalo / QR'}
              </div>
            </div>
            <span style={{ color: 'var(--orange)', fontSize: 20 }}>›</span>
          </button>
        )}

        {sosMembers.length > 0 && (
          <div className="convoy-banner" style={{ borderColor: 'var(--red)', background: 'rgba(72,10,24,0.95)' }}>
            <div style={{ flex: 1, fontSize: 12, fontWeight: 800, color: '#ffe4e6' }}>
              🆘 {sosMembers[0].display_name}: {sosMembers[0].sos_note || 'Cần hỗ trợ / Kiểm tra xe!'}
            </div>
            {sosMembers[0].user_id !== session.user.id && (
              <button
                className="wp-chip"
                style={{ background: 'var(--emerald)', color: '#06080d', borderColor: 'var(--emerald)' }}
                onClick={() => {
                  const tp = peers.find((p) => p.user_id === sosMembers[0].user_id);
                  if (tp) startRoute({ lat: tp.lat, lng: tp.lng, name: `Hỗ trợ ${tp.display_name}` });
                }}
              >
                🧭 Dò đường
              </button>
            )}
          </div>
        )}

        {incomingEmoji && <div className="emoji-banner">{incomingEmoji}</div>}
        {toast && <div className="toast-pill" onClick={() => setToast(null)}>{toast}</div>}

        <div className="hud-spacer" />

        {activeTrip && (
          <div className="wp-strip">
            <button
              className="wp-chip"
              style={
                mySosActive
                  ? { background: 'var(--red)', borderColor: '#fff', color: '#fff' }
                  : { background: 'rgba(255,46,84,0.2)', borderColor: 'var(--red)' }
              }
              onClick={async () => {
                try {
                  await toggleTripSos(activeTrip.room.id, !mySosActive, !mySosActive ? 'Hỏng xe / Cần hỗ trợ' : undefined);
                  channelRef.current?.send({ type: 'broadcast', event: 'trip_update', payload: { room_id: activeTrip.room.id } });
                  await refreshAll();
                  showToast(!mySosActive ? '🆘 Đã phát cảnh báo hỗ trợ tới toàn đoàn!' : '✅ Đã tắt cảnh báo.');
                } catch (e: unknown) {
                  showToast(formatError(e));
                }
              }}
            >
              {mySosActive ? '✅ Đang SOS (Tắt)' : '🔧 Hỏng xe / Hỗ trợ'}
            </button>
            {QUICK_WP.map((wp) => (
              <button
                key={wp.type}
                className="wp-chip"
                onClick={async () => {
                  if (!telemetry) {
                    showToast('Chưa bắt được GPS thật để ghim điểm nóng.');
                    return;
                  }
                  try {
                    await dropTripWaypoint(activeTrip.room.id, wp.type, telemetry.lat, telemetry.lng);
                    channelRef.current?.send({ type: 'broadcast', event: 'trip_update', payload: { room_id: activeTrip.room.id } });
                    await refreshAll();
                    showToast(`Đã ghim ${wp.label} cho cả đoàn!`);
                  } catch (e: unknown) {
                    showToast(formatError(e));
                  }
                }}
              >
                {wp.label}
              </button>
            ))}
          </div>
        )}

        {/* 24h Clustered Photo Strip */}
        {photoClusters.length > 0 && (
          <div className="photo-strip">
            {photoClusters.slice(0, 12).map((cluster) => {
              const cover = cluster.photos[0];
              const count = cluster.photos.length;
              return (
                <button
                  key={cluster.id}
                  className="strip-slot"
                  onClick={() => setSelectedClusterId(cluster.id)}
                >
                  {count > 1 && <div className="strip-back-card" />}
                  <div className="strip-front">
                    <img src={cover.thumb_url} alt="" />
                    <span className="strip-badge">
                      {`${(cover.sender_name || 'B').slice(0, 2).toUpperCase()}${count > 1 ? ` ×${count}` : ''}`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Self Telemetry Bar */}
        <div className="telemetry-bar">
          <div className={`speed-box${highSpeed ? ' high' : ''}`}>
            <span className="speed-num mono">{privacy === 'live' ? speed : '--'}</span>
            <span className="speed-unit">km/h</span>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700 }}>{pMeta.icon} {pMeta.title}</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-2)' }}>
              {highSpeed ? '🔥 Tốc độ cao (> 60 km/h)' : `Web PWA · ${battery != null ? `🔋${battery}%` : 'Sẵn sàng'}`}
            </div>
          </div>
        </div>

        {/* Thumb-Zone 5-Button Dock (identical to Android!) */}
        <nav className="thumb-dock">
          <button className="dock-btn" onClick={() => setFriendsOpen(true)}>
            {incoming.length > 0 && <span className="dot-badge" />}
            <span className="dock-icon">👥</span>
            <span className="dock-lbl">Bạn bè</span>
          </button>

          <button className="dock-btn" onClick={() => setTripOpen(true)}>
            {activeTrip && <span className="dot-badge orange" />}
            <span className="dock-icon">🏍️</span>
            <span className="dock-lbl" style={activeTrip ? { color: 'var(--orange)' } : undefined}>
              {activeTrip ? 'Đang đoàn' : 'Lập đoàn'}
            </span>
          </button>

          <button className="shutter-btn" onClick={() => setCameraOpen(true)} title="Chụp Geo-Photo">
            <span className="shutter-inner" />
          </button>

          <button className="dock-btn" onClick={() => setRecapOpen(true)}>
            <span className="dock-icon">🗺️</span>
            <span className="dock-lbl">Recap</span>
          </button>

          <button className="dock-btn" onClick={() => setMoreOpen(true)}>
            <span className="dock-icon">☰</span>
            <span className="dock-lbl">Xem thêm</span>
          </button>
        </nav>
      </div>

      {/* Peer Quick Sheet */}
      {selectedPeer && (
        <div className="modal-backdrop bottom" onClick={() => setSelectedPeer(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 44, height: 44, borderRadius: '50%', background: '#F472B6', color: '#06080d', display: 'grid', placeItems: 'center', fontWeight: 800 }}>
                {(selectedPeer.display_name || '?').slice(0, 2).toUpperCase()}
              </div>
              <div style={{ flex: 1 }}>
                <strong>{selectedPeer.display_name}</strong>
                <div style={{ fontSize: 12, color: 'var(--emerald)' }}>
                  {selectedPeer.effective_privacy === 'blurred'
                    ? `Làm mờ (~${selectedPeer.blur_radius_m}m)`
                    : selectedPeer.speed_kmh != null
                      ? `${Math.round(selectedPeer.speed_kmh)} km/h`
                      : 'Đang dừng'}
                  {telemetry ? ` · Cách ${haversineKm(telemetry.lat, telemetry.lng, selectedPeer.lat, selectedPeer.lng).toFixed(1)} km` : ''}
                </div>
              </div>
              <button
                className="mode-pill"
                style={{ padding: '6px 10px', fontSize: 11.5, color: '#34D399', borderColor: 'var(--emerald)' }}
                onClick={() => {
                  const target = selectedPeer;
                  setSelectedPeer(null);
                  startRoute({ lat: target.lat, lng: target.lng, name: target.display_name });
                }}
              >
                🧭 Đường
              </button>
              <button className="close-btn" onClick={() => setSelectedPeer(null)}>✕</button>
            </div>
            <div className="emoji-row">
              <div className="emoji-strip">
                {['🔥', '❤️', '⚠️', '👀'].map((em) => (
                  <button
                    key={em}
                    className="emoji-btn"
                    onClick={() => {
                      sendEmoji(selectedPeer.user_id, em);
                      showToast(`Đã thả ${em} tới ${selectedPeer.display_name}`);
                      setSelectedPeer(null);
                    }}
                  >
                    {em}
                  </button>
                ))}
              </div>
              <span style={{ fontSize: 12.5, color: 'var(--emerald)', fontWeight: 700 }}>
                🔋 {selectedPeer.battery_level ?? '--'}%
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Full Modals */}
      <CameraModal
        open={cameraOpen}
        userId={session.user.id}
        telemetry={telemetry}
        tripRoomId={activeTrip?.room.id ?? null}
        onClose={() => setCameraOpen(false)}
        onPublished={(photo) => {
          setGeoPhotos((prev) => [photo, ...prev.filter((p) => p.id !== photo.id)]);
          channelRef.current?.send({ type: 'broadcast', event: 'new_geo_photo', payload: { photo_id: photo.id } });
          mapRef.current?.flyTo(photo.lng, photo.lat, 15.5);
          showToast('📸 Đã ghim Geo-Photo lên Map & đẩy tới Widget bạn bè!');
        }}
      />

      <CardFlipModal
        photos={selectedClusterPhotos}
        selfTelemetry={telemetry}
        onClose={() => setSelectedClusterId(null)}
        onFocusMap={(p) => {
          mapRef.current?.flyTo(p.lng, p.lat, 16);
          setSelectedClusterId(null);
        }}
        onReactionsUpdated={(photoId, reactions) => {
          setGeoPhotos((prev) => prev.map((p) => (p.id === photoId ? { ...p, reactions } : p)));
        }}
        onReactNotify={(p, em) => {
          showToast(`Đã thả ${em} lên ảnh của ${p.sender_name}`);
          if (p.sender_id !== session.user.id) sendEmoji(p.sender_id, em);
        }}
      />

      <LocketFriendsModal
        open={friendsOpen}
        myId={session.user.id}
        profile={profile}
        friends={friends}
        incoming={incoming}
        peers={peers}
        geoPhotos={geoPhotos}
        telemetry={telemetry}
        onClose={() => setFriendsOpen(false)}
        onRefresh={refreshAll}
        onOpenCamera={() => setCameraOpen(true)}
        onLocateFriend={(id) => {
          const p = peers.find((x) => x.user_id === id);
          if (p) {
            mapRef.current?.flyTo(p.lng, p.lat, 15.5);
            setSelectedPeer(p);
          }
        }}
        onLocatePhoto={(p) => mapRef.current?.flyTo(p.lng, p.lat, 16)}
        onReactionsUpdated={(photoId, reactions) => {
          setGeoPhotos((prev) => prev.map((p) => (p.id === photoId ? { ...p, reactions } : p)));
        }}
        onReactNotify={(p, em) => {
          showToast(`Đã thả ${em} lên ảnh của ${p.sender_name}`);
          if (p.sender_id !== session.user.id) sendEmoji(p.sender_id, em);
        }}
      />

      <TripModal
        open={tripOpen}
        myId={session.user.id}
        activeTrip={activeTrip}
        initialJoinCode={urlTripCode}
        onClose={() => {
          setTripOpen(false);
          if (urlTripCode) {
            setUrlTripCode(null);
            window.history.replaceState({}, '', '/');
          }
        }}
        onChanged={refreshAll}
        onOpenDestinationPicker={() => setRouteOpen(true)}
        onRouteToDestination={() => {
          if (activeTrip?.room.destination) startRoute(activeTrip.room.destination);
        }}
        onToast={showToast}
      />

      <RouteModal
        open={routeOpen}
        isConvoyHost={Boolean(activeTrip && activeTrip.room.host_id === session.user.id)}
        onClose={() => setRouteOpen(false)}
        onRouteToPlace={startRoute}
        onSetConvoyDestination={handleSetConvoyDest}
      />

      <RecapModal
        open={recapOpen}
        username={profile.username}
        recentPhotos={geoPhotos}
        onClose={() => setRecapOpen(false)}
        onToast={showToast}
      />

      <MoreModal
        open={moreOpen}
        profile={profile}
        privacy={privacy}
        onSelectPrivacy={async (next) => {
          setPrivacy(next);
          if (next !== 'sleeping') {
            try {
              const updated = await updateMyPrivacy(session.user.id, next);
              setProfile(updated);
              showToast(`Server đã áp dụng → ${PRIVACY_META[next].title}`);
            } catch {
              showToast('Lỗi cập nhật quyền riêng tư.');
            }
          } else {
            showToast('💤 Đã bật Sleep Mode');
          }
        }}
        onSignOut={() => supabase?.auth.signOut()}
        onClose={() => setMoreOpen(false)}
      />
    </div>
  );
}
