import React from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requestPinWidget, requestWidgetUpdate } from 'react-native-android-widget';
import { haversineKm } from '../../map/services/telemetryFilter';
import { speedThresholds } from '../../../shared/theme/tokens';
import type { FilteredTelemetry, GeoPhotoItem } from '../../../shared/types/lago';
import { LagoPhotoWidget, type WidgetPhotoSnapshot } from './LagoPhotoWidget';

export const LAGO_WIDGET_NAME = 'LagoPhotoWidget';
const WIDGET_CACHE_KEY = 'lago_widget_latest_photo_v1';

export function buildWidgetSnapshot(
  photo: GeoPhotoItem,
  selfTelemetry: FilteredTelemetry | null
): WidgetPhotoSnapshot {
  const distKm = selfTelemetry
    ? haversineKm(selfTelemetry.lat, selfTelemetry.lng, photo.lat, photo.lng)
    : null;
  const speedPart =
    !photo.show_telemetry || photo.speed_at_capture == null
      ? null
      : photo.speed_at_capture < speedThresholds.stillMaxKmh
        ? '0 km/h'
        : `${Math.round(photo.speed_at_capture)} km/h`;

  const telemetryLabel =
    [speedPart, photo.location_name].filter(Boolean).join(' · ') || 'Khoảnh khắc trực tiếp';

  return {
    photoId: photo.id,
    senderName: photo.sender_name || 'Bạn bè',
    senderInitials: (photo.sender_name || 'LG').slice(0, 2).toUpperCase(),
    thumbUrl: photo.thumb_url,
    distanceLabel: distKm != null ? `${distKm.toFixed(1)} km` : 'Live',
    telemetryLabel,
    timeLabel: new Date(photo.created_at).toTimeString().slice(0, 5),
  };
}

export async function saveWidgetSnapshot(snapshot: WidgetPhotoSnapshot): Promise<void> {
  await AsyncStorage.setItem(WIDGET_CACHE_KEY, JSON.stringify(snapshot));
}

export async function loadWidgetSnapshot(): Promise<WidgetPhotoSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(WIDGET_CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as WidgetPhotoSnapshot;
  } catch {
    return null;
  }
}

/**
 * Dual-Delivery step 2: Persists latest Geo-Photo snapshot & forces an immediate
 * Android Home Screen Widget redraw.
 */
export async function syncPhotoToHomeWidget(
  photo: GeoPhotoItem,
  selfTelemetry: FilteredTelemetry | null
): Promise<void> {
  const snapshot = buildWidgetSnapshot(photo, selfTelemetry);
  await saveWidgetSnapshot(snapshot);

  if (Platform.OS !== 'android') return;

  try {
    await requestWidgetUpdate({
      widgetName: LAGO_WIDGET_NAME,
      renderWidget: (widgetInfo) => (
        <LagoPhotoWidget
          snapshot={snapshot}
          width={widgetInfo.width}
          height={widgetInfo.height}
        />
      ),
      widgetNotFound: () => {
        // User hasn't pinned the widget on home screen yet — no-op
      },
    });
  } catch {
    // Gracefully ignore when running on older APK without widget native module
  }
}

export async function pinLagoWidgetToHomeScreen(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    return await requestPinWidget({ widgetName: LAGO_WIDGET_NAME });
  } catch {
    return false;
  }
}
