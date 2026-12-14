import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { isSupabaseConfigured, supabase } from '../../../shared/lib/supabase';
import { syncMyLocation } from '../../../shared/services/lagoApi';
import { enqueueBreadcrumb, flushBreadcrumbQueue } from './offlineBreadcrumbQueue';
import { TelemetryFilter } from './telemetryFilter';

export const BACKGROUND_LOCATION_TASK = 'LAGO_BACKGROUND_LOCATION_V1';
const SLEEP_FLAG_KEY = 'lago_sleep_mode_flag';

const bgFilter = new TelemetryFilter();
let lastBgFlushAt = 0;

interface BackgroundLocationData {
  locations?: Location.LocationObject[];
}

/**
 * Top-level background task executed by Android Foreground Service / OS wakeups.
 * Must be imported at app entry (App.tsx) so TaskManager registers it on cold wakeup.
 */
if (!TaskManager.isTaskDefined(BACKGROUND_LOCATION_TASK)) {
  TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
    if (error || !isSupabaseConfigured || !supabase) return;

    const payload = data as BackgroundLocationData | undefined;
    const locations = payload?.locations;
    if (!locations || locations.length === 0) return;

    // Respect Sleep Mode — avoid burning battery or pinging server
    const sleepFlag = await AsyncStorage.getItem(SLEEP_FLAG_KEY);
    if (sleepFlag === '1') return;

    // Verify user is still signed in before uploading
    const { data: sessionRes } = await supabase.auth.getSession();
    if (!sessionRes.session?.user?.id) return;

    const latest = locations[locations.length - 1];
    const filtered = bgFilter.process({
      lat: latest.coords.latitude,
      lng: latest.coords.longitude,
      rawSpeedMs: latest.coords.speed,
      heading: latest.coords.heading,
      accuracyM: latest.coords.accuracy,
      timestampMs: latest.timestamp,
    });

    let batteryLevel: number | null = null;
    let isCharging = false;
    try {
      const [lvl, st] = await Promise.all([
        Battery.getBatteryLevelAsync(),
        Battery.getBatteryStateAsync(),
      ]);
      batteryLevel = lvl >= 0 ? Math.round(lvl * 100) : null;
      isCharging =
        st === Battery.BatteryState.CHARGING || st === Battery.BatteryState.FULL;
    } catch {
      // Ignore battery errors in background
    }

    // 1. Update live_locations (Cold Path)
    try {
      await syncMyLocation(filtered, batteryLevel, isCharging);
    } catch {
      // Offline — continue to buffer breadcrumbs safely
    }

    // 2. Buffer breadcrumbs & flush every >= 45s
    for (const loc of locations) {
      const rawKmh = loc.coords.speed != null && loc.coords.speed > 0 ? loc.coords.speed * 3.6 : 0;
      await enqueueBreadcrumb({
        lat: loc.coords.latitude,
        lng: loc.coords.longitude,
        speed_kmh: rawKmh < 3 ? 0 : Math.round(rawKmh),
        recorded_at: new Date(loc.timestamp).toISOString(),
      });
    }

    const now = Date.now();
    if (now - lastBgFlushAt >= 45_000) {
      lastBgFlushAt = now;
      await flushBreadcrumbQueue();
    }
  });
}

export async function setBackgroundSleepFlag(sleeping: boolean): Promise<void> {
  await AsyncStorage.setItem(SLEEP_FLAG_KEY, sleeping ? '1' : '0');
}

export async function isBackgroundTrackingRunning(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
  } catch {
    return false;
  }
}

export async function startBackgroundTracking(): Promise<{ ok: boolean; reason?: string }> {
  try {
    const fg = await Location.requestForegroundPermissionsAsync();
    if (fg.status !== 'granted') {
      return { ok: false, reason: 'Cần cấp quyền vị trí khi dùng ứng dụng trước.' };
    }

    const bg = await Location.requestBackgroundPermissionsAsync();
    if (bg.status !== 'granted') {
      return {
        ok: false,
        reason: 'Hãy chọn "Luôn cho phép" (Allow all the time) trong Cài đặt để chạy nền khi khóa màn hình.',
      };
    }

    const already = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    if (already) return { ok: true };

    await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: 15_000, // Adaptive battery-friendly background interval
      distanceInterval: 25, // Only wake when moved >= 25m
      deferredUpdatesInterval: 30_000,
      deferredUpdatesDistance: 50,
      pausesUpdatesAutomatically: true,
      foregroundService: {
        notificationTitle: 'Lago · Live Map đang hoạt động',
        notificationBody: 'Đang cập nhật vị trí & tốc độ tiết kiệm pin cho vòng tròn của bạn.',
        notificationColor: '#22D3EE',
      },
    });

    return { ok: true };
  } catch (e: unknown) {
    return {
      ok: false,
      reason: e instanceof Error ? e.message : 'Không thể bật chạy nền GPS.',
    };
  }
}

export async function stopBackgroundTracking(): Promise<void> {
  try {
    const running = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    if (running) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    }
  } catch {
    // Ignore stop errors
  }
}
