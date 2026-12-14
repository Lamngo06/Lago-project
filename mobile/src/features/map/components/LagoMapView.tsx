import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map as MapLibreMap,
  Marker,
  type CameraRef,
  type LngLat,
} from '@maplibre/maplibre-react-native';
import { VIETNAM_ARCHIPELAGO_LABELS } from '../constants/vietnamSovereigntyGeoJson';
import { colors } from '../../../shared/theme/tokens';
import type { PhotoCluster } from '../../photos/services/photoClustering';
import type {
  ActiveNavigationRoute,
  RouteVehicleMode,
} from '../../routing/services/routeService';
import type {
  CustomMyMapData,
  FilteredTelemetry,
  MyMapPin,
  PrivacyMode,
  TripDestination,
  TripWaypoint,
  VisiblePeerLocation,
  WaypointType,
} from '../../../shared/types/lago';
import { DynamicLivePin } from './DynamicLivePin';

// Free, zero-API-key dark vector map style (CARTO Dark Matter GL)
const DARK_MAP_STYLE_URL = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

// Default camera center: District 1, Ho Chi Minh City (until GPS locks)
const DEFAULT_CENTER: LngLat = [106.7009, 10.7769];

const PEER_PALETTE = ['#F472B6', '#FB923C', '#A78BFA', '#34D399', '#38BDF8', '#FACC15'];

function pickPeerColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return PEER_PALETTE[hash % PEER_PALETTE.length];
}

function minutesSince(isoTimestamp: string): number {
  const diffMs = Date.now() - new Date(isoTimestamp).getTime();
  return Math.max(0, Math.floor(diffMs / 60_000));
}

export interface LagoMapHandle {
  flyTo: (lng: number, lat: number, zoom?: number) => void;
}

function getPinBadgeLabel(index: number): string {
  if (index < 26) return String.fromCharCode(65 + index);
  return String(index + 1);
}

const WAYPOINT_META: Record<WaypointType, { icon: string; label: string }> = {
  fuel: { icon: '⛽', label: 'Trạm xăng' },
  rest: { icon: '☕', label: 'Quán nghỉ' },
  hazard: { icon: '⚠️', label: 'Đường xấu' },
  traffic: { icon: '🚦', label: 'Kẹt xe' },
  meetup: { icon: '📍', label: 'Điểm hẹn' },
};

interface LagoMapViewProps {
  selfInitials: string;
  selfTelemetry: FilteredTelemetry | null;
  selfDeviceHeading: number | null;
  compassLocked: boolean;
  vehicleMode: RouteVehicleMode;
  selfBattery: number | null;
  selfCharging: boolean;
  selfPrivacy: PrivacyMode;
  peers: VisiblePeerLocation[];
  photoClusters: PhotoCluster[];
  waypoints: TripWaypoint[];
  activeRoute: ActiveNavigationRoute | null;
  convoyDestination?: TripDestination | null;
  customMyMap?: CustomMyMapData | null;
  onSelectPeer: (peer: VisiblePeerLocation) => void;
  onSelectPhotoCluster: (cluster: PhotoCluster) => void;
  onSelectWaypoint?: (wp: TripWaypoint) => void;
  onSelectDestination?: (dest: TripDestination) => void;
  onSelectMyMapPin?: (pin: MyMapPin) => void;
}

export const LagoMapView = forwardRef<LagoMapHandle, LagoMapViewProps>(function LagoMapView(
  {
    selfInitials,
    selfTelemetry,
    selfDeviceHeading,
    compassLocked,
    vehicleMode,
    selfBattery,
    selfCharging,
    selfPrivacy,
    peers,
    photoClusters,
    waypoints,
    activeRoute,
    convoyDestination,
    customMyMap,
    onSelectPeer,
    onSelectPhotoCluster,
    onSelectWaypoint,
    onSelectDestination,
    onSelectMyMapPin,
  },
  ref
) {
  const cameraRef = useRef<CameraRef>(null);
  const didInitialCenterRef = useRef(false);
  const prevCompassLockedRef = useRef(false);
  const lastCameraBearingRef = useRef<number | null>(null);
  const lastCameraPosRef = useRef<{ lat: number; lng: number } | null>(null);

  // Use GPS course heading when riding >= 5 km/h; otherwise live phone magnetometer heading
  const effectiveSelfHeading =
    selfTelemetry && selfTelemetry.speedKmh >= 5 && selfTelemetry.heading != null
      ? selfTelemetry.heading
      : selfDeviceHeading;

  // Morph self avatar into animated motorcycle when in motorbike mode and riding / navigating / heading-locked
  const showMotorcycleAvatar =
    vehicleMode === 'motorcycle' &&
    ((selfTelemetry?.speedKmh ?? 0) >= 3 || Boolean(activeRoute) || compassLocked);

  useImperativeHandle(ref, () => ({
    flyTo(lng: number, lat: number, zoom = 15) {
      cameraRef.current?.flyTo({
        center: [lng, lat],
        zoom,
        bearing: 0,
        pitch: 0,
        duration: 750,
      });
    },
  }));

  // Fly smoothly to user's real GPS location once on first fix
  useEffect(() => {
    if (!selfTelemetry || didInitialCenterRef.current) return;
    didInitialCenterRef.current = true;
    cameraRef.current?.flyTo({
      center: [selfTelemetry.lng, selfTelemetry.lat],
      zoom: 14.5,
      duration: 900,
    });
  }, [selfTelemetry]);

  // Heading-Up Compass Lock: rock-steady when still, buttery smooth glide when turning
  useEffect(() => {
    if (!selfTelemetry) return;

    if (compassLocked) {
      const targetBearing = effectiveSelfHeading ?? 0;
      const justLocked = !prevCompassLockedRef.current;

      if (justLocked) {
        prevCompassLockedRef.current = true;
        lastCameraBearingRef.current = targetBearing;
        lastCameraPosRef.current = { lat: selfTelemetry.lat, lng: selfTelemetry.lng };
        cameraRef.current?.easeTo({
          center: [selfTelemetry.lng, selfTelemetry.lat],
          bearing: targetBearing,
          pitch: 45,
          zoom: 16.5,
          duration: 550,
        });
        return;
      }

      // Only ease camera when bearing really turned >= 8 deg or GPS moved noticeably
      const prevB = lastCameraBearingRef.current;
      const bearingDiff =
        prevB == null ? 999 : Math.abs(((targetBearing - prevB + 540) % 360) - 180);
      const prevPos = lastCameraPosRef.current;
      const movedEnough =
        !prevPos ||
        Math.abs(selfTelemetry.lat - prevPos.lat) > 0.00004 ||
        Math.abs(selfTelemetry.lng - prevPos.lng) > 0.00004;

      if (bearingDiff < 8 && !movedEnough) return;

      lastCameraBearingRef.current = targetBearing;
      lastCameraPosRef.current = { lat: selfTelemetry.lat, lng: selfTelemetry.lng };
      cameraRef.current?.easeTo({
        center: [selfTelemetry.lng, selfTelemetry.lat],
        bearing: targetBearing,
        pitch: 45,
        duration: 420,
      });
    } else if (prevCompassLockedRef.current) {
      prevCompassLockedRef.current = false;
      lastCameraBearingRef.current = null;
      lastCameraPosRef.current = null;
      cameraRef.current?.easeTo({
        center: [selfTelemetry.lng, selfTelemetry.lat],
        bearing: 0,
        pitch: 0,
        duration: 480,
      });
    }
  }, [compassLocked, effectiveSelfHeading, selfTelemetry]);

  // Build GeoJSON for unselected alternative routes (drawn dimmed underneath)
  const altRoutesGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!activeRoute || activeRoute.options.length <= 1) {
      return { type: 'FeatureCollection', features: [] };
    }
    const features: GeoJSON.Feature[] = [];
    activeRoute.options.forEach((opt, idx) => {
      if (idx === activeRoute.selectedIndex || opt.coordinates.length < 2) return;
      features.push({
        type: 'Feature',
        properties: { idx },
        geometry: {
          type: 'LineString',
          coordinates: opt.coordinates,
        },
      });
    });
    return { type: 'FeatureCollection', features };
  }, [activeRoute]);

  // Build GeoJSON for Active Navigation Road Route (Valhalla/OSRM)
  const activeRouteGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!activeRoute || activeRoute.coordinates.length < 2) {
      return { type: 'FeatureCollection', features: [] };
    }
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: activeRoute.coordinates,
          },
        },
      ],
    };
  }, [activeRoute]);

  const routeAccentColor = activeRoute?.vehicleMode === 'car' ? '#38BDF8' : '#34D399';

  // Build GeoJSON for Synced Google My Maps touring route lines (warm gold-amber)
  const myMapLinesGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!customMyMap || customMyMap.lines.length === 0) {
      return { type: 'FeatureCollection', features: [] };
    }
    return {
      type: 'FeatureCollection',
      features: customMyMap.lines
        .filter((l) => l.coordinates.length >= 2)
        .map((l) => ({
          type: 'Feature',
          properties: { name: l.name },
          geometry: {
            type: 'LineString',
            coordinates: l.coordinates,
          },
        })),
    };
  }, [customMyMap]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <MapLibreMap
        style={StyleSheet.absoluteFill}
        mapStyle={DARK_MAP_STYLE_URL}
        logo={false}
        attribution={false}
        compass={false}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{
            center: DEFAULT_CENTER,
            zoom: 12.8,
          }}
          minZoom={3}
          maxZoom={19}
        />

        {/* Vietnam Sovereignty Labels: Hoang Sa, Truong Sa & Bien Dong */}
        <GeoJSONSource id="vn-sovereignty-source" data={VIETNAM_ARCHIPELAGO_LABELS}>
          {/* Subtle island markers */}
          <Layer
            id="vn-island-dots"
            type="circle"
            filter={['==', ['get', 'kind'], 'island']}
            minzoom={4}
            paint={{
              'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 2, 8, 4],
              'circle-color': '#94A3B8',
              'circle-stroke-color': '#06080D',
              'circle-stroke-width': 1,
            }}
          />

          {/* Main Archipelago Labels: Hoang Sa & Truong Sa */}
          <Layer
            id="vn-archipelago-labels"
            type="symbol"
            filter={['==', ['get', 'kind'], 'archipelago']}
            minzoom={3}
            maxzoom={12}
            layout={{
              'text-field': ['get', 'name'],
              'text-font': ['Montserrat SemiBold', 'Open Sans Bold', 'Noto Sans Regular'],
              'text-size': ['interpolate', ['linear'], ['zoom'], 3, 10.5, 6, 13, 9, 14],
              'text-anchor': 'center',
              'text-allow-overlap': true,
              'text-ignore-placement': true,
            }}
            paint={{
              'text-color': '#E2E8F0',
              'text-halo-color': '#06080D',
              'text-halo-width': 2,
            }}
          />

          {/* Sea Label: Bien Dong */}
          <Layer
            id="vn-sea-label"
            type="symbol"
            filter={['==', ['get', 'kind'], 'sea']}
            minzoom={3}
            maxzoom={8}
            layout={{
              'text-field': ['get', 'name'],
              'text-font': ['Montserrat SemiBold Italic', 'Open Sans Italic', 'Noto Sans Regular'],
              'text-size': ['interpolate', ['linear'], ['zoom'], 3, 11, 6, 14],
              'text-letter-spacing': 0.25,
              'text-allow-overlap': true,
              'text-ignore-placement': true,
            }}
            paint={{
              'text-color': '#64748B',
              'text-halo-color': '#06080D',
              'text-halo-width': 1.5,
            }}
          />

          {/* Individual Island Names (zoom >= 6) */}
          <Layer
            id="vn-island-labels"
            type="symbol"
            filter={['==', ['get', 'kind'], 'island']}
            minzoom={6}
            layout={{
              'text-field': ['get', 'name'],
              'text-font': ['Montserrat Medium', 'Open Sans Regular', 'Noto Sans Regular'],
              'text-size': 10.5,
              'text-offset': [0, 1.1],
              'text-anchor': 'top',
            }}
            paint={{
              'text-color': '#CBD5E1',
              'text-halo-color': '#06080D',
              'text-halo-width': 1.5,
            }}
          />
        </GeoJSONSource>

        {/* Synced Google My Maps Touring Routes (warm amber-gold overlay) */}
        <GeoJSONSource id="mymap-lines-source" data={myMapLinesGeoJson}>
          <Layer
            id="mymap-lines-glow"
            type="line"
            paint={{
              'line-color': '#F59E0B',
              'line-width': 10,
              'line-opacity': 0.24,
            }}
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          />
          <Layer
            id="mymap-lines-core"
            type="line"
            paint={{
              'line-color': '#FBBF24',
              'line-width': 4.2,
              'line-opacity': 0.94,
            }}
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          />
        </GeoJSONSource>

        {/* Alternative Road Routes (subtle dimmed paths underneath active route) */}
        <GeoJSONSource id="alt-nav-routes-source" data={altRoutesGeoJson}>
          <Layer
            id="alt-nav-routes-line"
            type="line"
            paint={{
              'line-color': '#94A3B8',
              'line-width': 3.5,
              'line-opacity': 0.45,
              'line-dasharray': [2, 1.5],
            }}
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          />
        </GeoJSONSource>

        {/* Active Road Navigation Route (Motorcycle=Emerald, Car=Sky-Cyan) */}
        <GeoJSONSource id="active-nav-route-source" data={activeRouteGeoJson}>
          <Layer
            id="active-nav-route-glow"
            type="line"
            paint={{
              'line-color': routeAccentColor,
              'line-width': 11,
              'line-opacity': 0.25,
            }}
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          />
          <Layer
            id="active-nav-route-core"
            type="line"
            paint={{
              'line-color': routeAccentColor,
              'line-width': 4.8,
              'line-opacity': 0.96,
            }}
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          />
        </GeoJSONSource>

        {/* Active Navigation Destination Flag */}
        {activeRoute ? (
          <Marker
            id="active-route-dest"
            lngLat={[activeRoute.destinationLng, activeRoute.destinationLat]}
          >
            <View style={mapStyles.wpWrap} collapsable={false}>
              <View style={[mapStyles.wpCircle, { borderColor: colors.emerald }]}>
                <Text style={mapStyles.wpIcon}>🏁</Text>
              </View>
              <View style={[mapStyles.wpPill, { backgroundColor: colors.emerald }]}>
                <Text style={mapStyles.wpText} numberOfLines={1}>
                  {activeRoute.destinationName.slice(0, 18)}
                </Text>
              </View>
            </View>
          </Marker>
        ) : null}

        {/* Synced Google My Maps Saved Pins (A, B, C... stops) */}
        {(customMyMap?.pins ?? []).map((pin, idx) => (
          <Marker
            key={pin.id}
            id={`mymap-${pin.id}`}
            lngLat={[pin.lng, pin.lat]}
            onPress={() => onSelectMyMapPin?.(pin)}
          >
            <View style={mapStyles.wpWrap} collapsable={false}>
              <View style={mapStyles.myMapLetterCircle}>
                <Text style={mapStyles.myMapLetterText}>{getPinBadgeLabel(idx)}</Text>
              </View>
              <View style={mapStyles.myMapLabelPill}>
                <Text style={mapStyles.myMapLabelText} numberOfLines={1}>
                  {pin.name.slice(0, 16)}
                </Text>
              </View>
            </View>
          </Marker>
        ))}

        {/* Shared Convoy Meetup / Destination Pin */}
        {convoyDestination ? (
          <Marker
            id="convoy-meetup-dest"
            lngLat={[convoyDestination.lng, convoyDestination.lat]}
            onPress={() => onSelectDestination?.(convoyDestination)}
          >
            <View style={mapStyles.wpWrap} collapsable={false}>
              <View style={[mapStyles.wpCircle, { borderColor: colors.orange }]}>
                <Text style={mapStyles.wpIcon}>📍</Text>
              </View>
              <View style={mapStyles.wpPill}>
                <Text style={mapStyles.wpText} numberOfLines={1}>
                  Tập kết: {convoyDestination.name.slice(0, 14)}
                </Text>
              </View>
            </View>
          </Marker>
        ) : null}

        {/* Convoy Quick Waypoints (Fuel, Rest, Road Hazard, Traffic) */}
        {waypoints.map((wp) => {
          const meta = WAYPOINT_META[wp.waypoint_type] ?? WAYPOINT_META.meetup;
          return (
            <Marker
              key={wp.id}
              id={`wp-${wp.id}`}
              lngLat={[wp.lng, wp.lat]}
              onPress={() => onSelectWaypoint?.(wp)}
            >
              <View style={mapStyles.wpWrap} collapsable={false}>
                <View style={mapStyles.wpCircle}>
                  <Text style={mapStyles.wpIcon}>{meta.icon}</Text>
                </View>
                <View style={mapStyles.wpPill}>
                  <Text style={mapStyles.wpText} numberOfLines={1}>
                    {meta.label}
                  </Text>
                </View>
              </View>
            </Marker>
          );
        })}

        {/* Peer Dynamic Live Pins (server-filtered by get_visible_locations) */}
        {peers.map((peer) => {
          const initials = (peer.display_name || '?').slice(0, 2).toUpperCase();
          return (
            <Marker
              key={peer.user_id}
              id={`peer-${peer.user_id}`}
              lngLat={[peer.lng, peer.lat]}
              onPress={() => onSelectPeer(peer)}
            >
              <DynamicLivePin
                initials={initials}
                accentColor={pickPeerColor(peer.user_id)}
                speedKmh={peer.speed_kmh}
                heading={peer.heading}
                activityType={peer.activity_type}
                batteryLevel={peer.battery_level}
                isCharging={peer.is_charging}
                privacyMode={peer.effective_privacy}
                signalLostMinutes={minutesSince(peer.updated_at)}
              />
            </Marker>
          );
        })}

        {/* Self Dynamic Live Pin (morphs into animated motorcycle in Motorbike mode!) */}
        {selfTelemetry ? (
          <Marker
            id="self-live-pin"
            lngLat={[selfTelemetry.lng, selfTelemetry.lat]}
          >
            <DynamicLivePin
              initials={selfInitials}
              accentColor={colors.cyan}
              speedKmh={selfTelemetry.speedKmh}
              heading={selfTelemetry.heading}
              activityType={selfTelemetry.activityType}
              batteryLevel={selfBattery}
              isCharging={selfCharging}
              privacyMode={selfPrivacy}
              compassHeading={effectiveSelfHeading}
              compassLocked={compassLocked}
              showMotorcycleAvatar={showMotorcycleAvatar}
              isSelf
            />
          </Marker>
        ) : null}

        {/* Geo-Photo 24h Stacks (clustered within 5m radius; rendered on top of avatars) */}
        {photoClusters.map((cluster) => {
          const cover = cluster.photos[0];
          const count = cluster.photos.length;
          return (
            <Marker
              key={cluster.id}
              id={`photo-cluster-${cluster.id}`}
              lngLat={[cluster.lng, cluster.lat]}
              offset={[24, -24]}
              onPress={() => onSelectPhotoCluster(cluster)}
            >
              <View style={mapStyles.photoPinWrap} collapsable={false}>
                {/* Subtle tilted back card peeking out when >= 2 photos stacked */}
                {count > 1 ? <View style={mapStyles.photoStackBackCard} /> : null}
                <View style={mapStyles.photoPinFrame}>
                  <Image
                    source={{ uri: cover.thumb_url }}
                    style={mapStyles.photoPinImg}
                    resizeMode="cover"
                  />
                </View>
                <View style={mapStyles.photoCamDot}>
                  <Text style={mapStyles.photoCamDotText}>
                    {`${(cover.sender_name || '?').slice(0, 2).toUpperCase()}${count > 1 ? `×${count}` : ''}`}
                  </Text>
                </View>
              </View>
            </Marker>
          );
        })}
      </MapLibreMap>
    </View>
  );
});

const mapStyles = StyleSheet.create({
  photoPinWrap: {
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoStackBackCard: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#1E293B',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.65)',
    transform: [{ rotate: '10deg' }, { translateX: 4 }, { translateY: -2 }],
  },
  photoPinFrame: {
    width: 46,
    height: 46,
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    backgroundColor: '#0A0F1C',
    overflow: 'hidden',
    shadowColor: colors.cyan,
    shadowOpacity: 0.7,
    shadowRadius: 8,
    elevation: 6,
  },
  photoPinImg: {
    width: '100%',
    height: '100%',
  },
  photoCamDot: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    backgroundColor: colors.cyan,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#06080D',
  },
  photoCamDotText: {
    color: '#06080D',
    fontSize: 9.5,
    fontWeight: '800',
  },
  wpWrap: {
    alignItems: 'center',
    padding: 4,
  },
  wpCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(19, 25, 38, 0.94)',
    borderWidth: 2,
    borderColor: colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wpIcon: {
    fontSize: 15,
  },
  wpPill: {
    marginTop: 2,
    backgroundColor: 'rgba(255, 107, 44, 0.92)',
    borderRadius: 99,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  wpText: {
    color: '#06080D',
    fontSize: 8.5,
    fontWeight: '800',
  },
  myMapLetterCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FBBF24',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.45,
    shadowRadius: 4,
    elevation: 5,
  },
  myMapLetterText: {
    color: '#06080D',
    fontSize: 13.5,
    fontWeight: '900',
  },
  myMapLabelPill: {
    marginTop: 2,
    backgroundColor: 'rgba(11, 15, 25, 0.92)',
    borderColor: 'rgba(251, 191, 36, 0.7)',
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  myMapLabelText: {
    color: '#FEF3C7',
    fontSize: 9,
    fontWeight: '700',
  },
});
