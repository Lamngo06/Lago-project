import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type {
  ActiveNavigationRoute,
  LiveTelemetry,
  PhotoCluster,
  PrivacyMode,
  TripDestination,
  TripWaypoint,
  VisiblePeerLocation,
  WaypointType,
} from '../types';
import { VIETNAM_SOVEREIGNTY_GEOJSON } from '../vietnamGeoJson';

const DARK_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
const PEER_COLORS = ['#F472B6', '#FB923C', '#A78BFA', '#34D399', '#38BDF8', '#FACC15'];

const WP_META: Record<WaypointType, { icon: string; label: string }> = {
  fuel: { icon: '⛽', label: 'Trạm xăng' },
  rest: { icon: '☕', label: 'Quán nghỉ' },
  hazard: { icon: '⚠️', label: 'Đường xấu' },
  traffic: { icon: '🚦', label: 'Kẹt xe' },
  meetup: { icon: '📍', label: 'Điểm hẹn' },
};

function peerColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PEER_COLORS[h % PEER_COLORS.length];
}

export interface DarkMapHandle {
  flyTo: (lng: number, lat: number, zoom?: number) => void;
}

interface Props {
  selfInitials: string;
  selfTelemetry: LiveTelemetry | null;
  selfBattery: number | null;
  selfPrivacy: PrivacyMode;
  selfTrail: [number, number][];
  peers: VisiblePeerLocation[];
  peerTrails: Record<string, [number, number][]>;
  photoClusters: PhotoCluster[];
  waypoints: TripWaypoint[];
  activeRoute: ActiveNavigationRoute | null;
  convoyDestination?: TripDestination | null;
  onSelectPeer: (peer: VisiblePeerLocation) => void;
  onSelectPhotoCluster: (cluster: PhotoCluster) => void;
  onSelectWaypoint: (wp: TripWaypoint) => void;
  onSelectDestination?: (dest: TripDestination) => void;
}

function buildPinElement(opts: {
  initials: string;
  color: string;
  speedKmh: number | null;
  heading: number | null;
  battery: number | null;
  charging: boolean;
  privacy: PrivacyMode;
  lostMin: number;
  isSelf?: boolean;
}) {
  const isLost = opts.lostMin >= 5 && opts.privacy === 'live';
  const spd = opts.speedKmh ?? 0;
  const moving = opts.privacy === 'live' && !isLost && spd >= 3;
  const high = opts.privacy === 'live' && !isLost && spd > 60;

  const ringColor = high
    ? '#FF2E54'
    : opts.privacy === 'blurred'
      ? '#A855F7'
      : opts.privacy === 'frozen'
        ? '#38BDF8'
        : opts.privacy === 'sleeping'
          ? '#64748B'
          : moving
            ? opts.color
            : 'rgba(255,255,255,0.55)';

  const badge = isLost
    ? `Mất sóng ${opts.lostMin}p`
    : opts.privacy === 'blurred'
      ? '~750m'
      : opts.privacy === 'frozen'
        ? '🧊 Đóng băng'
        : opts.privacy === 'sleeping'
          ? '💤 zZz'
          : moving
            ? `${Math.round(spd)} km/h`
            : opts.isSelf
              ? 'Bạn'
              : 'Đang dừng';

  const el = document.createElement('div');
  el.className = `lago-pin${isLost ? ' dimmed' : ''}`;
  el.innerHTML = `
    ${opts.privacy === 'blurred' ? '<div class="pin-blur-zone"></div>' : ''}
    ${
      moving && opts.heading != null
        ? `<div class="pin-heading" style="transform:rotate(${Math.round(opts.heading)}deg)"><div class="pin-arrow" style="border-bottom-color:${high ? '#FF2E54' : opts.color}"></div></div>`
        : ''
    }
    <div class="pin-ring" style="border-color:${ringColor}">
      <div class="pin-core" style="background:${opts.color}">${opts.initials}</div>
      ${opts.battery != null ? `<div class="pin-bat">${opts.charging ? '⚡' : ''}${opts.battery}%</div>` : ''}
    </div>
    <div class="pin-pill${high ? ' high' : ''}">${badge}</div>
  `;
  return el;
}

export const DarkMap = forwardRef<DarkMapHandle, Props>(function DarkMap(props, ref) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const loadedRef = useRef(false);
  const centeredRef = useRef(false);
  const markersRef = useRef<maplibregl.Marker[]>([]);

  useImperativeHandle(ref, () => ({
    flyTo(lng, lat, zoom = 15) {
      mapRef.current?.flyTo({ center: [lng, lat], zoom, duration: 750 });
    },
  }));

  // Initialize MapLibre GL once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: DARK_STYLE,
      center: [106.7009, 10.7769],
      zoom: 12.6,
      attributionControl: false,
    });
    mapRef.current = map;

    map.on('load', () => {
      loadedRef.current = true;

      // Vietnam Sovereignty Layer (Hoang Sa, Truong Sa & Bien Dong)
      map.addSource('vn-sovereignty', {
        type: 'geojson',
        data: VIETNAM_SOVEREIGNTY_GEOJSON,
      });

      map.addLayer({
        id: 'vn-island-dots',
        type: 'circle',
        source: 'vn-sovereignty',
        filter: ['==', ['get', 'kind'], 'island'],
        minzoom: 4,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 2, 8, 4],
          'circle-color': '#94A3B8',
          'circle-stroke-color': '#06080D',
          'circle-stroke-width': 1,
        },
      });

      map.addLayer({
        id: 'vn-archipelago-labels',
        type: 'symbol',
        source: 'vn-sovereignty',
        filter: ['==', ['get', 'kind'], 'archipelago'],
        minzoom: 3,
        maxzoom: 12,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Montserrat SemiBold', 'Open Sans Bold', 'Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 3, 10.5, 6, 13, 9, 14],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': '#E2E8F0',
          'text-halo-color': '#06080D',
          'text-halo-width': 2,
        },
      });

      map.addLayer({
        id: 'vn-sea-label',
        type: 'symbol',
        source: 'vn-sovereignty',
        filter: ['==', ['get', 'kind'], 'sea'],
        minzoom: 3,
        maxzoom: 8,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Montserrat SemiBold Italic', 'Open Sans Italic', 'Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 3, 11, 6, 14],
          'text-letter-spacing': 0.25,
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#64748B',
          'text-halo-color': '#06080D',
          'text-halo-width': 1.5,
        },
      });

      // Trail sources
      map.addSource('trails-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'trails-line',
        type: 'line',
        source: 'trails-source',
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 3.5,
          'line-opacity': 0.68,
          'line-dasharray': [2, 2],
        },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });

      // Active Road Navigation Route (OSRM)
      map.addSource('active-route-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'active-route-glow',
        type: 'line',
        source: 'active-route-source',
        paint: { 'line-color': '#10B981', 'line-width': 10, 'line-opacity': 0.25 },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });

      map.addLayer({
        id: 'active-route-core',
        type: 'line',
        source: 'active-route-source',
        paint: { 'line-color': '#34D399', 'line-width': 4.5, 'line-opacity': 0.95 },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });
    });

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      loadedRef.current = false;
    };
  }, []);

  // Auto-center once on first GPS fix
  useEffect(() => {
    if (!props.selfTelemetry || centeredRef.current || !mapRef.current) return;
    centeredRef.current = true;
    mapRef.current.flyTo({
      center: [props.selfTelemetry.lng, props.selfTelemetry.lat],
      zoom: 14.5,
      duration: 900,
    });
  }, [props.selfTelemetry]);

  // Update trails GeoJSON
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    const src = map.getSource('trails-source') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;

    const features: GeoJSON.Feature[] = [];
    if (props.selfPrivacy === 'live' && props.selfTrail.length >= 2) {
      features.push({
        type: 'Feature',
        properties: { color: '#22D3EE' },
        geometry: { type: 'LineString', coordinates: props.selfTrail },
      });
    }
    for (const p of props.peers) {
      if (p.effective_privacy !== 'live') continue;
      const coords = props.peerTrails[p.user_id];
      if (coords && coords.length >= 2) {
        features.push({
          type: 'Feature',
          properties: { color: peerColor(p.user_id) },
          geometry: { type: 'LineString', coordinates: coords },
        });
      }
    }
    src.setData({ type: 'FeatureCollection', features });

    const routeSrc = map.getSource('active-route-source') as maplibregl.GeoJSONSource | undefined;
    if (routeSrc) {
      routeSrc.setData({
        type: 'FeatureCollection',
        features:
          props.activeRoute && props.activeRoute.coordinates.length >= 2
            ? [
                {
                  type: 'Feature',
                  properties: {},
                  geometry: { type: 'LineString', coordinates: props.activeRoute.coordinates },
                },
              ]
            : [],
      });
    }
  }, [props.selfPrivacy, props.selfTrail, props.peers, props.peerTrails, props.activeRoute]);

  // Sync DOM markers (Waypoints, Peers, Self, 5m Photo Stacks on top)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    // 0. Navigation Flag & Shared Convoy Meetup Destination
    if (props.activeRoute) {
      const el = document.createElement('div');
      el.className = 'wp-marker';
      el.innerHTML = `<div class="wp-marker-icon" style="border-color:#10B981">🏁</div><div class="wp-marker-lbl" style="background:#10B981">${props.activeRoute.destinationName.slice(0, 16)}</div>`;
      markersRef.current.push(
        new maplibregl.Marker({ element: el })
          .setLngLat([props.activeRoute.destinationLng, props.activeRoute.destinationLat])
          .addTo(map)
      );
    }

    if (props.convoyDestination) {
      const dest = props.convoyDestination;
      const el = document.createElement('div');
      el.className = 'wp-marker';
      el.innerHTML = `<div class="wp-marker-icon">📍</div><div class="wp-marker-lbl">Tập kết: ${dest.name.slice(0, 14)}</div>`;
      el.onclick = () => props.onSelectDestination?.(dest);
      markersRef.current.push(
        new maplibregl.Marker({ element: el }).setLngLat([dest.lng, dest.lat]).addTo(map)
      );
    }

    // 1. Convoy Waypoints
    for (const wp of props.waypoints) {
      const meta = WP_META[wp.waypoint_type] ?? WP_META.meetup;
      const el = document.createElement('div');
      el.className = 'wp-marker';
      el.innerHTML = `<div class="wp-marker-icon">${meta.icon}</div><div class="wp-marker-lbl">${meta.label}</div>`;
      el.onclick = () => props.onSelectWaypoint(wp);
      markersRef.current.push(new maplibregl.Marker({ element: el }).setLngLat([wp.lng, wp.lat]).addTo(map));
    }

    // 2. Peer Live Pins
    for (const p of props.peers) {
      const lostMin = Math.max(0, Math.floor((Date.now() - new Date(p.updated_at).getTime()) / 60_000));
      const el = buildPinElement({
        initials: (p.display_name || '?').slice(0, 2).toUpperCase(),
        color: peerColor(p.user_id),
        speedKmh: p.speed_kmh,
        heading: p.heading,
        battery: p.battery_level,
        charging: p.is_charging,
        privacy: p.effective_privacy,
        lostMin,
      });
      el.onclick = () => props.onSelectPeer(p);
      markersRef.current.push(new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map));
    }

    // 3. Self Live Pin
    if (props.selfTelemetry) {
      const el = buildPinElement({
        initials: props.selfInitials,
        color: '#22D3EE',
        speedKmh: props.selfTelemetry.speedKmh,
        heading: props.selfTelemetry.heading,
        battery: props.selfBattery,
        charging: false,
        privacy: props.selfPrivacy,
        lostMin: 0,
        isSelf: true,
      });
      markersRef.current.push(
        new maplibregl.Marker({ element: el })
          .setLngLat([props.selfTelemetry.lng, props.selfTelemetry.lat])
          .addTo(map)
      );
    }

    // 4. 5m Photo Stacks (offset top-right so never hidden behind avatars)
    for (const cluster of props.photoClusters) {
      const cover = cluster.photos[0];
      const count = cluster.photos.length;
      const el = document.createElement('div');
      el.className = 'photo-marker';
      const senderTag = (cover.sender_name || '?').slice(0, 2).toUpperCase();
      el.innerHTML = `
        ${count > 1 ? '<div class="photo-marker-back"></div>' : ''}
        <div class="photo-marker-front"><img src="${cover.thumb_url}" alt="Geo-Photo" /></div>
        <div class="photo-marker-dot">${count > 1 ? `${senderTag}×${count}` : senderTag}</div>
      `;
      el.onclick = () => props.onSelectPhotoCluster(cluster);
      markersRef.current.push(
        new maplibregl.Marker({ element: el, offset: [24, -24] })
          .setLngLat([cluster.lng, cluster.lat])
          .addTo(map)
      );
    }
  }, [
    props.selfInitials,
    props.selfTelemetry,
    props.selfBattery,
    props.selfPrivacy,
    props.peers,
    props.photoClusters,
    props.waypoints,
    props.activeRoute,
    props.convoyDestination,
  ]);

  return <div ref={containerRef} className="map-container" />;
});
