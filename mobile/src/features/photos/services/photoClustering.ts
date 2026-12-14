import type { GeoPhotoItem } from '../../../shared/types/lago';
import { haversineKm } from '../../map/services/telemetryFilter';

export interface PhotoCluster {
  id: string;
  /** Representative coordinates (from the newest photo in the cluster) */
  lat: number;
  lng: number;
  /** Sorted newest-first */
  photos: GeoPhotoItem[];
  totalReactions: number;
}

/**
 * Groups Geo-Photos taken within `radiusMeters` (default 5m) into a single Photo Stack.
 * Preserves newest-first ordering so the freshest photo always appears on top of the stack.
 */
export function clusterGeoPhotos(
  photos: GeoPhotoItem[],
  radiusMeters = 5
): PhotoCluster[] {
  const radiusKm = radiusMeters / 1000;
  const sorted = [...photos].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  const clusters: PhotoCluster[] = [];

  for (const photo of sorted) {
    let matched: PhotoCluster | null = null;

    for (const cluster of clusters) {
      const distKm = haversineKm(cluster.lat, cluster.lng, photo.lat, photo.lng);
      if (distKm <= radiusKm) {
        matched = cluster;
        break;
      }
    }

    const photoReacts = Object.values(photo.reactions || {}).reduce((sum, n) => sum + n, 0);

    if (matched) {
      matched.photos.push(photo);
      matched.totalReactions += photoReacts;
    } else {
      clusters.push({
        id: photo.id,
        lat: photo.lat,
        lng: photo.lng,
        photos: [photo],
        totalReactions: photoReacts,
      });
    }
  }

  return clusters;
}
