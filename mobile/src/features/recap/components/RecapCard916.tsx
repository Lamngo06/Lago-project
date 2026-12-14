import React, { useMemo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Polyline, Stop } from 'react-native-svg';
import { formatDuration } from '../services/recapService';
import { colors, radius } from '../../../shared/theme/tokens';
import type { TripRecapItem } from '../../../shared/types/lago';

interface Props {
  recap: TripRecapItem;
  username?: string;
}

const SVG_W = 290;
const SVG_H = 190;
const PAD = 24;

function normalizeRouteToSvg(coords: [number, number][]): Array<{ x: number; y: number }> {
  if (!coords || coords.length === 0) return [];
  if (coords.length === 1) return [{ x: SVG_W / 2, y: SVG_H / 2 }];

  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const [lng, lat] of coords) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  const spanLng = Math.max(maxLng - minLng, 0.0005);
  const spanLat = Math.max(maxLat - minLat, 0.0005);
  const usableW = SVG_W - PAD * 2;
  const usableH = SVG_H - PAD * 2;
  const scale = Math.min(usableW / spanLng, usableH / spanLat);

  const offsetX = PAD + (usableW - spanLng * scale) / 2;
  const offsetY = PAD + (usableH - spanLat * scale) / 2;

  return coords.map(([lng, lat]) => ({
    x: offsetX + (lng - minLng) * scale,
    // Invert Y because higher latitude is north (top)
    y: offsetY + (maxLat - lat) * scale,
  }));
}

export function RecapCard916({ recap, username }: Props) {
  const svgPoints = useMemo(() => normalizeRouteToSvg(recap.route_coords), [recap.route_coords]);
  const polylineStr = useMemo(
    () => svgPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
    [svgPoints]
  );

  const startPt = svgPoints[0];
  const endPt = svgPoints[svgPoints.length - 1];
  const startDate = new Date(recap.started_at);
  const endDate = new Date(recap.ended_at);
  const dateLabel = `${startDate.getDate()}/${startDate.getMonth() + 1}/${startDate.getFullYear()} · ${startDate
    .toTimeString()
    .slice(0, 5)} – ${endDate.toTimeString().slice(0, 5)}`;

  return (
    <View style={styles.poster}>
      {/* Header Brand Row */}
      <View style={styles.topRow}>
        <View style={styles.brandRow}>
          <View style={styles.brandDot} />
          <Text style={styles.brandText}>LAGO RECAP</Text>
        </View>
        {username ? <Text style={styles.userHandle}>@{username}</Text> : null}
      </View>

      {/* Title & Date */}
      <View style={styles.titleBlock}>
        <Text style={styles.title} numberOfLines={2}>
          {recap.title}
        </Text>
        <Text style={styles.dateText}>
          {dateLabel}
          {recap.member_count && recap.member_count > 1
            ? ` · 🏍️ ${recap.member_count} xe tham gia`
            : ''}
        </Text>
      </View>

      {/* Stylized Dark Map SVG Route Preview */}
      <View style={styles.mapFrame}>
        <Svg width="100%" height={SVG_H} viewBox={`0 0 ${SVG_W} ${SVG_H}`}>
          <Defs>
            <LinearGradient id="routeGrad" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#22D3EE" stopOpacity="1" />
              <Stop offset="1" stopColor="#FF6B2C" stopOpacity="1" />
            </LinearGradient>
          </Defs>

          {/* Subtle OLED cyber grid */}
          {[38, 76, 114, 152].map((y) => (
            <Line
              key={`h_${y}`}
              x1={0}
              y1={y}
              x2={SVG_W}
              y2={y}
              stroke="rgba(148,163,184,0.1)"
              strokeWidth={1}
            />
          ))}
          {[48, 96, 144, 192, 240].map((x) => (
            <Line
              key={`v_${x}`}
              x1={x}
              y1={0}
              x2={x}
              y2={SVG_H}
              stroke="rgba(148,163,184,0.1)"
              strokeWidth={1}
            />
          ))}

          {/* Glow under-stroke */}
          {svgPoints.length >= 2 ? (
            <>
              <Polyline
                points={polylineStr}
                fill="none"
                stroke="rgba(34,211,238,0.28)"
                strokeWidth={10}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Polyline
                points={polylineStr}
                fill="none"
                stroke="url(#routeGrad)"
                strokeWidth={4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          ) : null}

          {/* Start & End Markers */}
          {startPt ? (
            <Circle
              cx={startPt.x}
              cy={startPt.y}
              r={5.5}
              fill="#FFFFFF"
              stroke="#06080D"
              strokeWidth={2}
            />
          ) : null}
          {endPt ? (
            <Circle
              cx={endPt.x}
              cy={endPt.y}
              r={6.5}
              fill={colors.orange}
              stroke="#FFFFFF"
              strokeWidth={2}
            />
          ) : null}
        </Svg>

        <View style={styles.mapLegend}>
          <Text style={styles.legendText}>● Xuất phát</Text>
          <Text style={[styles.legendText, { color: colors.orange }]}>● Đích đến</Text>
        </View>
      </View>

      {/* Telemetry Stats 2x2 Grid */}
      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>
            {recap.distance_km.toFixed(1)}
            <Text style={styles.statUnit}> km</Text>
          </Text>
          <Text style={styles.statLabel}>Quãng đường</Text>
        </View>

        <View style={styles.statCard}>
          <Text
            style={[
              styles.statValue,
              recap.max_speed_kmh > 60 ? { color: colors.red } : { color: colors.orange },
            ]}
          >
            {Math.round(recap.max_speed_kmh)}
            <Text style={styles.statUnit}> km/h</Text>
          </Text>
          <Text style={styles.statLabel}>Max Speed</Text>
        </View>

        <View style={styles.statCard}>
          <Text style={[styles.statValue, { color: colors.cyan }]}>
            {Math.round(recap.avg_speed_kmh)}
            <Text style={styles.statUnit}> km/h</Text>
          </Text>
          <Text style={styles.statLabel}>Tốc độ TB</Text>
        </View>

        <View style={styles.statCard}>
          <Text style={styles.statValue}>{formatDuration(recap.duration_sec)}</Text>
          <Text style={styles.statLabel}>Thời gian</Text>
        </View>
      </View>

      {/* Geo-Photo Timeline Strip along the trip */}
      {recap.photos.length > 0 ? (
        <View style={styles.photosBlock}>
          <Text style={styles.photosLabel}>
            📸 Khoảnh khắc dọc đường ({recap.photos.length})
          </Text>
          <View style={styles.photosRow}>
            {recap.photos.slice(0, 3).map((p) => (
              <View key={p.id} style={styles.photoThumbWrap}>
                <Image
                  source={{ uri: p.thumb_url || p.image_url }}
                  style={styles.photoThumb}
                  resizeMode="cover"
                />
                {p.speed_at_capture != null ? (
                  <View style={styles.photoSpeedTag}>
                    <Text style={styles.photoSpeedText}>
                      {Math.round(p.speed_at_capture)} km/h
                    </Text>
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* Footer Viral Watermark */}
      <View style={styles.footerRow}>
        <Text style={styles.footerText}>⚡ LAGO · Live Social Map &amp; Geo-Photo</Text>
        <Text style={styles.footerRatio}>9:16</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  poster: {
    width: '100%',
    backgroundColor: '#0A101F',
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: 'rgba(34, 211, 238, 0.35)',
    padding: 18,
    gap: 14,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  brandDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.cyan,
  },
  brandText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
  },
  userHandle: {
    color: colors.cyan,
    fontSize: 12,
    fontWeight: '700',
  },
  titleBlock: {
    gap: 3,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
  },
  dateText: {
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  mapFrame: {
    backgroundColor: '#060A13',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
  },
  mapLegend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  legendText: {
    color: colors.textSecondary,
    fontSize: 10.5,
    fontWeight: '700',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statCard: {
    width: '48.5%',
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 2,
  },
  statValue: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
  },
  statUnit: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  statLabel: {
    color: colors.textMuted,
    fontSize: 10.5,
    fontWeight: '600',
  },
  photosBlock: {
    gap: 8,
  },
  photosLabel: {
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '700',
  },
  photosRow: {
    flexDirection: 'row',
    gap: 8,
  },
  photoThumbWrap: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  photoThumb: {
    width: '100%',
    height: '100%',
  },
  photoSpeedTag: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    backgroundColor: 'rgba(6,9,16,0.8)',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  photoSpeedText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    paddingTop: 10,
  },
  footerText: {
    color: colors.textMuted,
    fontSize: 10.5,
    fontWeight: '700',
  },
  footerRatio: {
    color: colors.cyan,
    fontSize: 10,
    fontWeight: '800',
  },
});
