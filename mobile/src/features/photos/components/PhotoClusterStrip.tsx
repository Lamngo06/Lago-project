import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { colors } from '../../../shared/theme/tokens';
import type { PhotoCluster } from '../services/photoClustering';

interface PhotoClusterStripProps {
  clusters: PhotoCluster[];
  onSelectCluster: (clusterId: string) => void;
}

export function PhotoClusterStrip({ clusters, onSelectCluster }: PhotoClusterStripProps) {
  if (clusters.length === 0) return null;

  return (
    <View style={styles.photoStripWrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.photoStripContent}
      >
        {clusters.slice(0, 12).map((cluster) => {
          const cover = cluster.photos[0];
          const stackCount = cluster.photos.length;
          return (
            <Pressable
              key={cluster.id}
              style={styles.photoStripSlot}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onSelectCluster(cluster.id);
              }}
            >
              {stackCount > 1 ? <View style={styles.photoStripBackCard} /> : null}
              <View style={styles.photoStripItem}>
                <Image
                  source={{ uri: cover.thumb_url }}
                  style={styles.photoStripImg}
                  resizeMode="cover"
                />
                <View style={styles.photoStripBadge}>
                  <Text style={styles.photoStripBadgeText} numberOfLines={1}>
                    {`${(cover.sender_name || 'B').slice(0, 2).toUpperCase()}${stackCount > 1 ? ` ×${stackCount}` : ''}`}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  photoStripWrap: {
    marginBottom: 10,
  },
  photoStripContent: {
    gap: 12,
    paddingHorizontal: 4,
    paddingTop: 4,
  },
  photoStripSlot: {
    width: 60,
    height: 60,
  },
  photoStripBackCard: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 15,
    backgroundColor: '#1E293B',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.6)',
    transform: [{ rotate: '8deg' }, { translateX: 4 }, { translateY: -3 }],
  },
  photoStripItem: {
    width: 58,
    height: 58,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    overflow: 'hidden',
    backgroundColor: colors.bgSurface,
  },
  photoStripImg: {
    width: '100%',
    height: '100%',
  },
  photoStripBadge: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    backgroundColor: 'rgba(6, 9, 16, 0.85)',
    borderRadius: 8,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  photoStripBadgeText: {
    color: colors.cyan,
    fontSize: 9,
    fontWeight: '800',
  },
});
