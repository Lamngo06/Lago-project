import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Image,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { toggleGeoPhotoReaction } from '../services/photoService';
import { haversineKm } from '../../map/services/telemetryFilter';
import { colors, radius, speedThresholds } from '../../../shared/theme/tokens';
import type { FilteredTelemetry, GeoPhotoItem } from '../../../shared/types/lago';

interface Props {
  photos: GeoPhotoItem[];
  visible: boolean;
  selfTelemetry: FilteredTelemetry | null;
  onClose: () => void;
  onFocusMap?: (photo: GeoPhotoItem) => void;
  onReactionsUpdated: (photoId: string, reactions: Record<string, number>) => void;
  onReactNotify?: (photo: GeoPhotoItem, emoji: string) => void;
}

const EMOJIS = ['🔥', '❤️', '⚠️', '👀'];
const SCREEN_WIDTH = Dimensions.get('window').width;
const SWIPE_THRESHOLD = 55;

function formatTimeAgo(iso: string): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const h = Math.floor(diffMin / 60);
  return `${h} giờ trước`;
}

function buildWatermark(photo: GeoPhotoItem): string {
  const capturedTime = new Date(photo.created_at).toTimeString().slice(0, 5);
  const speedPart =
    photo.speed_at_capture == null
      ? null
      : photo.speed_at_capture < speedThresholds.stillMaxKmh
        ? '0 km/h · Đang dừng'
        : `${Math.round(photo.speed_at_capture)} km/h`;
  return [speedPart, photo.location_name, capturedTime].filter(Boolean).join(' · ');
}

export function GeoPhotoModal({
  photos,
  visible,
  selfTelemetry,
  onClose,
  onFocusMap,
  onReactionsUpdated,
  onReactNotify,
}: Props) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [busyEmoji, setBusyEmoji] = useState<string | null>(null);
  const [hasSwipedOnce, setHasSwipedOnce] = useState(false);

  const dragX = useRef(new Animated.Value(0)).current;
  const photosLenRef = useRef(photos.length);
  photosLenRef.current = photos.length;

  useEffect(() => {
    if (visible) {
      setCurrentIndex(0);
      setHasSwipedOnce(false);
      dragX.setValue(0);
    }
  }, [visible, photos[0]?.id, dragX]);

  const safeIndex = photos.length > 0 ? currentIndex % photos.length : 0;
  const activePhoto = photos[safeIndex] ?? null;
  const nextPhoto = photos.length > 1 ? photos[(safeIndex + 1) % photos.length] : null;
  const thirdPhoto = photos.length > 2 ? photos[(safeIndex + 2) % photos.length] : null;

  const flipCard = (direction: -1 | 1) => {
    const total = photosLenRef.current;
    if (total <= 1) {
      Animated.spring(dragX, { toValue: 0, useNativeDriver: true }).start();
      return;
    }

    setHasSwipedOnce(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    Animated.timing(dragX, {
      toValue: direction * (SCREEN_WIDTH * 1.1),
      duration: 185,
      useNativeDriver: true,
    }).start(() => {
      setCurrentIndex((prev) => {
        if (direction < 0) return (prev + 1) % total;
        return (prev - 1 + total) % total;
      });
      dragX.setValue(0);
    });
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => photosLenRef.current > 1,
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          photosLenRef.current > 1 && Math.abs(gesture.dx) > 5,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_evt, gesture) => {
          dragX.setValue(gesture.dx);
        },
        onPanResponderRelease: (_evt, gesture) => {
          if (gesture.dx < -SWIPE_THRESHOLD || gesture.vx < -0.35) {
            flipCard(-1);
          } else if (gesture.dx > SWIPE_THRESHOLD || gesture.vx > 0.35) {
            flipCard(1);
          } else {
            Animated.spring(dragX, {
              toValue: 0,
              friction: 6,
              tension: 80,
              useNativeDriver: true,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(dragX, { toValue: 0, useNativeDriver: true }).start();
        },
      }),
    [dragX]
  );

  if (!visible || !activePhoto) return null;

  const distKm = selfTelemetry
    ? haversineKm(selfTelemetry.lat, selfTelemetry.lng, activePhoto.lat, activePhoto.lng)
    : null;
  const initials = (activePhoto.sender_name || '?').slice(0, 2).toUpperCase();
  const watermarkLine = buildWatermark(activePhoto);

  const rotate = dragX.interpolate({
    inputRange: [-SCREEN_WIDTH / 2, 0, SCREEN_WIDTH / 2],
    outputRange: ['-14deg', '0deg', '14deg'],
    extrapolate: 'clamp',
  });

  const nextScale = dragX.interpolate({
    inputRange: [-150, 0, 150],
    outputRange: [1, 0.93, 1],
    extrapolate: 'clamp',
  });

  const nextTranslateY = dragX.interpolate({
    inputRange: [-150, 0, 150],
    outputRange: [0, 12, 0],
    extrapolate: 'clamp',
  });

  const handleReact = async (emoji: string) => {
    if (busyEmoji) return;
    setBusyEmoji(emoji);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const updated = await toggleGeoPhotoReaction(activePhoto.id, emoji);
      onReactionsUpdated(activePhoto.id, updated);
      onReactNotify?.(activePhoto, emoji);
    } catch {
      // Non-fatal
    } finally {
      setBusyEmoji(null);
    }
  };

  const reactionSummary = Object.entries(activePhoto.reactions || {})
    .filter(([, count]) => count > 0)
    .map(([emoji, count]) => `${emoji} ${count}`)
    .join('  ');

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={styles.card}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.nameRow}>
                <Text style={styles.senderName} numberOfLines={1}>
                  {activePhoto.sender_name}
                </Text>
                {photos.length > 1 ? (
                  <View style={styles.stackPill}>
                    <Text style={styles.stackPillText}>
                      {safeIndex + 1} / {photos.length}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.meta}>
                {formatTimeAgo(activePhoto.created_at)}
                {distKm != null ? ` · Cách ${distKm.toFixed(1)} km` : ''} · Ghim 24h
              </Text>
            </View>

            {onFocusMap ? (
              <Pressable
                style={styles.focusBtn}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  onFocusMap(activePhoto);
                }}
              >
                <Text style={styles.focusBtnText}>⌖ Vị trí</Text>
              </Pressable>
            ) : null}

            <Pressable style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          {/* Pure Touch Swipeable Card Deck Stage */}
          <View style={styles.deckStage}>
            {thirdPhoto ? (
              <View style={[styles.deckCard, styles.thirdCard]} pointerEvents="none">
                <Image source={{ uri: thirdPhoto.thumb_url }} style={styles.image} resizeMode="cover" />
              </View>
            ) : null}

            {nextPhoto ? (
              <Animated.View
                style={[
                  styles.deckCard,
                  styles.secondCard,
                  {
                    transform: [{ scale: nextScale }, { translateY: nextTranslateY }],
                  },
                ]}
                pointerEvents="none"
              >
                <Image source={{ uri: nextPhoto.image_url }} style={styles.image} resizeMode="cover" />
              </Animated.View>
            ) : null}

            <Animated.View
              {...panResponder.panHandlers}
              style={[
                styles.deckCard,
                styles.topCard,
                {
                  transform: [{ translateX: dragX }, { rotate }],
                },
              ]}
            >
              <Image source={{ uri: activePhoto.image_url }} style={styles.image} resizeMode="cover" />
              {activePhoto.show_telemetry && watermarkLine ? (
                <View style={styles.watermark} pointerEvents="none">
                  <Text style={styles.watermarkText} numberOfLines={1}>
                    {watermarkLine}
                  </Text>
                </View>
              ) : null}
            </Animated.View>
          </View>

          {/* Minimal pagination dots + swipe hint (no prev/next buttons) */}
          {photos.length > 1 ? (
            <View style={styles.dotsWrap}>
              <View style={styles.dotsRow}>
                {photos.slice(0, 10).map((p, idx) => (
                  <View
                    key={p.id}
                    style={[styles.dot, idx === safeIndex && styles.dotActive]}
                  />
                ))}
              </View>
              {!hasSwipedOnce ? (
                <Text style={styles.swipeHint}>← Vuốt trái hoặc phải để lật thẻ →</Text>
              ) : null}
            </View>
          ) : null}

          {/* Quick Reactions */}
          <View style={styles.footer}>
            <View style={styles.emojiStrip}>
              {EMOJIS.map((emoji) => (
                <Pressable
                  key={emoji}
                  style={[styles.emojiBtn, busyEmoji === emoji && { opacity: 0.5 }]}
                  onPress={() => handleReact(emoji)}
                >
                  <Text style={styles.emojiText}>{emoji}</Text>
                </Pressable>
              ))}
            </View>
            {reactionSummary ? (
              <Text style={styles.reactionSummary}>{reactionSummary}</Text>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(4, 6, 11, 0.88)',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  card: {
    backgroundColor: colors.bgSurface,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: 26,
    padding: 14,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.cyan,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: colors.bgApp,
    fontWeight: '800',
    fontSize: 13.5,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  senderName: {
    color: colors.textPrimary,
    fontSize: 14.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  stackPill: {
    backgroundColor: 'rgba(34, 211, 238, 0.16)',
    borderColor: 'rgba(34, 211, 238, 0.45)',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  stackPillText: {
    color: colors.cyan,
    fontSize: 10.5,
    fontWeight: '800',
  },
  meta: {
    color: colors.textSecondary,
    fontSize: 11.5,
    marginTop: 1,
  },
  focusBtn: {
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
    borderColor: 'rgba(34, 211, 238, 0.4)',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  focusBtnText: {
    color: colors.cyan,
    fontSize: 11.5,
    fontWeight: '700',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    color: colors.textSecondary,
  },
  deckStage: {
    width: '100%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 4,
  },
  deckCard: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: colors.bgApp,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  thirdCard: {
    transform: [{ scale: 0.87 }, { translateY: 20 }, { rotate: '3.5deg' }],
    opacity: 0.42,
  },
  secondCard: {
    opacity: 0.78,
  },
  topCard: {
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 14,
    elevation: 8,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  watermark: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 10,
    backgroundColor: 'rgba(6, 9, 16, 0.78)',
    borderColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  watermarkText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  dotsWrap: {
    alignItems: 'center',
    gap: 5,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  dotActive: {
    width: 18,
    backgroundColor: colors.cyan,
  },
  swipeHint: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  emojiStrip: {
    flexDirection: 'row',
    gap: 7,
  },
  emojiBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiText: {
    fontSize: 18,
  },
  reactionSummary: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
});
