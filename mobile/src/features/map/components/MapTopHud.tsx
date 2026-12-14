import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { colors, radius } from '../../../shared/theme/tokens';
import type {
  CustomMyMapData,
  RealtimeEmojiBroadcast,
  RealtimeWalkieBroadcast,
} from '../../../shared/types/lago';

interface MapTopHudProps {
  username?: string | null;
  onlinePeersCount: number;
  totalFriendsCount: number;
  privacyIcon: string;
  privacyBadgeColor: string;
  onOpenFriends: () => void;
  onRefresh: () => void;
  onOpenMore: () => void;
}

export function MapTopHud({
  username,
  onlinePeersCount,
  totalFriendsCount,
  privacyIcon,
  privacyBadgeColor,
  onOpenFriends,
  onRefresh,
  onOpenMore,
}: MapTopHudProps) {
  return (
    <View style={styles.topHud} pointerEvents="box-none">
      <Pressable style={styles.modePill} onPress={onOpenFriends}>
        <View style={[styles.statusDot, { backgroundColor: privacyBadgeColor }]} />
        <Text style={styles.modePillText}>
          {username ? `@${username} · ${onlinePeersCount}/${totalFriendsCount} online` : 'LAGO · Dark Map'}
        </Text>
      </Pressable>

      <View style={styles.topRightRow}>
        <Pressable
          style={styles.iconPill}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            onRefresh();
          }}
        >
          <Text style={styles.iconPillText}>↻</Text>
        </Pressable>

        <Pressable
          style={styles.iconPill}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            onOpenMore();
          }}
        >
          <Text style={styles.shortcutIcon}>{privacyIcon}</Text>
        </Pressable>
      </View>
    </View>
  );
}

interface MapRightFabsProps {
  hasActiveMyMap: boolean;
  hasActiveRoute: boolean;
  onRecenter: () => void;
  onOpenNavigation: () => void;
}

export function MapRightFabs({
  hasActiveMyMap,
  hasActiveRoute,
  onRecenter,
  onOpenNavigation,
}: MapRightFabsProps) {
  return (
    <View style={styles.rightFabsCol} pointerEvents="box-none">
      {/* Recenter to current GPS location */}
      <Pressable style={styles.recenterFab} onPress={onRecenter}>
        <Text style={styles.recenterFabIcon}>⌖</Text>
      </Pressable>

      {/* Navigation Arrow / My Maps FAB */}
      <Pressable
        style={[
          styles.navFab,
          hasActiveRoute && styles.navFabActiveRoute,
          hasActiveMyMap && !hasActiveRoute && styles.navFabMyMap,
        ]}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          onOpenNavigation();
        }}
      >
        <Text
          style={[
            styles.navFabArrow,
            (hasActiveRoute || hasActiveMyMap) && styles.navFabArrowDark,
          ]}
        >
          ➤
        </Text>
      </Pressable>
    </View>
  );
}

interface LiveNotificationBannersProps {
  activeMyMap: CustomMyMapData | null;
  hasActiveRoute: boolean;
  incomingWalkie: RealtimeWalkieBroadcast | null;
  incomingEmoji: RealtimeEmojiBroadcast | null;
  toastMessage: string | null;
  onOpenMyMapDetails: () => void;
  onPlayWalkie: (audioUrl: string) => void;
  onDismissWalkie: () => void;
  onDismissToast: () => void;
}

export function LiveNotificationBanners({
  activeMyMap,
  hasActiveRoute,
  incomingWalkie,
  incomingEmoji,
  toastMessage,
  onOpenMyMapDetails,
  onPlayWalkie,
  onDismissWalkie,
  onDismissToast,
}: LiveNotificationBannersProps) {
  return (
    <>
      {activeMyMap && !hasActiveRoute ? (
        <Pressable
          style={styles.myMapPillBanner}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            onOpenMyMapDetails();
          }}
        >
          <Text style={styles.myMapPillText} numberOfLines={1}>
            🗺️ {activeMyMap.title} · {activeMyMap.lines.length} tuyến · {activeMyMap.pins.length} điểm
          </Text>
          <Text style={styles.myMapPillAction}>Chi tiết ›</Text>
        </Pressable>
      ) : null}

      {incomingWalkie ? (
        <View style={styles.walkieBanner}>
          <Pressable
            style={styles.walkiePlayArea}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onPlayWalkie(incomingWalkie.audio_url);
            }}
          >
            <Text style={styles.walkieBannerText} numberOfLines={1}>
              🔊 {incomingWalkie.from_name} nói ({incomingWalkie.duration_sec}s) · ▶ Phát ngay
            </Text>
          </Pressable>
          <Pressable onPress={onDismissWalkie}>
            <Text style={styles.closeIcon}>✕</Text>
          </Pressable>
        </View>
      ) : null}

      {incomingEmoji ? (
        <View style={styles.emojiBanner}>
          <Text style={styles.emojiBannerText}>
            {incomingEmoji.emoji} {incomingEmoji.from_name} vừa thả cảm xúc cho bạn!
          </Text>
        </View>
      ) : null}

      {toastMessage ? (
        <Pressable style={styles.toastBanner} onPress={onDismissToast}>
          <Text style={styles.toastText}>{toastMessage}</Text>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  topHud: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
  },
  topRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(11, 15, 25, 0.88)',
    borderColor: colors.borderStrong,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  modePillText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  iconPill: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(11, 15, 25, 0.88)',
    borderColor: colors.borderStrong,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillText: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  shortcutIcon: {
    fontSize: 14,
  },
  rightFabsCol: {
    alignItems: 'center',
    gap: 10,
  },
  recenterFab: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(11, 15, 25, 0.92)',
    borderColor: colors.borderStrong,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 6,
  },
  recenterFabIcon: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
  },
  navFab: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.cyan,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.cyan,
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 7,
  },
  navFabActiveRoute: {
    backgroundColor: colors.emerald,
    shadowColor: colors.emerald,
  },
  navFabMyMap: {
    backgroundColor: '#FBBF24',
    shadowColor: '#FBBF24',
  },
  navFabArrow: {
    color: '#06080D',
    fontSize: 20,
    fontWeight: '900',
    transform: [{ rotate: '-45deg' }, { translateX: 1 }, { translateY: -1 }],
  },
  navFabArrowDark: {
    color: '#06080D',
  },
  myMapPillBanner: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: 'rgba(34, 24, 6, 0.92)',
    borderColor: 'rgba(251, 191, 36, 0.6)',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  myMapPillText: {
    flex: 1,
    color: '#FDE68A',
    fontSize: 11.5,
    fontWeight: '700',
  },
  myMapPillAction: {
    color: '#FBBF24',
    fontSize: 11.5,
    fontWeight: '800',
  },
  walkieBanner: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(8, 34, 48, 0.94)',
    borderColor: colors.cyan,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  walkiePlayArea: {
    flex: 1,
  },
  walkieBannerText: {
    color: '#CFFAFE',
    fontSize: 12,
    fontWeight: '800',
  },
  closeIcon: {
    color: colors.textSecondary,
    fontSize: 14,
    paddingHorizontal: 4,
  },
  emojiBanner: {
    alignSelf: 'center',
    marginTop: 10,
    backgroundColor: 'rgba(244, 114, 182, 0.22)',
    borderColor: '#F472B6',
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radius.pill,
  },
  emojiBannerText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  toastBanner: {
    alignSelf: 'center',
    marginTop: 10,
    backgroundColor: 'rgba(10, 16, 28, 0.92)',
    borderColor: 'rgba(34, 211, 238, 0.5)',
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  toastText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
});
